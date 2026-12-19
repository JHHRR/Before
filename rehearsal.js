'use strict';

// Live cue cards belong only to the currently displayed report, never history.
let liveDecks=new Map();
function rehearsalClock(ms){
  const seconds=Math.floor(Math.max(0,ms)/1000);
  return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
}
function rehearseDeck(index){
  const slides=liveDecks.get(files[index]);
  if(!slides?.length||page!=='report')return;
  const goal=Math.round(Number(opts.minutes||0)*60)*1000;
  const elapsed=Array(slides.length).fill(0);
  const visited=new Set();
  let current=0,total=0,start=null,timer=null,done=false;
  modal('计时彩排','<div id="rehearsal"></div>');
  const root=$('#rehearsal');
  const clock=rehearsalClock;
  function stop(){
    if(start!==null){
      const delta=performance.now()-start;
      elapsed[current]+=delta;total+=delta;start=null;
    }
    clearInterval(timer);timer=null;
  }
  function tick(){
    if(!root.isConnected||!dlg.open){stop();return}
    const delta=start===null?0:performance.now()-start;
    const now=total+delta;
    const remaining=goal-now;
    $('#elapsed').textContent=clock(now);
    $('#slideTime').textContent='本页 '+clock(elapsed[current]+delta);
    $('#target').textContent=goal?(remaining<0?'超时 ':'剩余 ')+clock(Math.abs(remaining)):'自由计时';
    $('#target').classList.toggle('over',!!goal&&remaining<0);
  }
  function play(){
    visited.add(current);
    start=performance.now();
    timer=setInterval(tick,200);
  }
  function move(to){
    if(to<0||to>=slides.length||to===current)return;
    const running=start!==null;
    stop();current=to;
    if(running)play();
    draw();
  }
  function draw(){
    const slide=slides[current];
    const running=start!==null;
    const state=running?'计时中':visited.size?'已暂停':'准备开始';
    root.innerHTML='<div class="rehearsalTime"><span id="target"></span><strong id="elapsed"></strong>'+
      '<span id="slideTime"></span></div>'+
      '<div class="flex"><b class="grow" role="status">'+state+' · 第 '+slide.number+' 页</b>'+
      '<small>可见页 '+(current+1)+' / '+slides.length+'</small></div>'+
      '<progress max="'+slides.length+'" value="'+(current+1)+'" aria-label="彩排页序"></progress>'+
      '<div class="tint cue"><h3>'+esc(slide.cue||'本页未提取到文字')+'</h3>'+
      (slide.speaker?'<details><summary>查看演讲备注</summary><p>'+esc(slide.speaker)+'</p></details>':'')+'</div>'+
      '<div class="flex center rehearsalButtons"><button class="btn" id="backSlide">上一页</button>'+
      '<button class="btn primary" id="playPause">'+(running?'暂停':visited.size?'继续计时':'开始计时')+'</button>'+
      '<button class="btn" id="advanceSlide">下一页</button></div>'+
      '<small>按 ← → 翻页，空格暂停或继续。已跳过隐藏页。仅显示文字提示，不控制外部放映。</small>'+
      '<div class="actions"><small class="grow">关闭后清除本次计时</small><button class="link" id="finishRun">结束彩排</button></div>';
    $('#backSlide').disabled=current===0;
    $('#advanceSlide').disabled=current===slides.length-1;
    $('#finishRun').disabled=!visited.size;
    $('#backSlide').onclick=()=>move(current-1);
    $('#advanceSlide').onclick=()=>move(current+1);
    $('#playPause').onclick=()=>{
      const notes=root.querySelector('details');
      const open=notes?.open,scroll=root.querySelector('.cue').scrollTop;
      running?stop():play();
      draw();
      if(open){
        root.querySelector('details').open=true;
        root.querySelector('.cue').scrollTop=scroll;
      }
    };
    $('#finishRun').onclick=finish;
    tick();
    $('#playPause').focus({preventScroll:true});
    dlg.scrollTop=0;
  }
  function finish(){
    stop();done=true;
    const delta=total-goal;
    const status=goal?(delta>0?'超时 ':'剩余 ')+clock(Math.abs(delta)):'自由计时';
    const results=slides.map((slide,i)=>['第 '+slide.number+' 页',visited.has(i)?clock(elapsed[i]):'未计时']);
    const summary='已计时 '+visited.size+' / '+slides.length+' 页 · '+status;
    root.innerHTML='<div class="rehearsalTime"><span>本次用时</span><strong>'+clock(total)+'</strong>'+
      '<span>'+summary+'</span></div><div class="box runResults">'+
      results.map(([number,time])=>'<div class="row"><b class="grow">'+number+'</b>'+time+'</div>').join('')+
      '</div><p>仅导出页码与用时，不含演讲备注或标题。</p><div class="actions">'+
      '<button id="again" class="btn">再练一次</button><button id="saveRun" class="btn primary">导出用时</button></div>';
    $('#again').onclick=()=>{
      current=0;total=0;visited.clear();elapsed.fill(0);done=false;draw();
    };
    $('#saveRun').onclick=()=>{
      const lines=['Before · 彩排用时（分:秒）','合计 '+clock(total),summary,...results.map(pair=>pair.join(' · '))];
      save(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}),'Before-rehearsal.txt');
    };
    $('#again').focus({preventScroll:true});
    dlg.scrollTop=0;
  }
  function keys(e){
    if(done||e.altKey||e.metaKey||e.ctrlKey||e.isComposing)return;
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.preventDefault();
      move(current+(e.key==='ArrowRight'?1:-1));
    }else if(e.code==='Space'&&e.target===$('#playPause')){
      e.preventDefault();
      if(!e.repeat)$('#playPause').click();
    }
  }
  dlg.addEventListener('keydown',keys);
  dlg.addEventListener('close',()=>{
    stop();dlg.removeEventListener('keydown',keys);
  },{once:true});
  draw();
}
