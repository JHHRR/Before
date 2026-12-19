'use strict';

// A shared command list keeps AppKit menu actions, keyboard shortcuts and the
// searchable palette on the same navigation paths as the visible controls.
const narrowLayout=matchMedia('(max-width:850px)');
const isMac=/Mac|iPhone|iPad/.test(navigator.platform);
const modifier=isMac?'⌘':'Ctrl+';
let keyboardInput=false;
function updateSidebar(){
  const compact=narrowLayout.matches;
  const open=compact&&document.body.classList.contains('open');
  const expanded=compact?open:!document.body.classList.contains('hide');
  $('#sidebarToggle').setAttribute('aria-expanded',String(expanded));
  $('main').inert=open;
  $('#sidebarShade').hidden=!open;
  $('aside').inert=!expanded;
}
function toggle(){
  document.body.classList.toggle(narrowLayout.matches?'open':'hide');
  updateSidebar();
  if(narrowLayout.matches&&document.body.classList.contains('open')){
    ($('aside .on')||$('aside button')).focus();
  }else $('#sidebarToggle').focus({preventScroll:true});
}
narrowLayout.addEventListener('change',()=>{
  document.body.classList.remove('open');
  if(!document.querySelector('#sidebarToggle'))return;
  updateSidebar();
  if(narrowLayout.matches&&document.activeElement.closest('aside'))$('#sidebarToggle').focus();
});
function availableCommands(){
  const commands=[];
  const add=(id,label,icon,keys,action,aliases='')=>commands.push({id,label,icon,keys,action,aliases});
  if($('#scanBar')){
    add('cancel','取消本轮检查','X','Esc',()=>go('prep'));
    return commands;
  }
  if((page==='prep'&&n!==7)||(page==='report'&&(files.length||opts.body?.trim()))){
    add('run',page==='prep'?'开始检查':'重新检查','ListChecks',modifier+'Enter',()=>run());
  }
  if(suspended)add('resume','返回原任务','ChevronLeft','',returnToBatch);
  if(page==='snapshot'&&hasWork())add('resume','返回当前任务','ChevronLeft','',()=>go('prep'));
  if(page==='report'||page==='snapshot'){
    add('find','搜索检查结果','Search',modifier+'F',()=>{const field=$('.report-tools input');field.focus();field.select()});
    add('export','导出报告','Download',modifier+'E',exportOptions);
  }
  add('open',page==='prep'&&n!==7?'添加文件':'选择文件','FolderOpen',modifier+'O',()=>pick());
  add('quick','快速检查','Zap',isMac?'⌥⌘O':'Ctrl+Alt+O',()=>pick(true));
  add('home','工作台','PanelsTopLeft','',()=>go('home'));
  add('history','检查记录','History','',()=>go('history'));
  add('rules','规则库','SlidersHorizontal','',()=>go('rules'));
  add('settings','设置','Settings',modifier+',',()=>go('settings'));
  add('sidebar','切换侧栏','PanelLeft','',toggle);
  data.forEach(([label,icon,,alias],i)=>add('scene'+i,label,icon,'',()=>start(i),alias));
  return commands;
}
function openPalette(){
  if(dlg.open||$('#scanBar'))return;
  const commands=availableCommands();
  modal('查找操作',`
    <input id="actionSearch" type="search" autocomplete="off" placeholder="输入操作或场景，例如提交材料"
      aria-label="查找操作或场景" role="combobox" aria-autocomplete="list"
      aria-expanded="true" aria-controls="actionList">
    <div id="actionList" role="listbox" aria-label="可用操作"></div>
    <small class="actionHint">↑ ↓ 选择　Enter 执行　Esc 关闭</small>`);
  const input=$('#actionSearch'),list=$('#actionList');
  let matches=commands,current=0;
  function select(index){
    if(!matches.length){input.removeAttribute('aria-activedescendant');return}
    current=(index+matches.length)%matches.length;
    for(const [i,item] of [...list.children].entries())
      item.setAttribute('aria-selected',String(i===current));
    const selected=list.children[current];
    input.setAttribute('aria-activedescendant',selected.id);
    selected.scrollIntoView({block:'nearest'});
  }
  function activate(index){
    if(!matches[index])return;
    const action=matches[index].action;
    dlg.close();
    action();
  }
  function render(){
    const q=input.value.trim().toLowerCase();
    matches=commands.filter(c=>(c.label+' '+c.aliases+' '+c.id).toLowerCase().includes(q));
    list.innerHTML=matches.map((c,i)=>`<div role="option" data-index="${i}" id="action-${i}">
      ${I(c.icon)}<span class="grow">${c.label}</span><kbd>${c.keys}</kbd></div>`).join('')||
      '<p class="pad">没有匹配的操作。</p>';
    select(0);
  }
  list.onclick=e=>{
    const item=e.target.closest('[role=option]');
    if(item)activate(Number(item.dataset.index));
  };
  input.oninput=render;
  input.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==="Escape"){e.preventDefault();e.stopPropagation();dlg.close();return}
    if(e.key==='Enter'){e.preventDefault();activate(current)}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();select(current+(e.key==='ArrowDown'?1:-1));
    }
  };
  render();input.focus();
}
function beforeCommand(id){
  if(dlg.open)return false;
  if(id!=='sidebar'&&document.body.classList.contains('open'))toggle();
  if(id==='palette'&&!$('#scanBar')){openPalette();return true}
  const command=availableCommands().find(c=>c.id===id);
  if(!command)return false;
  command.action();return true;
}
document.addEventListener('pointerdown',()=>{keyboardInput=false},true);
document.addEventListener('keydown',e=>{
  keyboardInput=true;
  if(e.defaultPrevented||e.isComposing||dlg.open)return;
  if(e.key==='Escape'){
    if(document.body.classList.contains('open'))toggle();
    else if($('#scanBar'))beforeCommand('cancel');
    return;
  }
  if(document.body.classList.contains('open')){
    if(e.key==='Tab'){
      const items=document.querySelectorAll('aside button');
      const first=items[0],last=items[items.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
    }
    return;
  }
  if(!(e.metaKey||e.ctrlKey)||e.shiftKey||e.repeat||e.getModifierState('AltGraph'))return;
  const action=e.altKey?(e.code==='KeyO'?'quick':null):
    ({KeyO:'open',KeyK:'palette',KeyF:'find',KeyE:'export',Enter:'run',NumpadEnter:'run',Comma:'settings'})[e.code];
  if(action&&beforeCommand(action))e.preventDefault();
});

// The Mac menu only receives fixed command IDs. Never send document text,
// names, form fields or file bytes through this channel.
function connectNativeMenu(){
  const menuBridge=window.webkit?.messageHandlers?.beforeMenu;
  if(!menuBridge)return;
  let last='';
  function update(){
    const enabled=dlg.open?[]:availableCommands().map(c=>c.id);
    if(!dlg.open&&!$('#scanBar'))enabled.push('palette');
    const key=enabled.join(',');
    if(key===last)return;
    last=key;
    menuBridge.postMessage(enabled);
  }
  const observer=new MutationObserver(update);
  observer.observe(app,{childList:true});
  observer.observe(dlg,{attributes:true,attributeFilter:['open']});
  // Work begins by replacing only the article, not the whole application.
  document.addEventListener('before:scan',update);
  update();
}
window.addEventListener('DOMContentLoaded',connectNativeMenu,{once:true});
