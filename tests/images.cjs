const assert=require('node:assert/strict');
const fs=require('node:fs');
const {crc32}=require('node:zlib');

function chunk(name,data){
  const bytes=Buffer.alloc(12+data.length);
  bytes.writeUInt32BE(data.length);
  bytes.write(name,4);
  data.copy(bytes,8);
  bytes.writeUInt32BE(crc32(bytes.subarray(4,-4)),bytes.length-4);
  return bytes;
}

module.exports=async function testImages({page,upload,check,click,expect}){
  const preview=async()=>{
    await click('遮挡与导出');
    await page.waitForFunction(()=>document.querySelector('#reviewPhoto')?.disabled===false);
  };
  const pixel=()=>page.evaluate(()=>[...document.querySelector('#photo').getContext('2d').getImageData(35,35,1,1).data]);
  const masked=[23,34,52,255];
  const base=fs.readFileSync('work/home.png');
  const png={name:'demo.png',mimeType:'image/png',buffer:Buffer.concat([
    base.subarray(0,33),chunk('tEXt',Buffer.from('Comment\0private-test-marker')),base.subarray(33)
  ])};
  await upload(png);await check();await expect('PNG 文本');await preview();
  const original=await pixel();
  assert.notDeepEqual(original,masked);
  await page.getByLabel('图片缩放').selectOption('2');
  await page.locator('.photoViewport').evaluate(v=>v.scrollTo(0,0));
  const box=await page.locator('#photo').boundingBox();
  await page.mouse.move(box.x+65,box.y+65);await page.mouse.down();
  await page.mouse.move(box.x+10,box.y+10);await page.mouse.up();
  assert.deepEqual(await pixel(),masked);
  await click('撤销');assert.deepEqual(await pixel(),original);
  await click('重做');assert.deepEqual(await pixel(),masked);
  const peek=page.locator('#original');
  await peek.hover();await page.mouse.down();
  assert.deepEqual(await pixel(),original);
  assert(await page.locator('#reviewPhoto').isDisabled());
  await page.mouse.up();assert.deepEqual(await pixel(),masked);
  await page.getByLabel('图片缩放').selectOption('1');
  await click('复核副本');await expect('保存 PNG');
  assert.deepEqual(await pixel(),masked);
  await click('继续编辑');await click('撤销');await click('重做');
  await page.getByLabel('编辑工具').selectOption('crop');
  const fit=await page.locator('#photo').boundingBox();
  await page.mouse.move(fit.x+5,fit.y+5);await page.mouse.down();
  await page.mouse.move(fit.x+300,fit.y+180);await page.mouse.up();
  const dimensions=()=>page.locator('#photo').evaluate(c=>[c.width,c.height]);
  const cropped=await dimensions();
  assert(cropped[0]<1240&&cropped[1]<840&&cropped[0]>400);
  assert.deepEqual(await pixel(),masked);
  await click('撤销');assert.deepEqual(await dimensions(),[1240,840]);
  await click('重做');assert.deepEqual(await dimensions(),cropped);
  assert.deepEqual(await pixel(),masked);
  await click('复核副本');await expect('保存 PNG');
  await page.screenshot({path:'work/photo-preview.png'});
  const download=page.waitForEvent('download');
  await click('保存 PNG');
  const copy=await download;
  assert.equal(copy.suggestedFilename(),'demo_分享.png');
  const saved=fs.readFileSync(await copy.path());
  assert(!saved.includes('private-test-marker'));
  assert.deepEqual([saved.readUInt32BE(16),saved.readUInt32BE(20)],cropped);
  await upload({name:'saved.png',mimeType:'image/png',buffer:saved});await check();await preview();
  assert.deepEqual(await pixel(),masked);
  await click('复核副本');await expect('尚未遮挡画面');
  await page.keyboard.press('Escape');

  // Include a minimal APP1 block with a GPS IFD pointer, but no real coordinates.
  const raw=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=100;c.height=120;
    return c.toDataURL('image/jpeg').split(',')[1];
  });
  const jpeg=Buffer.from(raw,'base64');
  const exif=Buffer.from('45786966000049492a0008000000010025880400010000001a00000000000000000000000000','hex');
  const header=Buffer.from([255,225,0,exif.length+2]);
  await upload({name:'example.jpg',mimeType:'image/jpeg',buffer:Buffer.concat([jpeg.subarray(0,2),header,exif,jpeg.subarray(2)])});
  await check();await expect('含 GPS 定位字段');

  // Verify WebP dimensions through the actual decoder.
  const webp=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=110;c.height=85;
    return c.toDataURL('image/webp').split(',')[1];
  });
  await upload({name:'sample.webp',mimeType:'image/webp',buffer:Buffer.from(webp,'base64')});
  await check();await expect('110 × 85 px');
  await upload({name:'wrong.jpg',mimeType:'image/jpeg',buffer:base});
  await check();await expect('扩展名与图片格式不符');

  // The size cap must fire before the native decoder sees an impractical image.
  const huge=Buffer.from(base);
  huge.writeUInt32BE(65536,16);
  await upload({name:'huge.png',mimeType:'image/png',buffer:huge});await check();
  await expect('超过 2400 万像素');
  await click('遮挡与导出');await expect('无法打开图片');await click('知道了');

  // Convert a static PNG into a single-frame APNG using its real IDAT.
  const frame=Buffer.alloc(26);
  base.copy(frame,4,16,24);frame.writeUInt16BE(1,20);frame.writeUInt16BE(1,22);
  const animated=Buffer.concat([base.subarray(0,33),chunk('acTL',Buffer.from('0000000100000000','hex')),chunk('fcTL',frame),base.subarray(33)]);
  await upload({name:'animation.png',mimeType:'image/png',buffer:animated});await check();
  await expect('检测到动态图');await preview();await expect('静态首帧');
  await page.setViewportSize({width:390,height:844});
  assert(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth));
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1240,height:840});
};
