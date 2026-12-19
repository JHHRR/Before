const assert=require('node:assert/strict');
const fs=require('node:fs');

module.exports=async function testRehearsal({page,click,expect,upload,check,fixture}){
  const ppt=await fixture('talk.pptx',{
    'ppt/presentation.xml':'<p:presentation xmlns:p="p" xmlns:rel="r"><p:sldIdLst><p:sldId id="55" rel:id="a"/><p:sldId rel:id="b"/><p:sldId rel:id="c"/></p:sldIdLst><extLst><section><sldId id="55"/></section></extLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels':'<Relationships><Relationship Id="a" Target="slides/slide7.xml"/><Relationship Id="c" Target="slides/slide1.xml"/><Relationship Id="b" Target="slides/slide2.xml"/></Relationships>',
    'ppt/slides/slide7.xml':'<sld><sp><p><t>Other content</t></p></sp><sp><ph type="title"/><p><t>Introduction &amp; &lt;start&gt;</t></p></sp></sld>',
    'ppt/slides/slide2.xml':'<sld show="false"><p><t>Hidden item</t></p></sld>',
    'ppt/slides/slide1.xml':'<sld><p><t>Conclusion</t></p></sld>',
    'ppt/slides/_rels/slide7.xml.rels':'<Relationships><Relationship Type="x/notesSlide" Target="../notesSlides/notesSlide3.xml"/></Relationships>',
    'ppt/notesSlides/notesSlide3.xml':'<notes><sp><p><t>Speaker only &lt;img&gt;</t></p></sp></notes>'
  });
  await click('上台汇报');await upload(ppt);
  const minutes=page.getByLabel('每份演示的目标时长');
  await minutes.fill('0');await click('开始检查');await click('知道了');
  await minutes.fill('1');await check();await expect('平均每页约 30 秒');
  await expect('已读取 3 页');
  await click('计时彩排');
  const dialog=page.getByRole('dialog',{name:'计时彩排'});
  await dialog.getByText('Introduction & <start>').waitFor();
  assert(!(await dialog.getByText('Speaker only <img>').isVisible()));
  await dialog.locator('summary').click();
  assert(await dialog.getByText('Speaker only <img>').isVisible());
  assert.equal(await dialog.locator('img').count(),0);
  await page.setViewportSize({width:375,height:750});
  assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth));
  await page.screenshot({path:'work/rehearsal.png'});
  // Advance a monotonic clock without spending real minutes in the suite.
  await page.evaluate(()=>{
    window.mockMs=0;
    Object.defineProperty(performance,'now',{configurable:true,value:()=>window.mockMs});
  });
  const advance=ms=>page.evaluate(t=>window.mockMs+=t,ms);
  await click('开始计时');
  assert(await dialog.getByText('Speaker only <img>').isVisible());
  await advance(21000);await page.keyboard.press('ArrowRight');
  await expect('计时中 · 第 3 页');await expect('Conclusion');
  await advance(15000);await page.keyboard.press('Space');
  await expect('已暂停 · 第 3 页');
  await advance(120000);await click('继续计时');await advance(20000);
  await page.keyboard.press('ArrowLeft');await advance(9000);
  await click('暂停');await expect('超时 00:05');await click('结束彩排');
  const event=page.waitForEvent('download');await click('导出用时');
  const text=fs.readFileSync(await (await event).path(),'utf8');
  assert.match(text,/合计 01:05/);assert.match(text,/第 1 页 · 00:30/);
  assert.match(text,/第 3 页 · 00:35/);
  assert.doesNotMatch(text,/Speaker|Hidden|Conclusion|talk|Introduction|第 2 页/);
  await click('再练一次');await expect('准备开始 · 第 1 页');
  await click('开始计时');await page.keyboard.press('Escape');
  await page.evaluate(()=>{delete performance.now;delete window.mockMs});
  await page.setViewportSize({width:1240,height:840});
  await click('检查记录');await page.locator('article .row').first().click();
  assert.equal(await page.getByRole('button',{name:'计时彩排'}).count(),0);
  await click('返回当前任务');await minutes.fill('');await check();await click('计时彩排');
  await expect('自由计时');await click('开始计时');await click('结束彩排');await expect('未计时');
  await page.keyboard.press('Escape');await click('设置');await click('清空会话');
};
