'use strict';
const data=[
  [
    "发送文件",
    "Send",
    "#307fff",
    "BeforeSend"
  ],
  [
    "提交材料",
    "ClipboardCheck",
    "#9461eb",
    "BeforeSubmit"
  ],
  [
    "上台汇报",
    "Presentation",
    "#f18a31",
    "BeforePresent"
  ],
  [
    "发送邮件",
    "Mail",
    "#397df2",
    "BeforeMail"
  ],
  [
    "分享图片",
    "Image",
    "#17ad90",
    "BeforeShare"
  ],
  [
    "上传项目",
    "FolderUp",
    "#6276e7",
    "BeforeUpload"
  ],
  [
    "打印文件",
    "Printer",
    "#677892",
    "BeforePrint"
  ],
  [
    "参加会议",
    "Video",
    "#0da6bd",
    "BeforeMeet"
  ],
  [
    "公开发布",
    "Megaphone",
    "#e66393",
    "BeforePost"
  ]
];
const $=s=>document.querySelector(s),app=$('#app'),dlg=$('dialog'),I=(n,c='currentColor')=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[n]}</svg>`
const B=(t,f,c='btn')=>`<button class="${c}" onclick="${f}">${t}</button>`,P=(t,f)=>B(t,f,'btn primary'),tile=(i,c)=>`<span class="tile" style="color:${c}">${I(i)}</span>`,head=(t,r='')=>`<div class="section flex"><h2 class="grow">${t}</h2>${r}</div>`,esc=t=>t.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const tag=(j,t)=>`<span class="tag" style="color:${['#de4949','#cb7906','#07966c','#7a869a'][j]}">${I(['CircleAlert','TriangleAlert','CircleCheck','CircleHelp'][j])}${t}</span>`
function modal(t,s){dlg.innerHTML=`<div class="flex"><h2 class="grow">${t}</h2><button class="icon" aria-label="关闭" onclick="dlg.close()">${I('X')}</button></div>`+s;if(!dlg.open)dlg.showModal()}
function nav(i,k,t,c){return B(I(k,c)+t,typeof i==='number'?'start('+i+')':"go('"+i+"')",page===i||(['prep','report'].includes(page)&&n===i)?'on':'')}
function menu(){return `<aside><div class="brand"><img src="assets/Before.svg" alt="">Before</div>${nav('home','PanelsTopLeft','工作台')}${nav('history','History','检查记录')}${nav('rules','SlidersHorizontal','规则库')}<small>检查场景</small>${data.map(([t,k,c],i)=>nav(i,k,t,c)).join('')}<footer><div>${nav('settings','Settings','设置')}</div></footer></aside>`}
function toggle(){document.body.classList.toggle(innerWidth>850?'hide':'open')}
const scopes=[
 '检查 Office 批注、修订和作者，比较同名源稿与 PDF 的保存时间和段落，也支持纯文本占位词。',
 '填写明确要求，逐项匹配文件名、大小和材料清单。可同时检查文件内容。',
 '选择 PPTX，检查隐藏页、备注、外部依赖和字体，估算每页讲解时间。',
 '核对收件人格式、正文中的附件提示、历史引用和附件列表。草稿不离开设备。',
 '查看图片与 JPEG 定位字段。在预览中拖动画框，导出遮挡后的 PNG。',
 '选择 ZIP，查找常见私密配置、缓存、日志和 README 中的本地路径。',
 '读取 PDF 尺寸、页数与方向，按装订方式和单面价格估算费用。',
 '测试本机音视频设备，确认共享范围。退出此页即停止采集。',
 '核对文案中的联系方式、行程提示和图片隐私。不会连接社交平台。'
];
let n=0,page='home',files=[],records=[],keep=true,reportData=null,token=0,quick=false;
const choices=new Map();
let opts={},stream=null,ctx=null,frame=null;
const labels=['问题','复核','通过','未检查'];
const size=f=>f.size>=MB?(f.size/MB).toFixed(2)+' MB':Math.ceil(f.size/1024)+' KB';
const format=(f)=>tile(data[recommend(f)][1],data[recommend(f)][2]);
const recommend=f=>kind(f)==='pptx'?2:pictures.includes(kind(f))?4:kind(f)==='zip'?5:0;
const notify=(text)=>modal('提示','<p>'+esc(text)+'</p>'+P('知道了','dlg.close()'));
const field=(key,label,placeholder='',type='text')=>`<label>${label}<input type="${type}" step="any" min="0" placeholder="${placeholder}" oninput="opts['${key}']=this.value" value="${esc(String(opts[key]??'')).replaceAll('"','&quot;')}"></label>`;
function start(i){
  quick=false;
  if(i!==n)opts={};
  n=i;go('prep');
}
function go(p){
  token++;
  stopMedia();dlg.close();page=p;document.body.classList.remove('open');
  const title={home:'工作台',history:'检查记录',settings:'设置',rules:'规则库',prep:data[n][0],report:'检查结果'}[p];
  app.innerHTML=menu()+`<main><div class="bar"><button class="icon" aria-label="切换侧栏" onclick="toggle()">${I('PanelLeft')}</button><b class="grow">${title}</b><span class="local">${I('ShieldCheck')}完全本地</span>${B(I('Zap')+'快速检查','pick(true)','quick')}</div><article>${({home,history:historyPage,settings,rules,prep,report})[p]()}</article></main>`;
  window.scrollTo(0,0);
}
function home(){
  return `<div class="hero"><img src="assets/folder.svg" alt=""><h1>拖入文件，开始检查</h1><p>Office 文档、PDF、图片、文本和 ZIP · 单份上限 48 MB</p><div class="flex center">${P(I('FolderOpen')+'选择文件','pick()')}${B(I('Plus')+'添加要求','start(1)')}</div></div>`+
    (files.length?head('当前材料 · '+files.length+' 份',B('继续检查 '+I('ArrowRight'),"go('prep')",'link')):'')+
    (records.length?head('最近检查',B('查看全部'+I('ChevronRight'),"go('history')",'link'))+recent(3):head('常用场景')+cards([1,2,4]))+
    '<div class="note">Before 1.2.0　·　One last check.</div>';
}
function cards(indices){
  return '<div class="box">'+indices.map(i=>B(tile(data[i][1],data[i][2])+'<span class="grow"><b>'+data[i][0]+'</b><small>'+scopes[i]+'</small></span>'+I('ChevronRight'),'start('+i+')','row')).join('')+'</div>';
}
function rules(){return '<h1>内置规则</h1><p>选择场景配置本次检查。所有规则均在本机运行。</p>'+cards(data.map((_,i)=>i))}
function settings(){
  return '<h1>设置</h1>'+head('外观和隐私')+'<div class="box">'+
    [['Moon','深色外观',document.body.classList.contains('dark'),"document.body.classList.toggle('dark',this.checked)"],['History','本次会话记录后续检查',keep,'keep=this.checked']].map(([i,t,v,f])=>`<label class="row">${I(i)}<span class="grow">${t}</span><input type="checkbox" ${v?'checked':''} onchange="${f}"></label>`).join('')+
    '</div>'+head('本地数据',B('清空会话','resetAll()','link'))+
    '<div class="tint">文件和报告仅留在当前窗口内存中。导出的报告可能包含批注、路径及个人信息，请谨慎分享。清空会话不会删除你保存的副本。</div>'+head('Before v1.2.0')+'<p>离线版 · 不调用云端模型，不收集使用数据。结果只覆盖列出的检查范围。</p>';
}
function resetAll(){choices.clear();$('#picker').value='';files=[];records=[];opts={};reportData=null;n=0;go('home')}
function recent(max){
  return '<div class="box">'+records.slice(0,max).map((r,i)=>B(tile(data[r.mode][1],data[r.mode][2])+'<span class="grow"><b>'+esc(r.title)+'</b><small>'+data[r.mode][0]+' · '+r.time+'</small></span>'+summary(r.rows)+I('ChevronRight'),'openRecord('+i+')','row')).join('')+'</div>';
}
function summary(rows){
  for(const j of [0,1,3,2]){
    const len=rows.filter(x=>x.level===j).length;
    if(len)return tag(j,len+' 项'+labels[j]);
  }
  return tag(3,'暂无结果');
}
function historyPage(){return head('本次会话',B('清空记录',"records=[];go('history')",'link'))+(records.length?recent(30):'<p>尚无检查记录。关闭窗口后记录自动清空。</p>')}
function openRecord(i){choices.clear();reportData=records[i];files=[];opts={};n=reportData.mode;go('report')}
function pick(fast=false){
  quick=fast;$('#picker').value='';$('#picker').click();
}
$('#picker').onchange=e=>{const chosen=[...e.target.files];e.target.value='';receive(chosen,quick)};
function receive(incoming,fast=false){
  if(!incoming.length)return;
  const replace=page!=='prep'||fast||n===7;
  const next=replace?incoming:files.concat(incoming);
  if(next.length>20||next.reduce((s,f)=>s+f.size,0)>120*MB)return notify('每次最多 20 份材料，总计不超过 120 MB。');
  if(replace){choices.clear();opts={};n=incoming.length===1?recommend(incoming[0]):0}
  files=next;go('prep');if(fast)run(true);
}
function removeFile(i){
  const [removed]=files.splice(i,1);
  choices.delete(removed);
  for(const [src,pdf] of choices)if(pdf===removed)choices.delete(src);
  go('prep');
}
function selectPair(sourceIndex,value){
  if(value==='auto')choices.delete(files[sourceIndex]);
  else choices.set(files[sourceIndex],value==='skip'?null:files[Number(value)]);
}
function pairControls(){
  const pairs=versionPairs(files,choices);
  if(!pairs.length)return '';
  const label=f=>esc(f.name)+' · '+size(f)+' · 材料 '+(files.indexOf(f)+1);
  const controls=pairs.map(({src,pdf,manual,skipped})=>{
    const auto=versionPairs(files).find(p=>p.src===src);
    const hint=auto.pdf?'同名匹配 · '+label(auto.pdf):auto.reason+'，请指定导出件';
    const options=files.filter(f=>kind(f)==='pdf').map(f=>
      `<option value="${files.indexOf(f)}" ${manual&&pdf===f?'selected':''}>${label(f)}</option>`
    ).join('');
    return `<label class="pair"><b>${label(src)}</b>
      <select onchange="selectPair(${files.indexOf(src)},this.value)">
      <option value="auto">${hint}</option>${options}
      <option value="skip" ${skipped?'selected':''}>跳过此源稿的版本对照</option>
      </select></label>`;
  }).join('');
  return head('源稿与导出件')+'<div class="box pad stack">'+controls+
    '<small>逐份指定要对照的 PDF。仅核对可提取的文字和修改时间，不比较图片或版式。</small></div>';
}
function prep(){
  const [title,icon,color,en]=data[n];
  let html=`<div class="flex">${tile(icon,color)}<div><h1>${title}</h1><small>${en}</small></div></div><p>${scopes[n]}</p>`;
  if(n===7)return html+meet();
  html+=head('材料 · '+files.length, B(I('Plus')+'添加文件','pick()','link'))+
    (files.length?'<div class="box">'+files.map((f,i)=>'<div class="row">'+format(f)+'<span class="grow"><b>'+esc(f.name)+'</b><small>'+size(f)+'</small></span>'+B('移除','removeFile('+i+')','link')+'</div>').join('')+'</div>':B(I('FolderOpen')+'选择文件或拖到这里','pick()','empty'));
  if(n!==6)html+=pairControls();
  if(n===1||n===3)html+=head('提交要求')+'<div class="box pad stack">'+field('required','必需材料','如 成绩单, 课程说明 · 按文件名匹配，逗号分隔')+(n===1?field('keyword','每份文件名必须包含','如学号')+field('limit','单份大小上限（MB）','不限','number'):'')+'</div>';
  if(n===2)html+=head('汇报时长')+field('minutes','分钟','如 10','number');
  if(n===6)html+=head('打印设置')+'<div class="box pad stack"><label><input type="checkbox" '+(opts.duplex?'checked':'')+' onchange="opts.duplex=this.checked"> 双面打印</label>'+field('copies','份数','默认 1','number')+field('price','每面价格（元）','默认 0.20','number')+'</div>';
  if(n===3||n===8)html+=head('文案')+(n===3?field('to','收件人','name@example.com'):'')+'<textarea placeholder="粘贴正文" oninput="opts.body=this.value">'+esc(opts.body||'')+'</textarea>';
  return html+'<div class="actions">'+B('清空材料',"choices.clear();files=[];go('prep')")+P('开始检查'+I('ArrowRight'),'run()')+'</div>';
}
async function run(fast=false){
  if(!files.length&&(![3,8].includes(n)||!opts.body?.trim()))return notify('请先添加材料或输入正文。');
  const o={...opts,mode:n,body:opts.body||'',to:opts.to||'',print:n===6,copies:Number(opts.copies||1),price:Number(opts.price||0.2)};
  if(o.print&&(!Number.isInteger(o.copies)||o.copies<1||o.price<0||files.some(f=>kind(f)!=='pdf')))return notify('请使用 PDF，填写正整数份数和非负价格。');
  if(n===1&&o.limit&&!(o.limit>0))return notify('大小上限需要大于零。');
  const current=++token, batch=files.slice(), rows=crossCheck(batch,o);
  o.texts=new Map();o.cancelled=()=>current!==token;
  $('article').innerHTML='<div class="hero"><img src="assets/folder.svg" alt=""><h2 id="progress">正在检查</h2><p>所有内容均在本机处理</p>'+B('取消',"go('prep')")+'</div>';
  for(const [i,f] of batch.entries()){
    if(current!==token)return;
    $('#progress').textContent='正在检查 '+(i+1)+' / '+batch.length;
    await new Promise(r=>setTimeout(r,25));
    if(current!==token)return;
    const found=await inspect(f,o);
    if(current!==token)return;
    if(n===2&&o.minutes>0){
      const count=found.find(x=>/^已读取 \d+ 页/.test(x.title));
      if(count)found.push({level:2,title:'彩排参考',detail:'含隐藏页平均每页约 '+Math.round(o.minutes*60/parseInt(count.title.slice(4)))+' 秒',file:f.name});
    }
    rows.push(...found);
  }
  rows.push(...compareText(o.texts,versionPairs(batch,choices)));
  rows.sort((a,b)=>[0,1,3,2][a.level]-[0,1,3,2][b.level]);
  reportData={rows,mode:n,title:batch.map(f=>f.name).join('、')||data[n][0],time:new Date().toLocaleString('zh-CN')};
  if(keep){records.unshift(reportData);records.length=Math.min(records.length,30)}
  go('report');
  if(fast)modal('快速检查',summary(rows)+'<p>'+esc(reportData.title)+'</p>'+P('查看详情','dlg.close()'));
}
function report(){
  const {title,rows,time}=reportData;
  const buttons=files.map((f,i)=>{
    if(kind(f)==='zip'&&f.size<=48*MB)return B('整理副本','repack('+i+')')+(n===1?B('重命名副本','renameCopy('+i+')'):'');
    if(kind(f)==='pdf'&&f.size<=48*MB)return B('逐页预览','pdfView('+i+')')+(n===1?B('重命名副本','renameCopy('+i+')'):'');
    if(pictures.includes(kind(f))&&f.size<=48*MB)return B('遮挡与导出','editPhoto('+i+')')+(n===1?B('重命名副本','renameCopy('+i+')'):'');
    if(office.includes(kind(f))&&f.size<=48*MB&&rows.some(r=>r.file===f.name&&r.title.startsWith('含作者')))return B('移除作者','clean('+i+')')+(n===1?B('重命名副本','renameCopy('+i+')'):'');
    if(n===1)return B('重命名副本','renameCopy('+i+')');
    return '';
  });
  return B(I('ChevronLeft')+(files.length?'返回材料':'新检查'),"go('prep')",'link')+head(esc(title),summary(rows))+'<p>'+data[n][0]+' · '+time+'</p>'+
    buttons.map((b,i)=>b?'<div class="row tint"><span class="grow">'+esc(files[i].name)+'</span>'+b+'</div>':'').join('')+
    head('检查明细',B(I('Download')+'导出报告','downloadReport()','link'))+
    '<div class="flex filters">'+['全部',...labels].map((t,i)=>B(t,'filterRows('+(i-1)+')',i?'link':'quick')).join('')+'</div>'+
    '<div class="box" id="results">'+results(-1)+'</div><div class="actions">'+B('回到工作台',"go('home')")+(files.length?P('重新检查','run()'):'')+'</div><div class="note">结果仅覆盖已检查项，请自行确认交付版本。</div>';
}
function results(level){
  return reportData.rows.filter(r=>level<0||r.level===level).map(r=>'<div class="row">'+tag(r.level,labels[r.level])+'<span class="grow"><b>'+esc(r.title)+'</b><small>'+esc(r.detail)+'</small><small>'+esc(r.file)+'</small></span></div>').join('')||'<div class="pad">没有此类结果</div>';
}
function filterRows(level){$('#results').innerHTML=results(level);document.querySelectorAll('.filters button').forEach((b,i)=>b.className=i===level+1?'quick':'link')}
function save(blob,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name.replace(/[\\/]/g,'_');document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
function downloadReport(){
  const r=reportData;
  save(new Blob(['Before v1.2.0 · '+r.time+'\n'+r.title+'\n\n'+r.rows.map(x=>'['+labels[x.level]+'] '+x.title+'\n'+x.file+' · '+x.detail).join('\n\n')],{type:'text/plain;charset=utf-8'}),'Before-report.txt');
}
function renameCopy(i){
  const f=files[i];modal('重命名副本','<p>原文件保持不变，扩展名自动保留。</p><input type="text" id="newName"><div class="actions">'+P('保存副本','renameSave('+i+')')+'</div>');
  $('#newName').value=f.name.replace(/\.[^.]+$/,'');
}
function renameSave(i){
  const base=$('#newName').value.trim(),f=files[i];
  if(!base||/[\\/]/.test(base))return notify('请输入合法文件名。');
  save(f,base+(f.name.match(/\.[^.]+$/)?.[0]||''));dlg.close();
}
async function clean(i){
  const f=files[i];
  modal('移除作者属性','<p>仅移除核心属性中的作者和最后编辑者。正文、修订和批注仍保留。重新打包可能使签名失效。</p><div id="output">正在生成并复查副本…</div>');
  const out=$('#output');
  try{
    const copy=await stripOffice(f),rows=await inspect(copy);
    if(rows.some(r=>r.title==='无法完整检查'||r.title.startsWith('含作者')))throw Error('复查失败，已停止导出');
    out.innerHTML='<p>复查未发现上述两个字段 · '+esc(copy.name)+'</p><button class="btn primary">另存副本</button>';
    out.querySelector('button').onclick=()=>{save(copy,copy.name);dlg.close()};
  }catch(e){out.textContent=e.message}
}
async function editPhoto(i){
  const f=files[i];
  modal('图片副本','<p>在图片上拖动以遮挡区域。保存为重新绘制的 PNG，不复制原始 EXIF。请检查剩余画面。</p><canvas id="photo"></canvas><div class="actions">'+B('撤销','undoMask()')+P('另存 PNG','exportPhoto()')+'</div>');
  const canvas=$('#photo');
  try{
    const bmp=await createImageBitmap(f);
    if(!canvas.isConnected||!dlg.open){bmp.close();return}
    if(bmp.width*bmp.height>24000000){bmp.close();throw Error('图片超过 2400 万像素，请先缩小')}
    canvas.width=bmp.width;canvas.height=bmp.height;
    const c=canvas.getContext('2d'), masks=[];
    function paint(extra){
      c.clearRect(0,0,canvas.width,canvas.height);c.drawImage(bmp,0,0);c.fillStyle='#172234';
      for(const box of masks)c.fillRect(...box);
      if(extra)c.fillRect(...extra);
    }
    paint();
    let startPoint;
    const point=e=>{const b=canvas.getBoundingClientRect();return [(e.clientX-b.left)*canvas.width/b.width,(e.clientY-b.top)*canvas.height/b.height]};
    const rect=e=>{const [x,y]=point(e),[a,b]=startPoint;return [Math.floor(Math.min(a,x)),Math.floor(Math.min(b,y)),Math.ceil(Math.abs(x-a))+1,Math.ceil(Math.abs(y-b))+1]};
    canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);startPoint=point(e)};
    canvas.onpointermove=e=>{if(startPoint)paint(rect(e))};
    canvas.onpointercancel=()=>{startPoint=null;paint()};
    canvas.onpointerup=e=>{if(startPoint)masks.push(rect(e));startPoint=null;paint()};
    canvas.undo=()=>{masks.pop();paint()};
    canvas.export=()=>canvas.toBlob(blob=>{if(!blob)return notify('图片导出失败');save(blob,f.name.replace(/\.[^.]+$/,'_分享.png'));dlg.close()},'image/png');
    dlg.addEventListener('close',()=>{bmp.close();canvas.width=0},{once:true});
  }catch(e){notify('无法打开图片。'+e.message)}
}
function undoMask(){$('#photo')?.undo?.()}
function exportPhoto(){$('#photo')?.export?.()}
function meet(){
  return '<div class="box pad stack"><div class="flex actions">'+B('测试扬声器','tone()')+B('测试麦克风','device(false)')+B('测试摄像头','device(true)')+B('停止','stopMedia()')+'</div><p id="deviceState" role="status">请选择设备，授权后只在本机预览。</p><video id="camera" muted autoplay playsinline hidden></video><meter id="level" min="0" max="1" hidden></meter></div>'+head('共享前确认')+
    ['会议软件已选择同一组设备','私人窗口已关闭，通知已静音','只共享需要展示的窗口','已在会议软件内确认预览'].map(t=>'<label class="row"><input type="checkbox">'+t+'</label>').join('');
}
function stopMedia(){token++;
  cancelAnimationFrame(frame);
  stream?.getTracks().forEach(t=>t.stop());stream=null;
  if(ctx)ctx.close().catch(()=>{});ctx=null;
  if($('#camera')){$('#camera').srcObject=null;$('#camera').hidden=true;$('#level').hidden=true;$('#deviceState').textContent='测试已停止'}
}
function tone(){
  stopMedia();ctx=new AudioContext();
  const osc=ctx.createOscillator(),gain=ctx.createGain();gain.gain.value=0.05;
  osc.connect(gain).connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+0.6);
  $('#deviceState').textContent='请确认是否听到测试音。';
}
async function device(video){
  stopMedia();const id=++token;
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw Error('当前环境不提供设备接口，请改用浏览器。');
    const s=await navigator.mediaDevices.getUserMedia({video,audio:!video});
    if(id!==token||!$('#deviceState')){s.getTracks().forEach(t=>t.stop());return}
    stream=s;$('#deviceState').textContent=s.getTracks()[0].label||'测试中';
    if(video){
      $('#camera').hidden=false;$('#camera').srcObject=s;await $('#camera').play();
    }else{
      ctx=new AudioContext();await ctx.resume();if(id!==token||!ctx)return;
      const analyser=ctx.createAnalyser();ctx.createMediaStreamSource(s).connect(analyser);
      const arr=new Uint8Array(analyser.fftSize);$('#level').hidden=false;
      const tick=()=>{analyser.getByteTimeDomainData(arr);$('#level').value=Math.min(1,Math.max(...arr.map(v=>Math.abs(v-128)))/70);frame=requestAnimationFrame(tick)};tick();
    }
  }catch(e){if(id===token&&$('#deviceState')){stopMedia();$('#deviceState').textContent='设备不可用或未获授权。'+e.message}}
}
window.addEventListener('pagehide',stopMedia);
app.addEventListener('click',e=>{if(document.body.classList.contains('open')&&e.target===app)toggle()});
document.addEventListener('dragover',e=>{e.preventDefault();$('.hero')?.classList.add('drag')});
document.addEventListener('dragleave',()=>$('.hero')?.classList.remove('drag'));
document.addEventListener('drop',e=>{e.preventDefault();$('.hero')?.classList.remove('drag');if(!dlg.open)receive([...e.dataTransfer.files])});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')document.body.classList.remove('open');
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='o'&&!dlg.open){e.preventDefault();pick()}
});
go('home');

