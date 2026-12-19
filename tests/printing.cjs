const assert=require('node:assert/strict');
const {PDFDocument,PDFName,PDFNumber,degrees}=require('../vendor/pdf-lib.min.js');

module.exports=async function testPrinting({page,click,expect,upload,check}){
  async function sample(name,count){
    const pdf=await PDFDocument.create();
    for(let i=1;i<=count;i++){
      const p=pdf.addPage();
      if(i===2||i===3)p.setRotation(degrees(90));
      if(i===4){
        p.setSize(297.64,420.945);
        p.node.set(PDFName.of('UserUnit'),PDFNumber.of(2));
      }
      p.drawText('Example '+i,{x:36,y:80});
    }
    return {name,mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())};
  }
  await click('打印文件');
  const first=await sample('alpha.pdf',5),second=await sample('beta.pdf',4);
  await upload([first,second]);
  await page.getByLabel('双面打印').check();
  await page.getByLabel('份数',{exact:true}).fill('3');
  const range=page.getByLabel('打印页码');
  const price=page.getByLabel('每面价格');
  await price.fill('0.055');
  await click('开始检查');await expect('最多保留两位小数');await click('知道了');
  await price.fill('0.15');
  for(const bad of ['0','4-1','1-4,4','2,,4']){
    await range.fill(bad);
    await click('开始检查');await click('知道了');
  }
  await range.fill('２－３，５');await check();
  await expect('打印页码超出范围');await expect('未计算整批费用');
  assert.equal(await page.getByText(/整批预计/).count(),0);
  await click('返回材料');await range.fill('２－３，４');await check();
  await expect('整批预计 12 张纸 · ¥2.70');
  await expect('3 份共 9 面');await expect('末张背面留空');
  await expect('页码 1、4–5');
  await expect('页码 2–3');
  await page.locator('#results .row').filter({hasText:'A4 横向'}).first().getByRole('button').click();
  const label=page.locator('#pageLabel');
  await expect('2 / 5 · 第 1 张正面 · A4 横向');
  await click('下一页');await expect('3 / 5 · 第 1 张反面');
  const jump=page.getByLabel('跳至页码');
  await jump.fill('6');await click('跳转');await expect('请输入 1 到 5');
  await jump.fill('4');await jump.press('Enter');await expect('4 / 5 · 第 2 张正面 · A4 纵向');
  await click('下一页');await expect('5 / 5 · 不在打印范围');
  assert.equal(await page.locator('#next').isDisabled(),true);
  await page.setViewportSize({width:375,height:750});
  assert(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
  assert.match(await label.innerText(),/210 × 297 mm/);
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1240,height:840});
  await click('检查记录');await page.locator('article .row').first().click();
  assert.equal(await page.locator('.pageJump').count(),0);
  await click('返回当前任务');
  await range.fill('');await price.fill('0');await page.getByLabel('双面打印').uncheck();
  await check();await expect('整批预计 27 张纸 · ¥0.00');
  await click('设置');await click('清空会话');
};
