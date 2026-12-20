const assert=require('node:assert/strict');
module.exports=async function testXML({page,click,expect,upload,check,fixture}){
  const prolog='\uFEFF<?xml version="1.0" encoding="utf-8"?>';
  const parts={
    'docProps/core.xml':prolog+'<coreProperties><creator>Example</creator></coreProperties>',
    'ppt/presentation.xml':prolog+'<presentation xmlns:r="r"><sldIdLst><sldId r:id="s"/></sldIdLst></presentation>',
    'ppt/_rels/presentation.xml.rels':prolog+'<Relationships><Relationship Id="s" Target="slides/slide2.xml"/></Relationships>',
    'ppt/slides/slide2.xml':prolog+'<sld><p><t>Test slide</t></p></sld>'
  };
  await upload(await fixture('sample.pptx',parts));await check();
  await expect('已读取 1 页');await expect('含作者或最后编辑者');
  await click('计时彩排');await expect('Test slide');await page.keyboard.press('Escape');
  for(const endian of ['le','be']){
    const raw=Buffer.from('\uFEFF<?xml version="1.0" encoding="UTF-16"?><coreProperties><creator>示例作者</creator></coreProperties>','utf16le');
    await upload(await fixture('unicode.pptx',{...parts,'docProps/core.xml':endian==='le'?raw:raw.swap16()}));
    await check();await expect('示例作者');await expect('已读取 1 页');
  }
  await upload(await fixture('metadata.pptx',{...parts,'docProps/core.xml':'<broken>'}));
  await check();await expect('未能检查作者属性');await expect('docProps/core.xml');await expect('已读取 1 页');
  assert.equal(await page.getByRole('button',{name:'移除作者'}).count(),0);
  await click('计时彩排');await page.keyboard.press('Escape');
  await upload(await fixture('invalid.pptx',{...parts,'ppt/presentation.xml':prolog+'<broken>'}));
  await check();await expect('无法完整检查');await expect('ppt/presentation.xml');
  assert.equal(await page.getByRole('button',{name:'计时彩排'}).count(),0);
  await click('设置');await click('清空会话');
};
