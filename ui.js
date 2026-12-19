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
const tag=(j,t)=>`<span class="tag" style="color:var(--level-${j})">${I(['CircleAlert','TriangleAlert','CircleCheck','CircleHelp'][j])}${t}</span>`
function modal(t,s){dlg.setAttribute("aria-labelledby","dialogTitle");dlg.innerHTML=`<div class="flex"><h2 class="grow" id="dialogTitle">${t}</h2><button class="icon" aria-label="关闭" onclick="dlg.close()">${I('X')}</button></div>`+s;if(!dlg.open)dlg.showModal()}
// A closed dialog may still hold a preview, report text or a file handler.
dlg.addEventListener('close',()=>{
  if(!dlg.open)dlg.replaceChildren();
});
function nav(i,k,t,c){return B(I(k,c)+t,typeof i==='number'?'start('+i+')':"go('"+i+"')",page===i||(page==='snapshot'&&i==='history')||(['prep','report'].includes(page)&&n===i)?'on':'')}
function menu(){return `<aside id="sidebar" aria-label="导航"><div class="brand"><img src="assets/Before.svg" alt="">Before</div>${nav('home','PanelsTopLeft','工作台')}${nav('history','History','检查记录')}${nav('rules','SlidersHorizontal','规则库')}<small>检查场景</small>${data.map(([t,k,c],i)=>nav(i,k,t,c)).join('')}<footer><div>${nav('settings','Settings','设置')}</div></footer></aside><div id="sidebarShade" aria-hidden="true" hidden onclick="toggle()"></div>`}

