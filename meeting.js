'use strict';

// Keep input lifetimes independent of file scans. A late permission response
// must not revive a preview after a stop, a device change or navigation.
let mediaTest=null;
function meet(){
  const checks=['会议软件已选择同一组设备','私人窗口已关闭，通知已静音','只共享需要展示的窗口','已在会议软件内确认预览'];
  return '<div class="box pad stack" id="meeting">'+
    '<div class="flex actions">'+B('测试扬声器','tone()')+B('测试麦克风','device(false)')+B('测试摄像头','device(true)')+
    '<button id="stopTest" class="btn" onclick="stopMedia()" disabled>停止</button></div>'+
    '<div class="tint"><b id="deviceState" role="status">选择一项进行测试</b>'+
    '<small>每次只测试一项。音视频仅在本机预览，不录制。页面隐藏时自动停止，共享前请主动停止。</small></div>'+
    '<select id="inputDevice" aria-label="切换输入设备" hidden></select>'+
    '<video id="camera" aria-label="本机摄像头预览" muted autoplay playsinline hidden></video>'+
    '<div id="soundLevel" hidden><meter aria-label="麦克风输入电平" id="level" min="0" max="1"></meter>'+
    '<small id="signal">请说话，观察输入电平。</small></div></div>'+
    head('共享前确认','<small id="checkCount" role="status">已确认 0 / '+checks.length+'</small>')+
    '<div class="box" id="meetChecks" onchange="countChecks()">'+checks.map(t=>
      '<label class="row"><input type="checkbox">'+t+'</label>').join('')+'</div>';
}
function countChecks(){
  const boxes=[...document.querySelectorAll('#meetChecks input')];
  $('#checkCount').textContent='已确认 '+boxes.filter(b=>b.checked).length+' / '+boxes.length;
}
function stopMedia(message='测试已停止'){
  const test=mediaTest;
  mediaTest=null;
  if(test){
    cancelAnimationFrame(test.frame);
    test.stream?.getTracks().forEach(t=>t.stop());
    test.context?.close().catch(()=>{});
  }
  if(!$('#meeting'))return;
  $('#camera').srcObject=null;$('#camera').hidden=true;
  $('#soundLevel').hidden=true;$('#level').value=0;
  $('#signal').textContent='请说话，观察输入电平。';
  const select=$('#inputDevice');
  select.onchange=null;select.replaceChildren();select.hidden=true;
  $('#deviceState').textContent=message;$('#stopTest').disabled=true;
}
function startTest(label){
  stopMedia(label);
  $('#stopTest').disabled=false;
  const test={};
  mediaTest=test;
  return test;
}
async function tone(){
  const test=startTest('正在播放测试音…');
  try{
    const ctx=test.context=new AudioContext();
    await ctx.resume();
    if(test!==mediaTest)return;
    const osc=ctx.createOscillator(),gain=ctx.createGain();
    gain.gain.setValueAtTime(0,ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.05,ctx.currentTime+0.03);
    gain.gain.setValueAtTime(0.05,ctx.currentTime+0.55);
    gain.gain.linearRampToValueAtTime(0,ctx.currentTime+0.6);
    osc.connect(gain).connect(ctx.destination);
    osc.onended=()=>{if(test===mediaTest)stopMedia('测试音播放结束，请确认是否听到声音。')};
    osc.start();osc.stop(ctx.currentTime+0.6);
  }catch{
    if(test===mediaTest)stopMedia('无法播放测试音，请检查输出设备和播放权限。');
  }
}
async function listInputs(test,video,track){
  try{
    const devices=await navigator.mediaDevices.enumerateDevices();
    if(test!==mediaTest)return;
    const choices=devices.filter(d=>d.deviceId&&d.kind===(video?'videoinput':'audioinput'));
    if(choices.length<2)return;
    const id=track.getSettings?.().deviceId;
    const select=$('#inputDevice');
    if(!choices.some(d=>d.deviceId===id))select.add(new Option('当前设备',''));
    for(const [i,d] of choices.entries()){
      const label=d.label||(video?'摄像头 ':'麦克风 ')+(i+1);
      select.add(new Option(label,d.deviceId,false,d.deviceId===id));
    }
    select.onchange=()=>device(video,select.value);
    select.hidden=false;
  }catch{/* A single default-device preview still works without enumeration. */}
}
async function device(video,id=''){
  const test=startTest('正在请求'+(video?'摄像头':'麦克风')+'授权…');
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw Error('设备接口不可用');
    const constraints=id?{deviceId:{exact:id}}:true;
    const stream=await navigator.mediaDevices.getUserMedia({
      video:video?constraints:false,audio:video?false:constraints
    });
    if(test!==mediaTest||document.hidden){
      stream.getTracks().forEach(t=>t.stop());
      if(test===mediaTest)stopMedia();
      return;
    }
    test.stream=stream;
    const track=stream.getTracks()[0];
    if(!track||track.readyState==='ended')throw Error('设备不可用');
    track.addEventListener('ended',()=>{
      if(test===mediaTest)stopMedia('输入设备已断开或权限已撤回，请重新测试。');
    },{once:true});
    const state=$('#deviceState');
    const label=track.label||(video?'摄像头':'麦克风');
    const showState=()=>{
      if(test===mediaTest)state.textContent=(track.muted?'输入暂时中断 · ':'测试中 · ')+label;
    };
    track.addEventListener('mute',showState);track.addEventListener('unmute',showState);
    showState();
    listInputs(test,video,track);
    if(video){
      const camera=$('#camera');
      camera.hidden=false;camera.srcObject=stream;
      await camera.play();
    }else{
      const ctx=test.context=new AudioContext();
      await ctx.resume();if(test!==mediaTest)return;
      const analyser=ctx.createAnalyser();
      test.source=ctx.createMediaStreamSource(stream);
      test.source.connect(analyser);
      const samples=new Uint8Array(analyser.fftSize);
      const meter=$('#level'),signal=$('#signal');
      $('#soundLevel').hidden=false;
      let detected=false;
      function tick(){
        if(test!==mediaTest)return;
        analyser.getByteTimeDomainData(samples);
        let peak=0;
        for(const v of samples)peak=Math.max(peak,Math.abs(v-128));
        meter.value=peak/128;
        if(!detected&&peak>=5){
          detected=true;
          signal.textContent='已检测到输入信号，请在会议软件内确认音量与清晰度。';
        }
        test.frame=requestAnimationFrame(tick);
      }
      tick();
    }
  }catch(error){
    if(test!==mediaTest)return;
    const message={
      NotAllowedError:'未获授权，请在浏览器或系统设置中允许访问。',
      NotFoundError:'没有找到输入设备，请检查连接。',
      NotReadableError:'设备可能正被占用，请关闭其他使用它的应用后重试。',
      OverconstrainedError:'所选设备已不可用，请重新选择。'
    }[error.name];
    stopMedia(message||'无法开启测试，请确认设备和权限，或使用浏览器重试。');
  }
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&mediaTest)stopMedia('页面已转入后台，测试已停止。');
});
window.addEventListener('pagehide',()=>stopMedia());
