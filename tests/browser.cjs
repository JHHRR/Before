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
 await page.goto(pathToFileURL(path.resolve(process.env.BEFORE_ENTRY||'index.html')).href);
 const click=t=>page.getByRole('button',{name:t,exact:true}).first().click();
 const expect=async t=>{await page.getByText(t,{exact:false}).first().waitFor()};
 const choose=files=>page.locator('#picker').setInputFiles(files);
 const upload=async files=>{
   await choose(files);
   if(await page.locator('#newBatch').isVisible())await click('开始新任务');
 };
 const check=async()=>{await click('开始检查');await expect('检查明细')};
 const doc=await fixture('demo.docx',{
 'docProps/core.xml':'<cp:coreProperties xmlns:cp="c" xmlns:dc="d"><dc:creator>test author</dc:creator></cp:coreProperties>',
 'word/document.xml':'<w:document xmlns:w="w"><w:p><w:ins><w:t>TO</w:t><w:t>DO</w:t></w:ins><w:commentReference w:id="1"/></w:p></w:document>',
 'word/comments.xml':'<w:comments xmlns:w="w"><w:comment w:id="1"><w:t>verify this</w:t></w:comment></w:comments>'});
 fs.mkdirSync('work',{recursive:true});
 await page.screenshot({path:'work/home.png'});
 await require('./navigation.cjs')({page,click,expect});
 await require('./workflow.cjs')({page,click,expect,upload,choose,check});
 await require("./reports.cjs")({page,click,upload,check});
 await require("./printing.cjs")({page,click,expect,upload,check});
 await require("./rehearsal.cjs")({page,click,expect,upload,check,fixture});
 await require("./xml.cjs")({page,click,expect,upload,check,fixture});
 await require("./workbook.cjs")({page,click,expect,upload,check,fixture});
 await require("./submission.cjs")({page,click,expect,upload,check});
 await require("./meeting.cjs")({page});
 await require("./word.cjs")({page,click,expect,upload,check,fixture});
 // No history or stale report may be produced when cancelled mid-read.
 await upload({name:'slow.txt',mimeType:'text/plain',buffer:Buffer.from('one\r\n\r\nTODO\rlast')});
 await page.evaluate(()=>{
   const previous=File.prototype.arrayBuffer;
   File.prototype.arrayBuffer=async function(){
     File.prototype.arrayBuffer=previous;
     await new Promise(resolve=>{window.finishSlowFile=resolve});
     return previous.call(this);
   };
 });
 await click('开始检查');
 await page.waitForFunction(()=>typeof window.finishSlowFile==='function');
 await expect('slow.txt');
 await page.evaluate(()=>{
   const dataTransfer=new DataTransfer();
   dataTransfer.items.add(new File(['ignored'],'ignored.txt'));
   document.dispatchEvent(new DragEvent('drop',{dataTransfer}));
 });
 assert(await page.locator('#scanBar').isVisible());
 await page.keyboard.press('Escape');
 await expect('开始检查');
 await page.evaluate(()=>window.finishSlowFile());
 await click('检查记录');await expect('尚无检查记录');
 await click('工作台');
 await upload({name:'line-breaks.txt',mimeType:'text/plain',buffer:Buffer.from('one\r\n\r\nTODO\rlast')});
 await check();await expect('第 3 行 · TODO');
 await upload({name:'bom.txt',mimeType:'text/plain',buffer:Buffer.from('\ufeff示例\r待补充','utf16le')});
 await check();await expect('第 2 行 · 待补充');
 await upload({name:'invalid.csv',mimeType:'text/csv',buffer:Buffer.from([0xc3,0x28])});
 await check();await expect('文本编码无法识别');
 assert.equal(await page.getByText('占位词检查').count(),0);
 await upload({name:'binary.md',mimeType:'text/plain',buffer:Buffer.from('body\0text')});
 await check();await expect('包含二进制内容');
 await upload({name:'many.txt',mimeType:'text/plain',buffer:Buffer.from('\n'.repeat(1800000)+'TODO')});
 await check();await expect('第 1800001 行 · TODO');
 await upload({name:'markers.md',mimeType:'text/plain',buffer:Buffer.from('TODO\n'.repeat(12))});
 await check();await expect('还有 2 处疑似占位文字');
 await click('设置');await click('清空会话');
 if(process.env.OFFICE_FIXTURES){
   const cases={
     docx:['Check the example','保留批注','TODO header','疑似失效的交叉引用','含隐藏文字标记'],
     pptx:['Speaker only','隐藏幻灯片'],
     xlsx:['数据!B7','数据!C8','隐藏工作表','工作表有隐藏行','工作表有隐藏列','工作簿含批注','公式未重算','公式缓存为空或缺失','数据!D9','公式疑似引用失效','工作簿为手动计算']
   };
   for(const [type,expected] of Object.entries(cases)){
     await upload('work/office/example.'+type);await check();
     for(const t of expected)await expect(t);
     assert.equal(await page.getByText('无法完整检查').count(),0);
     if(type==='pptx'){
       await click('计时彩排');await expect('Introduction');await expect('可见页 1 / 1');
       await page.keyboard.press('Escape');
     }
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
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
 await page.setViewportSize({width:1240,height:840});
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
 for(const t of ['隐藏幻灯片','speaker note','example.mp4','没有可放映页面'])await expect(t);
 assert.equal(await page.getByRole('button',{name:'计时彩排'}).count(),0);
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
 await choose(file);await expect('手动配对设置');await click('取消');
 assert(await page.getByText('检查明细',{exact:true}).isVisible());
 assert.equal(await page.getByText('源稿段落匹配',{exact:false}).count(),0);
 await click('返回材料');await pairing.selectOption('0');
 await page.getByRole('button',{name:'移除',exact:true}).first().click();
 assert.equal(await pairing.inputValue(),'auto');
 await check();await expect('未能对照源稿与 PDF');
 await upload([file,source]);await check();await expect('没有同名 PDF');
 await upload([file,file,{...source,name:'demo.txt'}]);await check();await expect('存在同名候选文件');
 await click('提交材料');await page.getByPlaceholder('如学号').fill('123');await check();await expect('文件名缺少');
 await click('返回材料');
 await page.getByPlaceholder('如学号').fill('demo');
 await page.getByLabel('允许的扩展名').fill('.PDF，docx');
 await page.getByLabel('单份大小上限').fill('1');
 await page.getByLabel('必需材料').fill('demo,缺少材料');
 await click('保存模板');
 const rulesDownload=page.waitForEvent('download');
 await click('保存 JSON');
 const savedRules=fs.readFileSync(await (await rulesDownload).path());
 const payload=JSON.parse(savedRules);
 assert.deepEqual(Object.keys(payload.rules).sort(),['formats','keyword','limit','required']);
 assert.equal(payload.rules.keyword,'demo');
 await page.getByPlaceholder('如学号').fill('another');
 const importRule=async buffer=>{
   const event=page.waitForEvent('filechooser');
   await click('导入模板');
   await (await event).setFiles({name:'rules.json',mimeType:'application/json',buffer});
 };
 await importRule(Buffer.from('invalid'));
 await expect('模板不是有效的 JSON');await click('知道了');
 await importRule(Buffer.from(JSON.stringify({...payload,rules:{...payload.rules,unknown:'1'}})));
 await expect('模板包含未知检查项');await click('知道了');
 await importRule(savedRules);await click('取消');
 assert.equal(await page.getByPlaceholder('如学号').inputValue(),'another');
 await importRule(savedRules);await click('应用模板');
 assert.equal(await page.getByPlaceholder('如学号').inputValue(),'demo');
 assert.equal(await page.getByRole('button',{name:'移除',exact:true}).count(),3);
 await check();await expect('扩展名不符合要求');await expect('符合大小限制');
 await expect('同一要求匹配多份材料');await expect('未找到要求的材料');
 const byFile=page.getByLabel('按材料筛选');
 await byFile.selectOption('2');
 await page.getByLabel('搜索结果').fill('扩展名');
 await page.locator('.filters button').nth(1).click();
 assert.equal(await page.locator('#results .row').count(),1);
 assert.match(await page.locator('#results').innerText(),/demo.txt/);
 await click('导出报告');
 const anon=page.waitForEvent('download');
 await page.getByText('仅导出匿名统计',{exact:false}).click();
 const summary=fs.readFileSync(await (await anon).path(),'utf8');
 assert.match(summary,/问题 1 项/);assert.doesNotMatch(summary,/demo|缺少材料|扩展名/);
 await click('导出报告');
 const subset=page.waitForEvent('download');
 await page.getByText('导出筛选结果',{exact:false}).click();
 const partial=fs.readFileSync(await (await subset).path(),'utf8');
 assert.match(partial,/demo.txt/);assert.doesNotMatch(partial,/demo.pdf/);
 await click('重置筛选');await expect('同一要求匹配多份材料');
 await click('检查记录');await page.locator('article .box .row').first().click();
 await byFile.selectOption('global');await expect('未找到要求的材料');
 assert.equal(await page.locator('#results').getByText('符合大小限制').count(),0);
 await upload(await fixture('test.zip',{'.env':'example','README.md':'/Users/example/work'}));await check();await expect('疑似私密配置');await expect('含本地路径');
 await click('整理副本');await page.getByLabel('.env').check();await click('预览差异');await click('生成并复查');
 const zipped=page.waitForEvent('download');await click('保存 ZIP 副本');
 const repacked=await JSZip.loadAsync(fs.readFileSync(await (await zipped).path()));
 assert.equal(repacked.file('.env'),null);assert.equal(await repacked.file('README.md').async('string'),'/Users/example/work');
 const largeZip=Object.fromEntries(Array.from({length:166},(_,i)=>['logs/test-'+i+'.log','demo']));
 largeZip['a · b/.env']='sample';
 largeZip['src/.env.example']='public';
 largeZip['docs/info.txt']='read me';
 await upload(await fixture('project.zip',largeZip));await check();
 await expect('部分明细已省略');await expect('疑似私密配置 1 项');
 assert.equal(await page.locator('#results .row:not(#moreResults)').count(),60);
 await click('导出报告');
 const bulk=page.waitForEvent('download');
 await page.getByText('导出全部详情',{exact:false}).click();
 const full=fs.readFileSync(await (await bulk).path(),'utf8');
 assert.match(full,/仅检查常见文件名和小型 README/);
 assert.equal(full.split('可能无需交付\n').length-1,147);
 await page.locator('#moreResults button').click();
 assert.equal(await page.locator('#results .row:not(#moreResults)').count(),120);
 await page.getByLabel('搜索结果').fill('a · b/.env');
 assert.equal(await page.locator('#results .row').count(),1);
 await click('整理副本');
 await page.getByLabel('筛选包内文件').selectOption('private');
 assert.equal(await page.locator('.zipEntries .row').count(),1);
 await page.locator('.zipEntries input').first().check();
 await page.getByLabel('筛选包内文件').selectOption('other');
 await page.getByLabel('查找包内文件').fill('test-165.log');
 await page.locator('.zipEntries input').first().check();
 await click('预览差异');await expect('− a · b/.env');await expect('− logs/test-165.log');
 await click('返回选择');
 assert(await page.locator('.zipEntries input').first().isChecked());
 await page.getByLabel('查找包内文件').fill('');
 await page.getByLabel('筛选包内文件').selectOption('omitted');
 assert.equal(await page.locator('.zipEntries .row').count(),2);
 await click('预览差异');await click('生成并复查');await expect('仍有 165 项需复核');
 const filteredZip=page.waitForEvent('download');await click('保存 ZIP 副本');
 const cleanZip=await JSZip.loadAsync(fs.readFileSync(await (await filteredZip).path()));
 assert.equal(cleanZip.file('a · b/.env'),null);
 assert.equal(cleanZip.file('logs/test-165.log'),null);
 assert.equal(await cleanZip.file('src/.env.example').async('string'),'public');
 await upload({name:'bad.pdf',mimeType:'application/pdf',buffer:Buffer.from('bad')});await check();await expect('无法完整检查');
 await click('发送邮件');await click('清空材料');await page.locator('textarea').fill('附件');await check();await expect('列表为空');
 await click('返回材料');await upload(file);
 await page.getByLabel('收件人').fill('student@example.org');
 await page.locator('textarea').fill('随信附上两份材料《demo.pdf》《课程说明.pdf》。\nFrom: history\n《旧版.pdf》');
 await check();await expect('附件数量可能不一致');await expect('正文文件名与附件一致');
 await expect('正文文件名未在附件中找到');await expect('疑似历史引用');
 assert.doesNotMatch(await page.locator('#results').innerText(),/旧版/);
 await click('公开发布');await page.locator('textarea').fill('离家');await check();await expect('可能透露行程');
 await click('参加会议');await expect('共享前确认');await click('工作台');
 await require('./images.cjs')({page,upload,check,click,expect});
 await click('工作台');await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:'work/mobile.png'});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
 assert.deepEqual(errors,[]);
 console.log('PASS · 9 scenes, Office copy, PDF, ZIP, redaction, invalid file, mobile, no network');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