const scopes=[
 '检查 Office 批注、修订和作者，比较同名源稿与 PDF 的保存时间和段落，也支持纯文本占位词。',
 '填写明确要求，逐项匹配文件名、扩展名、大小和材料清单。可同时检查文件内容。',
 '选择 PPTX，检查隐藏页、备注、外部依赖和字体。检查后可按可见页计时彩排。',
 '核对收件人格式、附件数量、引用历史和附件列表。可用《报告.pdf》标明正文中的文件名。',
 '查看图片与 JPEG 定位字段。在预览中拖动画框，导出遮挡后的 PNG。',
 '选择 ZIP，查找常见私密配置、缓存、日志和 README 中的本地路径。',
 '查看 PDF 版式，按页码、单双面和份数估算纸张与费用。',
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
// Files and source/PDF pairings belong to one batch. Input fields belong to
// their individual scenes. Neither is attached to history snapshots.
let drafts=new Map(),suspended=null;
function filled(values){
  return Object.values(values).some(v=>typeof v==='string'?v.trim().length>0:!!v);
}
function inputScenes(){
  return data.map((_,i)=>i).filter(i=>filled(i===n?opts:(drafts.get(i)||{})));
}
function hasWork(){
  return files.length>0||inputScenes().length>0;
}
function beginBatch(mode){
  choices.clear();drafts=new Map();opts={};files=[];n=mode;
}
function suspendBatch(){
  if(!suspended&&hasWork())suspended={files,choices:new Map(choices),drafts,opts,n};
}
function restoreBatch(){
  if(!suspended)return;
  const active=suspended;
  suspended=null;
  files=active.files;drafts=active.drafts;opts=active.opts;n=active.n;
  choices.clear();
  for(const [src,pdf] of active.choices)choices.set(src,pdf);
}
function returnToBatch(){
  restoreBatch();
  go('prep');
}
function quickNotice(){
  if(!suspended)return '';
  return '<div class="flex tint workNotice"><span class="grow">临时检查 · 已保留原任务</span>'+
    B('返回原任务','returnToBatch()','link')+'</div>';
}
function resumeCard(){
  if(!hasWork())return '';
  const scenes=inputScenes();
  const description=scenes.length?'已填写 · '+scenes.map(i=>data[i][0]).join('、'):'当前场景 · '+data[n][0];
  return '<div class="flex tint workNotice">'+tile(data[n][1],data[n][2])+
    '<div class="grow"><b>当前材料 · '+files.length+' 份</b><small>'+description+'</small><small>在工作台重新选择或拖入文件将替换材料和输入。</small></div>'+
    B('继续检查 '+I('ArrowRight'),"go('prep')",'link')+'</div>';
}
function clearFields(){
  opts={};drafts.delete(n);go('prep');
}
function start(i){
  quick=false;
  if(suspended)restoreBatch();
  if(i!==n){
    drafts.set(n,opts);
    opts=drafts.get(i)||{};
    n=i;
  }
  go('prep');
}
function go(p){
  if(suspended&&!['prep','report'].includes(p))restoreBatch();
  if(p!=='report')liveDecks.clear();
  if(!['report','snapshot'].includes(p))reportData=null;
  token++;
  stopMedia();dlg.close();page=p;document.body.classList.remove('open');
  const title={home:'工作台',history:'检查记录',settings:'设置',rules:'规则库',prep:data[n][0],report:'检查结果',snapshot:'历史报告'}[p];
  app.innerHTML=menu()+`<main><div class="bar"><button id="sidebarToggle" aria-controls="sidebar" class="icon" aria-label="切换侧栏" onclick="toggle()">${I('PanelLeft')}</button><b class="grow">${title}</b><span class="local">${I('ShieldCheck')}完全本地</span><button class="icon paletteTrigger" title="查找操作 (${modifier}K)" aria-label="查找操作" onclick="openPalette()">${I('Search')}<kbd>${modifier}K</kbd></button>${B(I('Zap')+'快速检查','pick(true)','quick')}</div><article tabindex="-1" aria-label="${title}">${({home,history:historyPage,settings,rules,prep,report,snapshot:report})[p]()}</article></main>`;
  updateSidebar();
  $('aside .on')?.setAttribute('aria-current','page');
  document.title=title+' · Before';
  if(keyboardInput)$('article').focus({preventScroll:true});
  if(['report','snapshot'].includes(p))$('.filters button').setAttribute('aria-pressed','true');
  window.scrollTo(0,0);
}
function home(){
  return `<div class="hero"><img src="assets/folder.svg" alt=""><h1><span class="desktopTitle">拖入文件，开始检查</span><span class="mobileTitle">选择文件，开始检查</span></h1><p>Office 文档、PDF、图片、文本和 ZIP · 单份上限 48 MB</p><div class="flex center">${P(I('FolderOpen')+(hasWork()?'选择新一批':'选择文件'),'pick()')}${B(I('Plus')+'添加要求','start(1)')}</div></div>`+
    resumeCard()+
    (records.length?head('最近检查',B('查看全部'+I('ChevronRight'),"go('history')",'link'))+recent(3):head('常用场景')+cards([1,2,4]))+
    '<div class="note">Before 1.8.0　·　One last check.</div>';
}
function cards(indices){
  return '<div class="box">'+indices.map(i=>B(tile(data[i][1],data[i][2])+'<span class="grow"><b>'+data[i][0]+'</b><small>'+scopes[i]+'</small></span>'+I('ChevronRight'),'start('+i+')','row')).join('')+'</div>';
}
function rules(){return '<h1>内置规则</h1><p>选择场景配置本次检查。所有规则均在本机运行。</p>'+cards(data.map((_,i)=>i))}
function settings(){
  return '<h1>设置</h1>'+head('外观和隐私')+'<div class="box">'+
    [['Moon','深色外观',document.body.classList.contains('dark'),"document.body.classList.toggle('dark',this.checked)"],['History','本次会话记录后续检查',keep,'keep=this.checked']].map(([i,t,v,f])=>`<label class="row">${I(i)}<span class="grow">${t}</span><input type="checkbox" ${v?'checked':''} onchange="${f}"></label>`).join('')+
    '</div>'+head('本地数据',B('清空会话','resetAll()','link'))+
    '<div class="tint">文件、输入和报告仅留在当前窗口内存中。导出的报告可能包含批注、路径及个人信息，请谨慎分享。清空会话不会删除你保存的副本。</div>'+head('Before v1.8.0')+'<p>离线版 · 不调用云端模型，不收集使用数据。结果只覆盖列出的检查范围。</p>';
}
function resetAll(){
  suspended=null;beginBatch(0);quick=false;records=[];reportData=null;
  $('#picker').value='';$('#templatePicker').value='';
  go('home');
}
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
function openRecord(i){
  reportData=records[i];go('snapshot');
}
function deleteRecord(){
  if(page!=='snapshot')return;
  records=records.filter(record=>record!==reportData);
  go('history');
}
function pick(fast=false){
  quick=fast;$('#picker').value='';$('#picker').click();
}
$('#picker').onchange=e=>{
  const chosen=[...e.target.files],fast=quick;
  quick=false;e.target.value='';receive(chosen,fast);
};
$('#picker').oncancel=()=>{quick=false};
function receive(incoming,fast=false){
  if(!incoming.length)return;
  const replace=page!=='prep'||fast||n===7;
  const next=replace?incoming:files.concat(incoming);
  if(next.length>20||next.reduce((s,f)=>s+f.size,0)>120*MB)return notify('每次最多 20 份材料，总计不超过 120 MB。');
  if(replace){
    if(fast)suspendBatch();
    else suspended=null;
    beginBatch(incoming.length===1?recommend(incoming[0]):0);
  }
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
// No scripts, expressions, model calls, file paths or saved file contents in rules.
const submissionFields=[
  ['required','必需材料'],['keyword','文件名关键词'],['formats','允许的扩展名'],['limit','单份大小上限（MiB）']
];
function validateSubmission(rules,allowEmpty=false){
  if(!rules||Array.isArray(rules)||typeof rules!=='object')throw Error('不支持此模板格式。');
  const supported=new Set(submissionFields.map(([key])=>key));
  if(Object.keys(rules).some(k=>!supported.has(k)))throw Error('模板包含未知检查项，请使用 Before 导出的模板。');
  const checked={};
  for(const [key] of submissionFields){
    const value=rules[key]??'';
    if(typeof value!=='string'||value.length>2048||/[\u0000-\u001f]/.test(value))
      throw Error('模板字段应为不超过 2048 字符的单行文字。');
    checked[key]=value.trim();
  }
  if(!allowEmpty&&!Object.values(checked).some(Boolean))throw Error('请至少填写一条要求，再保存为模板。');
  if(checked.limit&&(!Number.isFinite(+checked.limit)||!(+checked.limit>0)||!/^\d*\.?\d+(?:e[+-]?\d+)?$/i.test(checked.limit)))
    throw Error('大小上限需要填写大于零的数字。');
  if(checked.formats&&(!formatList(checked.formats).length||formatList(checked.formats).some(x=>!/^[a-z0-9]{1,12}$/.test(x))))
    throw Error('请输入扩展名，用逗号分隔，例如 PDF, DOCX。');
  if(checked.required&&(!ruleList(checked.required).length||ruleList(checked.required).length>60))
    throw Error('必需材料请填写 1 至 60 项，以逗号分隔。');
  return checked;
}
function showSubmissionRules(rules,importing){
  const rows=submissionFields.map(([key,label])=>
    '<div class="row"><span class="grow"><small>'+label+'</small><b>'+esc(rules[key]||'不限')+'</b></span></div>').join('');
  modal(importing?'核对模板内容':'保存为本地模板',
    '<div class="box">'+rows+'</div><p>'+(importing?
      '应用后将替换当前提交要求，保留已选文件。':'模板仅保存以上四项，可能包含学号等个人信息。分享前请核对。')+
    '</p><div class="actions">'+B('取消','dlg.close()')+'<button class="btn primary" id="acceptTemplate">'+
    (importing?'应用模板':'保存 JSON')+'</button></div>');
  $('#acceptTemplate').onclick=()=>{
    if(importing){opts=rules;go('prep')}
    else {
      const payload=JSON.stringify({schema:'before.submit.v1',rules},null,2);
      save(new Blob([payload],{type:'application/json'}),'Before-submit.json');
      dlg.close();
    }
  };
}
function exportTemplate(){
  try{showSubmissionRules(validateSubmission(opts),false)}
  catch(e){notify(e.message)}
}
$('#templatePicker').onchange=async e=>{
  const file=e.target.files[0],active=token;
  e.target.value='';
  if(!file)return;
  if(file.size>32768)return notify('模板文件不能超过 32 KiB。');
  try{
    const body=JSON.parse(await file.text());
    if(active!==token||n!==1||page!=='prep')return;
    if(body?.schema!=='before.submit.v1')throw Error('请选择 Before 提交要求模板。');
    showSubmissionRules(validateSubmission(body.rules),true);
  }catch(e){
    if(active===token)notify(e instanceof SyntaxError?'模板不是有效的 JSON 文件。':e.message);
  }
};

function prep(){
  const [title,icon,color,en]=data[n];
  let html=quickNotice()+`<div class="flex">${tile(icon,color)}<div><h1>${title}</h1><small>${en}</small></div></div><p>${scopes[n]}</p>`;
  if(n===7)return html+meet();
  if(filled(opts)){
    html+='<div class="flex tint draftNote"><small class="grow">保留了本场景的输入，仅在本次任务中使用。</small>'+B('清空输入','clearFields()','link')+'</div>';
  }
  html+=head('材料 · '+files.length, B(I('Plus')+'添加文件','pick()','link'))+
    (files.length?'<div class="box">'+files.map((f,i)=>'<div class="row">'+format(f)+'<span class="grow"><b>'+esc(f.name)+'</b><small>'+size(f)+'</small></span>'+B('移除','removeFile('+i+')','link')+'</div>').join('')+'</div>':B(I('FolderOpen')+'选择文件或拖到这里','pick()','empty'));
  if(n!==6)html+=pairControls();
  if(n===1||n===3)html+=head(n===1?'提交要求':'附件清单',n===1?B('导入模板',"$('#templatePicker').click()",'link')+B('保存模板','exportTemplate()','link'):'')+'<div class="box pad stack">'+field('required','必需材料','如 成绩单, 课程说明 · 按文件名匹配，逗号分隔')+(n===1?field('keyword','每份文件名必须包含','如学号')+field('formats','允许的扩展名','例如 PDF, DOCX · 留空不限')+field('limit','单份大小上限（MiB）','不限','number'):'')+'</div>';
  if(n===2)html+=head('汇报时长')+field('minutes','每份演示的目标时长（分钟）','例如 10 · 留空只计时','number');
  if(n===6)html+=head('打印设置')+'<div class="box pad stack"><label><input type="checkbox" '+(opts.duplex?'checked':'')+' onchange="opts.duplex=this.checked"> 双面打印</label>'+field('copies','份数','默认 1','number')+field('price','每面价格（元）','默认 0.20','number')+
    field('range','打印页码','例如 1-3, 5 · 留空打印全部')+
    '<small>每个文件使用同一页码范围，逐份单独起印。仅影响估算和预览中的纸张位置，检查仍覆盖原文档。</small></div>';
  if(n===3||n===8)html+=head('文案')+(n===3?field('to','收件人','name@example.com'):'')+'<textarea placeholder="粘贴正文" oninput="opts.body=this.value">'+esc(opts.body||'')+'</textarea>';
  return html+'<div class="actions">'+B('清空材料',"choices.clear();files=[];go('prep')")+P('开始检查'+I('ArrowRight'),'run()')+'</div>';
}
async function run(fast=false){
  if(page==='snapshot')return;
  if(!files.length&&(![3,8].includes(n)||!opts.body?.trim()))return notify('请先添加材料或输入正文。');
  const o={...opts,mode:n,body:opts.body||'',to:opts.to||'',print:n===6,copies:Number(opts.copies||1),price:Number(opts.price||0.2)};
  if(n===2){
    if(document.querySelector('article input[type=number]:invalid')||
       (o.minutes&&(!Number.isSafeInteger(Math.round(Number(o.minutes)*60))||Number(o.minutes)*60<1)))
      return notify('请填写至少 1 秒的正数时长（单位为分钟），或留空。');
    o.decks=new Map();
  }
  if(o.print){
    if(files.some(f=>kind(f)!=='pdf'))return notify('打印检查仅支持 PDF。');
    if(document.querySelector('article input[type=number]:invalid'))return notify('请核对份数与价格，填写有效的非负数字。');
    if(!Number.isSafeInteger(o.copies)||o.copies<1)return notify('请填写可精确表示的正整数份数。');
    if(!Number.isSafeInteger(Math.round(o.price*100))||o.price<0||Number(o.price.toFixed(2))!==o.price)
      return notify('每面价格应为可精确计费的非负金额，最多保留两位小数。');
    try{o.ranges=parsePrintRange(o.range)}
    catch(e){return notify(e.message)}
    o.estimates=[];
  }
  if(n===1){
    try{Object.assign(o,validateSubmission(opts,true))}
    catch(e){return notify(e.message)}
  }
  if(n===3&&ruleList(o.required).length>60)return notify('单次最多核对 60 项必需材料。');
  const current=++token,batch=files.slice(),pairs=versionPairs(batch,choices);
  const rows=crossCheck(batch,o);
  o.texts=new Map();
  o.comparisonFiles=new Set(pairs.filter(p=>p.pdf).flatMap(p=>[p.src,p.pdf]));
  o.cancelled=()=>current!==token;
  $('article').innerHTML=`<div class="hero scan">
    <img src="assets/folder.svg" alt="">
    <h2 id="progress" role="status">正在检查</h2>
    <div id="scanName"></div>
    <progress id="scanBar" aria-label="已检查文件数" value="0" max="${batch.length||1}"></progress>
    <p id="scanDetail">所有内容均在本机处理</p>
    ${B('取消',"go('prep')")}
  </div>`;
  $('.paletteTrigger').disabled=true;
  $('.bar .quick').disabled=true;
  document.dispatchEvent(new Event('before:scan'));
  const detail=$('#scanDetail');
  o.progress=message=>{if(!o.cancelled())detail.textContent=message};
  try{
    for(const [i,f] of batch.entries()){
      $('#progress').textContent='正在检查 '+(i+1)+' / '+batch.length;
      $('#scanName').textContent=f.name;
      o.lastYield=-Infinity;
      await checkpoint(o,'正在读取文件');
      const found=await inspect(f,o);
      if(o.cancelled())return;
      for(const row of found){row.indices=[i];row.fileFinding=true}
      rows.push(...found);
      $('#scanBar').value=i+1;
    }
    if(o.print&&batch.length>1)rows.push(printSummary(o,batch.length));
    if(pairs.length){
      $('#progress').textContent='正在对照版本';
      $('#scanName').textContent='';
      o.lastYield=-Infinity;
      await checkpoint(o,'匹配源稿和导出件');
      rows.push(...await compareText(o.texts,pairs,batch,o));
    }
  }catch(error){
    if(!o.cancelled()){
      go('prep');
      notify('本轮检查已停止，材料仍保留。'+String(error.message||'请重试').slice(0,160));
    }
    return;
  }finally{
    o.texts.clear();
    o.comparisonFiles.clear();
  }
  if(o.cancelled())return;
  const rank=row=>row.title==='部分明细已省略'?-1:[0,1,3,2][row.level];
  rows.sort((a,b)=>rank(a)-rank(b));
  reportData={rows,mode:n,names:batch.map(f=>f.name),title:batch.map(f=>f.name).join('、')||data[n][0],time:new Date().toLocaleString('zh-CN')};
  if(keep){records.unshift(reportData);records.length=Math.min(records.length,30)}
  liveDecks=o.decks||new Map();
  go('report');
  if(fast)modal('快速检查',summary(rows)+'<p>'+esc(reportData.title)+'</p>'+P('查看详情','dlg.close()'));
}
function report(){
  const {title,rows,time,mode}=reportData;
  const historical=page==='snapshot';
  const editable=!historical&&(files.length>0||!!opts.body?.trim());
  const buttons=historical?[]:files.map((f,i)=>{
    if(kind(f)==='zip'&&f.size<=48*MB)return B('整理副本','repack('+i+')')+(n===1?B('重命名副本','renameCopy('+i+')'):'');
    if(kind(f)==='pdf'&&f.size<=48*MB)return B('逐页预览','pdfView('+i+')')+(n===1?B('重命名副本','renameCopy('+i+')'):'');
    if(pictures.includes(kind(f))&&f.size<=48*MB)return B('遮挡与导出','editPhoto('+i+')')+(n===1?B('重命名副本','renameCopy('+i+')'):'');
    const rehearse=liveDecks.has(f)?P('计时彩排','rehearseDeck('+i+')'):'';
    if(office.includes(kind(f))&&f.size<=48*MB&&rows.some(r=>r.indices?.includes(i)&&r.title.startsWith('含作者')))return B('移除作者','clean('+i+')')+rehearse+(n===1?B('重命名副本','renameCopy('+i+')'):'');
    if(rehearse)return rehearse;
    if(n===1)return B('重命名副本','renameCopy('+i+')');
    return '';
  });
  const top=historical?
    '<div class="flex">'+B(I('ChevronLeft')+'返回检查记录',"go('history')",'link')+
    '<span class="grow"></span>'+B('删除此记录','deleteRecord()','link')+'</div>'+
    '<div class="flex tint workNotice"><span class="grow">只读历史报告 · 未保留原文件</span>'+
    (hasWork()?B('返回当前任务',"go('prep')",'link'):'')+'</div>':
    quickNotice()+B(I('ChevronLeft')+(editable?'返回材料':'新检查'),"go('prep')",'link');
  return top+head(esc(title),summary(rows))+'<p>'+data[mode][0]+' · '+time+'</p>'+
    (!historical&&mode===1&&files.length?head('提交材料 · '+files.length+' 份',P('整理提交包','submissionBundle()')):'')+
    buttons.map((b,i)=>b?'<div class="row tint"><span class="grow">'+esc(files[i].name)+'</span>'+b+'</div>':'').join('')+
    head('检查明细',B(I('Download')+'导出报告','exportOptions()','link'))+
    reportTools()+
    '<div class="box" id="results">'+resultPage(rows)+'</div><div class="actions">'+B('回到工作台',"go('home')")+(editable?P('重新检查','run()'):'')+'</div><div class="note">结果仅覆盖已检查项，请自行确认交付版本。</div>';
}
function reportTools(){
  const options=reportData.names.map((name,i)=>`<option value="${i}">${i+1} · ${esc(name)}</option>`);
  const hasGlobal=reportData.rows.some(r=>!r.indices?.length);
  return `<div class="report-tools">
    <input type="search" maxlength="160" aria-label="搜索结果" placeholder="搜索标题、依据或文件名" oninput="filterRows()">
    <select aria-label="按材料筛选" onchange="filterRows()">
      <option value="all">全部材料</option>
      ${hasGlobal?'<option value="global">整批检查项</option>':''}
      ${options.join('')}
    </select></div>
    <div class="flex filters" data-level="-1">${['全部',...labels].map((t,i)=>B(t,'filterRows('+(i-1)+')',i?'link':'quick')).join('')}</div>
    <div class="flex report-count"><small class="grow" id="count" aria-live="polite">共 ${reportData.rows.length} 项</small>
    ${B('重置筛选','resetFilters()','link')}</div>`;
}
function selectedRows(){
  const level=Number($('.filters').dataset.level);
  const query=$('.report-tools input').value.trim().normalize().toLowerCase();
  const choice=$('.report-tools select').value;
  return reportData.rows.filter(r=>{
    if(level!==-1&&r.level!==level)return false;
    if(choice==='global'&&r.indices?.length)return false;
    if(choice!=='all'&&choice!=='global'&&!r.indices?.includes(+choice))return false;
    return !query||[r.title,r.detail,r.file].some(s=>s.normalize().toLowerCase().includes(query));
  });
}
const pageSize=60;
function resultPage(rows,start=0){
  const items=rows.slice(start,start+pageSize).map(r=>
    '<div class="row">'+tag(r.level,labels[r.level])+
    '<span class="grow"><b>'+esc(r.title)+'</b><small>'+esc(r.detail)+'</small><small>'+esc(reportSource(r))+'</small></span>'+
    (page==='report'&&Number.isInteger(r.pageNumber)?B('查看第 '+r.pageNumber+' 页','pdfView('+r.indices[0]+','+r.pageNumber+')','link pageJump'):'')+'</div>'
  ).join('');
  if(!items)return '<div class="pad">没有匹配的检查项。请调整筛选条件。</div>';
  const next=start+pageSize;
  return items+(next<rows.length?
    '<div class="row center" id="moreResults">'+B('继续显示 · 剩余 '+(rows.length-next)+' 项','appendResults('+next+')','link')+'</div>':'');
}
function appendResults(start){
  const button=$('#moreResults');
  if(!button)return;
  const previous=button.previousElementSibling;
  button.outerHTML=resultPage(selectedRows(),start);
  const first=previous.nextElementSibling;
  first.tabIndex=-1;first.focus({preventScroll:true});
}
function filterRows(level){
  if(level!==undefined) $('.filters').dataset.level=level;
  const rows=selectedRows();
  $('#results').innerHTML=resultPage(rows);
  $('#count').textContent='显示 '+rows.length+' / '+reportData.rows.length+' 项';
  document.querySelectorAll('.filters button').forEach((b,i)=>{
    const active=i===Number($('.filters').dataset.level)+1;
    b.className=active?'quick':'link';
    b.setAttribute('aria-pressed',String(active));
  });
}
function resetFilters(){
  $('.report-tools input').value='';
  $('.report-tools select').value='all';
  filterRows(-1);
}
function exportOptions(){
  const rows=selectedRows();
  const all=reportData.rows;
  modal('导出报告','<p>导出包含尚未展开的匹配项。详细报告含文件名、路径、批注或原文片段。仅需分享数量时，请使用匿名统计。</p>'+
    '<div class="stack"><label>文件格式<select id="reportFormat"><option value="txt">纯文本 · TXT</option>'+
    '<option value="html">可打印网页 · HTML</option></select></label>'+
    '<small>网页可离线打开，用浏览器打印或另存为 PDF。</small><div>'+B('仅导出匿名统计 · 当前 '+rows.length+' 项','downloadReport(true,true)')+'</div>'+
    (rows.length&&rows.length<all.length?'<div>'+B('导出筛选结果 · '+rows.length+' 项','downloadReport(true,false)')+'</div>':'')+
    '<div>'+P('导出全部详情 · '+all.length+' 项','downloadReport(false,false)')+'</div></div>');
}
function downloadReport(filtered,countsOnly){
  const r=reportData;
  const rows=filtered?selectedRows():r.rows;
  const model=reportModel(r,rows,countsOnly,'Before v1.8.0');
  const html=$('#reportFormat').value==='html';
  const content=html?printableReport(model):textReport(model);
  const type=html?'text/html':'text/plain';
  const base=countsOnly?'Before-summary':'Before-report';
  save(new Blob([content],{type:type+';charset=utf-8'}),base+(html?'.html':'.txt'));
  dlg.close();
}
function save(blob,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name.replace(/[\\/]/g,'_');document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
function renameCopy(i){
  const f=files[i];modal('重命名副本','<p>原文件保持不变，扩展名自动保留。</p><input type="text" id="newName"><div class="actions">'+P('保存副本','renameSave('+i+')')+'</div>');
  $('#newName').value=splitDeliveryName(f.name)[0];
}
function renameSave(i){
  const base=$('#newName').value.trim(),f=files[i];
  const name=base+splitDeliveryName(f.name)[1];
  const problem=deliveryError(name);
  if(!base||problem){
    const input=$('#newName');
    input.setCustomValidity(problem||'请填写文件名');
    input.oninput=()=>input.setCustomValidity('');
    input.reportValidity();return;
  }
  save(f,name);dlg.close();
}
async function clean(i){
  const f=files[i];
  modal('移除作者属性','<p>仅移除核心属性中的作者和最后编辑者。正文、修订和批注仍保留。重新打包可能使签名失效。</p><div id="output">正在生成并复查副本…</div>');
  const out=$('#output');
  try{
    const cancelled=()=>!out.isConnected||!dlg.open;
    const copy=await stripOffice(f);
    if(cancelled())return;
    const rows=await inspect(copy,{cancelled});
    if(cancelled())return;
    if(rows.some(r=>r.title==='无法完整检查'||r.title.startsWith('含作者')))throw Error('复查失败，已停止导出');
    out.innerHTML='<p>复查未发现上述两个字段 · '+esc(copy.name)+'</p><button class="btn primary">另存副本</button>';
    out.querySelector('button').onclick=()=>{save(copy,copy.name);dlg.close()};
  }catch(e){out.textContent=e.message}
}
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

document.addEventListener('dragover',e=>{e.preventDefault();$('.hero')?.classList.add('drag')});
document.addEventListener('dragleave',()=>$('.hero')?.classList.remove('drag'));
document.addEventListener('drop',e=>{e.preventDefault();$('.hero')?.classList.remove('drag');if(!dlg.open)receive([...e.dataTransfer.files])});
go('home');

async function pdfView(i,initial=1){
  const file=files[i],printing=n===6,ranges=printing?parsePrintRange(opts.range):[];
  const duplex=opts.duplex;
  modal('页面预览',
    '<div class="pdfControls"><div class="flex center">'+
    '<button id="prev" class="btn" disabled>上一页</button>'+
    '<input aria-label="跳至页码" id="goPage" type="number" min="1" step="1" disabled>'+
    '<button id="jumpPage" class="btn" disabled>跳转</button>'+
    '<button id="next" class="btn" disabled>下一页</button></div>'+
    '<small id="pageLabel" role="status">正在加载</small></div>'+
    '<canvas id="sheet" aria-label="PDF 页面"></canvas>'+
    '<p class="note">按文档页序显示，不渲染批注。字体、颜色与实际打印可能有差异。</p>');
  const canvas=$('#sheet'),info=$('#pageLabel'),prev=$('#prev'),next=$('#next');
  const input=$('#goPage'),jump=$('#jumpPage');
  try{
    await withPDF(file,async doc=>{
      if(!canvas.isConnected||!dlg.open)return;
      let pageNo=initial,closed=false,task;
      input.max=doc.numPages;
      const finished=new Promise(resolve=>dlg.addEventListener('close',()=>{
        closed=true;task?.cancel();canvas.width=0;resolve();
      },{once:true}));
      async function draw(number){
        if(closed)return;
        if(!Number.isInteger(number)||number<1||number>doc.numPages){
          info.textContent='请输入 1 到 '+doc.numPages+' 之间的整数页码';
          input.focus();return;
        }
        prev.disabled=next.disabled=jump.disabled=input.disabled=true;
        input.value=number;
        pageNo=number;
        canvas.hidden=true;
        info.textContent='正在加载第 '+number+' 页';
        let page;
        try{
          page=await doc.getPage(number);if(closed)return;
          const view=page.getViewport({scale:1});
          const viewport=page.getViewport({scale:Math.min(1480/view.width,2000/view.height)});
          canvas.width=viewport.width;canvas.height=viewport.height;
          task=page.render({canvas,viewport,annotationMode:pdfjsLib.AnnotationMode.DISABLE});
          await task.promise;
          if(closed)return;
          canvas.hidden=false;
          const [x,y,right,top]=page.view;
          const dimensions=[right-x,top-y].map(v=>Math.round(v*page.userUnit*25.4/72));
          if(page.rotate%180)dimensions.reverse();
          const position=printing?' · '+printPosition(number,doc.numPages,ranges,duplex):'';
          info.textContent=number+' / '+doc.numPages+position+' · '+paperLabel(...dimensions);
          dlg.scrollTop=0;
        }catch(e){if(!closed)info.textContent='第 '+number+' 页预览失败'}
        finally{
          page?.cleanup();
          prev.disabled=number===1;next.disabled=number===doc.numPages;
          input.disabled=jump.disabled=false;
        }
      }
      prev.onclick=()=>draw(pageNo-1);next.onclick=()=>draw(pageNo+1);
      jump.onclick=()=>draw(input.valueAsNumber);
      input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();jump.click()}};
      await draw(initial);await finished;
    });
  }catch(e){info.textContent='无法预览此 PDF'}
}

// Every file is opt-in for exclusion, including entries outside the report limit.
async function repack(i){
  const f=files[i];
  modal('整理 ZIP 副本','<p>勾选要排除的文件。默认全部保留，不执行包内代码。</p><div id="zipList">正在读取目录…</div>');
  const container=$('#zipList');
  const active=()=>container.isConnected&&dlg.open;
  try{
    const z=await archive(f);
    if(!active())return;
    const entries=zipEntries(z);
    if(!entries.length||entries.length>1200)throw Error('整理功能仅支持含 1–1200 个文件的 ZIP。');
    const omitted=new Set();
    let query='',mode='all';
    function render(){
      container.innerHTML=`<div class="report-tools">
        <input type="search" aria-label="查找包内文件" placeholder="查找文件或目录">
        <select aria-label="筛选包内文件">
          <option value="all">全部文件</option>
          <option value="private">疑似私密配置</option>
          <option value="other">可能无需交付</option>
          <option value="omitted">已选排除项</option>
        </select></div>
        <div class="box zipEntries"></div><p id="zipCount" aria-live="polite"></p>
        <div class="actions"><button class="btn" id="clearZip">清空选择</button>
        <button class="btn primary" id="previewZip">预览差异</button></div>`;
      const search=container.querySelector('input');
      const filter=container.querySelector('select');
      const list=container.querySelector('.zipEntries');
      const count=container.querySelector('#zipCount');
      const button=container.querySelector('#previewZip');
      const clear=container.querySelector('#clearZip');
      search.value=query;filter.value=mode;
      function update(){
        count.textContent='当前显示 '+list.childElementCount+' 项 · 共排除 '+omitted.size+' 项 · 保留 '+(entries.length-omitted.size)+' 个文件';
        clear.disabled=omitted.size===0;
        button.disabled=omitted.size===0||omitted.size===entries.length;
      }
      function refresh(){
        query=search.value;mode=filter.value;
        const match=query.trim().normalize().toLowerCase();
        list.innerHTML=entries.map(({entry,priority},k)=>{
          if(match&&!entry.name.normalize().toLowerCase().includes(match))return '';
          if(mode==='private'&&priority!==2||mode==='other'&&priority!==1||mode==='omitted'&&!omitted.has(entry.name))return '';
          const hint=priority===2?tag(1,'配置'):priority===1?tag(1,'复核'):'';
          return '<label class="row"><input type="checkbox" data-index="'+k+'" '+(omitted.has(entry.name)?'checked':'')+'><span class="grow">'+esc(entry.name)+'</span>'+hint+'</label>';
        }).join('');
        update();
      }
      list.onchange=e=>{
        const name=entries[Number(e.target.dataset.index)].entry.name;
        if(e.target.checked)omitted.add(name);else omitted.delete(name);
        if(mode==='omitted')refresh();else update();
      };
      clear.onclick=()=>{omitted.clear();refresh()};
      search.oninput=filter.onchange=refresh;
      button.onclick=preview;
      refresh();
    }
    function preview(){
      const lines=[...omitted].map(name=>'<div>− '+esc(name)+'</div>').join('');
      container.innerHTML='<div class="tint zipEntries">'+lines+'</div><p>原包保持不变。新包保留 '+(entries.length-omitted.size)+' 个文件。请核对所有排除项。</p><div class="actions"><button class="btn" id="backZip">返回选择</button><button class="btn primary" id="zipSave">生成并复查</button></div>';
      container.querySelector('#backZip').onclick=render;
      container.querySelector('#zipSave').onclick=generate;
    }
    async function generate(){
      container.textContent='正在重新打包…';
      try{
        const expected=entries.map(x=>x.entry.name).filter(name=>!omitted.has(name)).sort();
        for(const name of omitted)z.remove(name);
        const blob=await z.generateAsync({type:'blob',compression:'DEFLATE'},meta=>{
          if(active())container.textContent='正在重新打包 · '+Math.floor(meta.percent)+'%';
        });
        if(!active())return;
        if(blob.size>48*MB)throw Error('生成结果超过 48 MB');
        const copy=new File([blob],f.name.replace(/\.zip$/i,'_副本.zip'),{type:'application/zip'});
        const check=await archive(copy);
        const actual=Object.values(check.files).filter(e=>!e.dir).map(e=>e.name).sort();
        if(JSON.stringify(expected)!==JSON.stringify(actual))throw Error('目录复核不一致，已取消导出');
        let warnings=0;
        await inspectZip(copy,(level,title)=>{if(level===1&&title!=='目录复核汇总')warnings++},{cancelled:()=>!active()});
        if(!active())return;
        container.innerHTML='<p>目录复核一致 · '+actual.length+' 个文件，仍有 '+warnings+' 项需复核。</p><button class="btn primary">保存 ZIP 副本</button>';
        container.querySelector('button').onclick=()=>{save(copy,copy.name);dlg.close()};
      }catch(e){if(active())container.textContent=e.message}
    }
    render();
  }catch(e){if(active())container.textContent=e.message}
}