async function pdfView(i){
  const file=files[i];
  modal('页面预览','<div class="flex center"><button id="prev" class="btn">上一页</button><span id="pageLabel">正在加载</span><button id="next" class="btn">下一页</button></div><p class="note">按文档页序显示，字体、颜色与实际打印可能有差异。</p><canvas id="sheet"></canvas>');
  const canvas=$('#sheet'),info=$('#pageLabel'),prev=$('#prev'),next=$('#next');
  try{
    await withPDF(file,async doc=>{
      if(!canvas.isConnected||!dlg.open)return;
      let pageNo=1,closed=false,task;
      const finished=new Promise(resolve=>dlg.addEventListener('close',()=>{
        closed=true;task?.cancel();canvas.width=0;resolve();
      },{once:true}));
      async function draw(n){
        prev.disabled=next.disabled=true;
        pageNo=n;
        try{
          const page=await doc.getPage(n);if(closed)return;
          const view=page.getViewport({scale:1});
          const viewport=page.getViewport({scale:Math.min(1480/view.width,2000/view.height)});
          canvas.width=viewport.width;canvas.height=viewport.height;
          task=page.render({canvas,viewport,annotationMode:pdfjsLib.AnnotationMode.DISABLE});
          await task.promise;page.cleanup();
          info.textContent=n+' / '+doc.numPages+(opts.duplex?' · 第 '+Math.ceil(n/2)+' 张'+(n%2?'正面':'反面'):'');
        }catch(e){if(!closed)info.textContent='本页预览失败'}
        finally{prev.disabled=n===1;next.disabled=n===doc.numPages}
      }
      prev.onclick=()=>draw(pageNo-1);next.onclick=()=>draw(pageNo+1);
      await draw(1);await finished;
    });
  }catch(e){info.textContent='无法预览此 PDF'}
}

