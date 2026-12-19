const assert=require('node:assert/strict');
const fs=require('node:fs');
const JSZip=require('../vendor/jszip.min.js');

module.exports=async function testSubmission({page,click,expect,upload,check}){
  const sample=(name,data)=>({name,mimeType:'text/plain',buffer:Buffer.from(data)});
  const large='x'.repeat(1048600)+'end';
  await click('提交材料');
  await upload([sample('报告.txt','Test A'),sample('报告.TXT',large),sample('private.md','TODO omitted')]);
  await page.getByLabel('每份文件名必须包含').fill('S01');
  await page.getByLabel('允许的扩展名').fill('txt');
  await page.getByLabel('必需材料').fill('摘要');
  await check();
  await click('整理提交包');
  const review=page.getByRole('button',{name:'预览并复查'});
  const dialog=page.getByRole('dialog',{name:'整理提交包'});
  await expect('重名，请修改');assert(await review.isDisabled());
  await page.getByLabel('自动编号').check();await review.click();
  await dialog.getByText(/原文件仍有 .*疑似占位文字/).waitFor();
  await click('返回调整');await page.getByLabel('自动编号').uncheck();
  await click('取消全选');assert(await review.isDisabled());await click('全选材料');
  await page.getByLabel('打包材料 3').uncheck();
  const input=page.getByLabel('材料 2 的新名称');
  for(const invalid of ['','../lost','CON','bad:dir','bad\\file','a'.repeat(256),'hidden\u202Ename']){
    await input.fill(invalid);assert(await review.isDisabled(),invalid);
  }
  await input.fill('报告');
  await page.getByLabel('自动编号').check();
  await review.click();await dialog.getByText('未找到要求的材料').waitFor();
  await dialog.getByText('仍然生成 ZIP').waitFor();
  await click('返回调整');
  assert(!(await page.getByLabel('打包材料 3').isChecked()));
  await input.fill('摘要');await page.getByLabel('统一前缀').fill('S01_');
  await page.setViewportSize({width:375,height:780});
  assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth));
  await page.screenshot({path:'work/bundle.png'});
  await review.click();await expect('已匹配所填要求');
  assert.equal(await dialog.getByText(/原文件仍有/).count(),0);
  // Simulate a changed original during read-back. A failed check must
  // never offer a download or discard the proposed names.
  await page.evaluate(()=>{
    const slice=File.prototype.slice;
    File.prototype.slice=function(){
      File.prototype.slice=slice;
      return new Blob(['Test B']);
    };
  });
  await click('生成 ZIP');await expect('无法完成打包或校验');
  assert.equal(await page.getByRole('button',{name:'保存提交包'}).count(),0);
  await click('返回调整');assert.equal(await input.inputValue(),'摘要');
  await review.click();
  await click('生成 ZIP');await expect('已逐字节核对 2 份材料');
  const ready=page.waitForEvent('download');await click('保存提交包');
  const result=await ready;
  assert.equal(result.suggestedFilename(),'Before-submission.zip');
  const zip=await JSZip.loadAsync(fs.readFileSync(await result.path()),{checkCRC32:true});
  assert.deepEqual(Object.keys(zip.files),['S01_01_报告.txt','S01_02_摘要.TXT']);
  assert.equal(await zip.file('S01_01_报告.txt').async('string'),'Test A');
  assert.equal(await zip.file('S01_02_摘要.TXT').async('string'),large);
  await page.setViewportSize({width:1240,height:840});
  await click('检查记录');await page.locator('article .row').first().click();
  assert.equal(await page.getByRole('button',{name:'整理提交包'}).count(),0);
  await click('返回当前任务');await expect('private.md');
  assert.equal(await page.getByLabel('必需材料').inputValue(),'摘要');
  await click('设置');await click('清空会话');
};
