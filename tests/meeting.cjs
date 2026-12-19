const assert=require('node:assert/strict');

// No hardware or permissions: use a separate page with simulated device tracks.
module.exports=async function testMeeting({page}){
  const tab=await page.context().browser().newPage({viewport:{width:375,height:780}});
  tab.setDefaultTimeout(4500);
  const errors=[];
  tab.on('pageerror',e=>errors.push(e.message));
  tab.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  await tab.addInitScript(()=>{
    const sim=window.sim={calls:[],tracks:[],contexts:[],hidden:false};
    Object.defineProperty(document,'hidden',{get:()=>sim.hidden});
    Object.defineProperty(HTMLMediaElement.prototype,'srcObject',{writable:true,value:null});
    HTMLMediaElement.prototype.play=async()=>{};
    window.AudioContext=class {
      constructor(){sim.contexts.push(this);this.currentTime=0}
      async resume(){}
      async close(){this.closed=true}
      createAnalyser(){return {fftSize:16,getByteTimeDomainData:a=>a.fill(150)}}
      createMediaStreamSource(){return {connect(){}}}
      createOscillator(){
        return {connect:g=>g,start(){},stop(){queueMicrotask(()=>this.onended())}};
      }
      createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){}},connect(){}}}
    };
    const devices=['video','audio'].flatMap(k=>[1,2].map(i=>({
      kind:k+'input',deviceId:k+i,label:k+' sample '+i
    })));
    Object.defineProperty(navigator,'mediaDevices',{value:{
      enumerateDevices:async()=>devices,
      getUserMedia:async options=>{
        sim.calls.push(options);
        if(sim.fail)throw new DOMException('denied','NotAllowedError');
        const id=(options.audio||options.video).deviceId?.exact||(options.audio?'audio1':'video1');
        const track=Object.assign(new EventTarget(),{
          label:devices.find(d=>d.deviceId===id).label,stop(){this.stopped=true},
          getSettings:()=>({deviceId:id})
        });
        sim.tracks.push(track);
        if(sim.wait)await new Promise(resolve=>{sim.resolve=resolve});
        return {getTracks:()=>[track]};
      }
    }});
  });
  try{
    await tab.goto(page.url());
    const click=name=>tab.getByRole('button',{name,exact:true}).click();
    const text=t=>tab.getByText(t,{exact:false}).first().waitFor();
    async function open(){
      await click('切换侧栏');await click('参加会议');await text('共享前确认');
    }
    await open();
    await tab.locator('#meetChecks input').first().check();await text('已确认 1 / 4');
    await click('测试扬声器');await text('测试音播放结束');
    assert.equal(await tab.evaluate(()=>sim.calls.length),0);
    await click('测试摄像头');await text('video sample 1');
    assert(await tab.locator('#camera').isVisible());
    assert.deepEqual(await tab.evaluate(()=>sim.calls[0]),{video:true,audio:false});
    await tab.getByLabel('切换输入设备').selectOption('video2');
    await text('测试中 · video sample 2');
    assert(await tab.evaluate(()=>sim.tracks[0].stopped));
    await tab.evaluate(()=>{
      const track=sim.tracks.at(-1);track.muted=true;track.dispatchEvent(new Event('mute'));
    });
    await text('输入暂时中断');
    await click('测试麦克风');await text('已检测到输入信号');
    assert.deepEqual(await tab.evaluate(()=>sim.calls.at(-1)),{video:false,audio:true});
    assert(!(await tab.locator('#camera').isVisible()));
    assert.equal(await tab.evaluate(()=>document.documentElement.scrollWidth),375);
    await tab.screenshot({path:'work/meeting.png',fullPage:true});
    await tab.evaluate(()=>sim.tracks.at(-1).dispatchEvent(new Event('ended')));
    await text('输入设备已断开');
    assert(await tab.evaluate(()=>sim.contexts.every(ctx=>ctx.closed)));
    await click('测试摄像头');await text('测试中 · video sample 1');
    await tab.evaluate(()=>{sim.hidden=true;document.dispatchEvent(new Event('visibilitychange'))});
    await text('测试已停止');
    await tab.evaluate(()=>{sim.hidden=false;document.dispatchEvent(new Event('visibilitychange'))});
    assert(await tab.evaluate(()=>sim.tracks.every(t=>t.stopped)&&sim.calls.length===4));
    await tab.evaluate(()=>sim.fail=true);
    await click('测试摄像头');await text('未获授权');
    await tab.evaluate(()=>{sim.fail=false;sim.wait=true});
    await click('测试麦克风');await text('正在请求');
    await click('停止');await tab.evaluate(()=>sim.resolve());
    await tab.waitForFunction(()=>sim.tracks.at(-1).stopped);
    await click('测试摄像头');await text('正在请求');
    await click('切换侧栏');await click('工作台');
    await tab.evaluate(()=>sim.resolve());await tab.waitForFunction(()=>sim.tracks.every(t=>t.stopped));
    assert.deepEqual(errors,[]);
  }finally{await tab.close()}
};
