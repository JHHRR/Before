const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const JSZip=require('../vendor/jszip.min.js');
const {PDFDocument}=require('../vendor/pdf-lib.min.js');
async function fixture(name,parts){
  const z=new JSZip();
  for(const [k,v] of Object.entries(parts))z.file(k,v);
  return {name,mimeType:'application/octet-stream',buffer:await z.generateAsync({type:'nodebuffer'})};
}
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME?{executablePath:process.env.CHROME}:{})});
 try{
 const page=await browser.newPage({viewport:{width:1240,height:840},acceptDownloads:true});
 const errors=[];
 page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log(m.text().slice(0,200))});
 page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
 page.setDefaultTimeout(5000);
 await page.goto(pathToFileURL(path.resolve('index.html')).href);
 const click=t=>page.getByRole('button',{name:t,exact:true}).first().click();
 const expect=async t=>{await page.getByText(t,{exact:false}).first().waitFor()};
 const upload=async files=>page.locator('#picker').setInputFiles(files);
 const check=async()=>{await click('开始检查');await expect('检查明细')};
 const doc=await fixture('demo.docx',{
 'docProps/core.xml':'<cp:coreProperties xmlns:cp="c" xmlns:dc="d"><dc:creator>test author</dc:creator></cp:coreProperties>',
 'word/document.xml':'<w:document xmlns:w="w"><w:p><w:ins><w:t>TO</w:t><w:t>DO</w:t></w:ins><w:commentReference w:id="1"/></w:p></w:document>',
 'word/comments.xml':'<w:comments xmlns:w="w"><w:comment w:id="1"><w:t>verify this</w:t></w:comment></w:comments>'});
 fs.mkdirSync('work',{recursive:true});
 await page.screenshot({path:'work/home.png'});
 if(process.env.OFFICE_FIXTURES){
   const cases={
     docx:['Check the example','保留批注'],
     pptx:['Speaker only','隐藏幻灯片'],
     xlsx:['数据!B7','数据!C8','隐藏工作表','工作表有隐藏行','工作表有隐藏列','工作簿含批注','公式未重算']
   };
   for(const [type,expected] of Object.entries(cases)){
     await upload('work/office/example.'+type);await check();
     for(const t of expected)await expect(t);
     assert.equal(await page.getByText('无法完整检查').count(),0);
     await click('移除作者');await expect('另存副本');
     const saved=page.waitForEvent('download');await click('另存副本');
     await (await saved).saveAs('work/office/clean.'+type);
   }
 }
 // Resolve shared strings using the sheet relationship rather than sheet order.
 await upload(await fixture('shared.xlsx',{
   'xl/workbook.xml':'<workbook xmlns:r="r"><sheets><sheet name="Results" r:id="data"/></sheets></workbook>',
   'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="data" Type="x/worksheet" Target="worksheets/sheet4.xml"/></Relationships>',
   'xl/sharedStrings.xml':'<sst><si><t>irrelevant</t></si><si><r><t>TO</t></r><r><t>DO</t></r></si></sst>',
   'xl/worksheets/sheet4.xml':'<worksheet><sheetData><row r="4"><c r="B4" t="s"><v>1</v></c><c r="C4" t="s"><v>8</v></c></row></sheetData></worksheet>'
 }));
 await check();await expect('Results!B4');await expect('部分文字索引无效');
 await upload(doc);await check();
 for(const t of ['test author','verify this','占位文字','修订标记'])await expect(t);
 await page.screenshot({path:'work/checked.png',fullPage:true});
 await click('移除作者');await expect('另存副本');
 const down=page.waitForEvent('download');await click('另存副本');
 const clean=await JSZip.loadAsync(fs.readFileSync(await (await down).path()));
 assert(!((await clean.file('docProps/core.xml').async('string')).includes('test author')));
 assert.match(await clean.file('word/comments.xml').async('string'),/verify this/);
 const ppt=await fixture('演示.pptx',{
 'ppt/presentation.xml':'<p:presentation xmlns:p="p" xmlns:r="r"><p:sldId r:id="a"/></p:presentation>',
 'ppt/_rels/presentation.xml.rels':'<Relationships><Relationship Id="a" Target="slides/slide5.xml"/></Relationships>',
 'ppt/slides/slide5.xml':'<sld show="0"><p><t>Title</t></p></sld>',
 'ppt/slides/_rels/slide5.xml.rels':'<Relationships><Relationship Type="x/notesSlide" Target="../notesSlides/notesSlide8.xml"/><Relationship Type="x/video" TargetMode="External" Target="file:///example.mp4"/></Relationships>',
 'ppt/notesSlides/notesSlide8.xml':'<notes><sp><t>speaker note</t></sp></notes>'});
 await upload(ppt);await page.locator('input[type=number]').fill('10');await check();
 for(const t of ['隐藏幻灯片','speaker note','example.mp4','600 秒'])await expect(t);
 const pdf=await PDFDocument.create();pdf.setAuthor('Demo');for(let i=0;i<3;i++)pdf.addPage();
 pdf.getPage(0).drawText('Before comparison example');
 const file={name:'demo.pdf',buffer:Buffer.from(await pdf.save()),mimeType:'application/pdf'};
 await click('打印文件');await click('清空材料');await upload(file);
 await page.getByLabel('双面打印').check();await check();await expect('预计 2 张纸');await expect('0.60');
 await expect('非空白字符');
 await click('逐页预览');await expect('1 / 3');await click('下一页');await expect('2 / 3');await page.keyboard.press('Escape');
 await upload([file,{name:'demo.txt',mimeType:'text/plain',buffer:Buffer.from('Before comparison example\nMissing paragraph for review')}]);
 await check();await expect('源稿段落匹配 1 / 2');await expect('Missing paragraph for review');
 // Explicit pairing, selection retention, skip, removal and failed extraction.
 const source={name:'源稿.txt',mimeType:'text/plain',buffer:Buffer.from('Before comparison example')};
 const broken={...file,name:'源稿.pdf',buffer:Buffer.from('not a PDF')};
 await upload([file,source,broken]);
 const pairing=page.locator('.pair select');
 await pairing.selectOption('0');await check();await expect('源稿段落匹配 1 / 1');
 await expect('源稿.txt ↔ demo.pdf');
 await click('返回材料');assert.equal(await pairing.inputValue(),'0');
 await pairing.selectOption('skip');await check();
 assert.equal(await page.getByText('源稿段落匹配',{exact:false}).count(),0);
 await click('返回材料');await pairing.selectOption('0');
 await page.getByRole('button',{name:'移除',exact:true}).first().click();
 assert.equal(await pairing.inputValue(),'auto');
 await check();await expect('未能对照源稿与 PDF');
 await upload([file,source]);await check();await expect('没有同名 PDF');
 await upload([file,file,{...source,name:'demo.txt'}]);await check();await expect('存在同名候选文件');
 await click('提交材料');await page.getByPlaceholder('如学号').fill('123');await check();await expect('文件名缺少');
 await upload(await fixture('test.zip',{'.env':'example','README.md':'/Users/example/work'}));await check();await expect('疑似私密配置');await expect('含本地路径');
 await click('整理副本');await page.getByLabel('.env').check();await click('预览差异');await click('生成并复查');
 const zipped=page.waitForEvent('download');await click('保存 ZIP 副本');
 const repacked=await JSZip.loadAsync(fs.readFileSync(await (await zipped).path()));
 assert.equal(repacked.file('.env'),null);assert.equal(await repacked.file('README.md').async('string'),'/Users/example/work');
 await upload({name:'bad.pdf',mimeType:'application/pdf',buffer:Buffer.from('bad')});await check();await expect('无法完整检查');
 await click('发送邮件');await click('清空材料');await page.locator('textarea').fill('附件');await check();await expect('列表为空');
 await click('公开发布');await page.locator('textarea').fill('离家');await check();await expect('可能透露行程');
 await click('参加会议');await expect('共享前确认');await click('工作台');
 await upload({name:'demo.png',mimeType:'image/png',buffer:fs.readFileSync('work/home.png')});await check();await click('遮挡与导出');
 await page.waitForFunction(()=>!!document.querySelector('canvas')?.export);
 const box=await page.locator('canvas').boundingBox();
 await page.mouse.move(box.x+10,box.y+10);await page.mouse.down();await page.mouse.move(box.x+50,box.y+50);await page.mouse.up();
 const pixels=await page.evaluate(()=>Array.from(document.querySelector('canvas').getContext('2d').getImageData(35,35,1,1).data));
 assert.deepEqual(pixels,[23,34,52,255]);await click('撤销');await page.keyboard.press('Escape');
 await click('工作台');await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:'work/mobile.png'});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
 assert.deepEqual(errors,[]);
 console.log('PASS · 9 scenes, Office copy, PDF, ZIP, redaction, invalid file, mobile, no network');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