// Work from the original binary only after the user explicitly requests a new ZIP.
async function repack(i){
  const f=files[i];
  modal('整理 ZIP 副本','<p>勾选需要从新包排除的文件。默认全部保留，目录结构可能重新生成。未检查包内代码。</p><div id="zipList">正在读取目录…</div>');
  const container=$('#zipList');
  try{
    const z=await archive(f);
    const entries=Object.values(z.files).filter(e=>!e.dir);
    if(!entries.length||entries.length>1200)throw Error('整理功能仅支持含 1–1200 个文件的 ZIP。');
    const risks=new Set(reportData.rows.filter(r=>r.file===f.name&&['疑似私密配置','可能无需交付'].includes(r.title)).map(r=>r.detail.split(' · ')[0]));
    entries.sort((a,b)=>Number(risks.has(b.name))-Number(risks.has(a.name))||a.name.localeCompare(b.name));
    container.innerHTML='<div class="box zipEntries">'+entries.map((e,k)=>'<label class="row"><input type="checkbox" data-index="'+k+'"><span class="grow">'+esc(e.name)+'</span>'+(risks.has(e.name)?tag(1,'复核'):'')+'</label>').join('')+'</div><p id="zipCount"></p><div class="actions"><button class="btn primary">预览差异</button></div>';
    const button=container.querySelector('button'),count=container.querySelector('#zipCount');
    const selection=()=>[...container.querySelectorAll('input:checked')].map(el=>entries[+el.dataset.index].name);
    container.onchange=()=>{
      const len=selection().length;
      count.textContent='排除 '+len+' 项 · 保留 '+(entries.length-len)+' 个文件';
      button.disabled=len===0||len===entries.length;
    };
    container.onchange();
    button.onclick=()=>{
      const omit=selection();
      container.innerHTML='<div class="tint zipEntries">'+omit.map(name=>'<div>− '+esc(name)+'</div>').join('')+'</div><p>原包保持不变。新包保留 '+(entries.length-omit.length)+' 个文件。请核对排除项。</p><div class="actions">'+B('重新选择','repack('+i+')')+'<button class="btn primary" id="zipSave">生成并复查</button></div>';
      container.querySelector('#zipSave').onclick=async()=>{
        container.textContent='正在重新打包…';
        try{
          const deleted=new Set(omit);
          const expected=entries.filter(e=>!deleted.has(e.name)).map(e=>e.name).sort();
          for(const name of omit)z.remove(name);
          const blob=await z.generateAsync({type:'blob',compression:'DEFLATE'});
          if(blob.size>48*MB)throw Error('生成结果超过 48 MB');
          const copy=new File([blob],f.name.replace(/\.zip$/i,'_副本.zip'),{type:'application/zip'});
          const check=await archive(copy);
          const actual=Object.values(check.files).filter(e=>!e.dir).map(e=>e.name).sort();
          if(JSON.stringify(expected)!==JSON.stringify(actual))throw Error('目录复核不一致，已取消导出');
          const warnings=(await inspect(copy)).filter(r=>r.level<=1);
          container.innerHTML='<p>目录复核一致 · '+actual.length+' 个文件，仍有 '+warnings.length+' 项需复核。</p><button class="btn primary">保存 ZIP 副本</button>';
          container.querySelector('button').onclick=()=>{save(copy,copy.name);dlg.close()};
        }catch(e){container.textContent=e.message}
      };
    };
  }catch(e){container.textContent=e.message}
}
