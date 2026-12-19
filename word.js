'use strict';

// Prefixes are chosen by the producer. A comment reference and its body may
// use different ones even within the same document.
function wordAttr(el,name){
  return el.getAttributeNS(el.namespaceURI,name)??el.getAttribute(name);
}
function wordFlag(el){
  return !['0','false','off'].includes((wordAttr(el,'val')??'').toLowerCase());
}
function wordParts(z,links){
  const types={header:'页眉',footer:'页脚',footnotes:'脚注',endnotes:'尾注',comments:'批注',settings:'文档设置'};
  const parts=new Map([['word/document.xml','正文']]);
  for(const r of links?elements(links,'Relationship'):[]){
    const type=r.getAttribute('Type')?.split('/').pop();
    if(!Object.hasOwn(types,type)||r.getAttribute('TargetMode')==='External')continue;
    const target=r.getAttribute('Target');
    if(!target)throw Error(types[type]+'部件缺少路径');
    const url=new URL(target,'https://local.invalid/word/document.xml');
    if(url.origin!=='https://local.invalid')throw Error(types[type]+'部件路径异常');
    const path=url.pathname.slice(1);
    parts.set(z.file(path)?path:decodeURIComponent(path),types[type]);
  }
  // Unreferenced parts may still contain review material in the delivered ZIP.
  for(const path of Object.keys(z.files)){
    const match=/^word\/(header|footer|footnotes|endnotes|comments|settings)\d*\.xml$/i.exec(path);
    if(match&&!parts.has(path))parts.set(path,types[match[1].toLowerCase()]);
  }
  return parts;
}
async function inspectWord(z,add,check,opts){
  const links=await xml(z,'word/_rels/document.xml.rels');
  const parts=wordParts(z,links);
  const relationTypes=new Map();
  for(const r of links?elements(links,'Relationship'):[]){
    if(r.getAttribute('TargetMode')!=='External')
      relationTypes.set(r.getAttribute('Id'),r.getAttribute('Type')?.split('/').pop());
  }
  const missing=new Set(),stories=new Set(parts.values());
  const comments=new Map(),references=new Map();
  const changes=new Set(['ins','del','moveFrom','moveTo','rPrChange','pPrChange','sectPrChange',
    'tblPrChange','tblGridChange','trPrChange','tcPrChange','cellIns','cellDel','cellMerge']);
  const counts=new Map();
  function finding(title,location){
    const count=(counts.get(title)||0)+1;
    counts.set(title,count);
    if(count<=8)add(1,title,location);
  }
  let incomplete=false;
  for(const [path,kind] of parts){
    const area=kind==='正文'?kind:kind+'（'+path.split('/').pop()+'）';
    await checkpoint(opts,'核对'+area);
    let doc;
    try{doc=await xml(z,path,true)}
    catch(e){
      if(kind==='正文')throw e;
      incomplete=true;add(3,'无法读取'+kind,area+' · '+e.message);continue;
    }
    if(kind==='文档设置'){
      if(elements(doc,'trackRevisions').some(wordFlag))
        add(1,'修订跟踪已开启','继续编辑可能产生新的修订记录，交付前请核对 Word 审阅设置。');
      continue;
    }
    if(kind==='批注'){
      for(const c of elements(doc,'comment')){
        const id=wordAttr(c,'id');
        if(!id||comments.has(id)){
          incomplete=true;add(3,'批注编号缺失或重复',area+' · 请核对审阅面板');continue;
        }
        comments.set(id,value(c,'t').trim().slice(0,120));
      }
      continue;
    }
    // Traverse once, keeping each nested text-box paragraph separate. A run
    // marked hidden is reported without quoting it or expecting it in the PDF.
    const walker=doc.createTreeWalker(doc,NodeFilter.SHOW_ELEMENT);
    let paragraph=0,nodes=0;
    const context=new WeakMap();
    const paragraphs=[];
    for(let node=walker.nextNode();node;node=walker.nextNode()){
      if(++nodes%1024===0)await checkpoint(opts,'检查'+area+' · '+paragraph+' 段');
      const parent=context.get(node.parentElement)||{};
      const name=node.localName;
      let state=parent;
      if(name==='p'){
        const entry={at:area+'段落 '+(++paragraph),text:[]};
        paragraphs.push(entry);
        state={...parent,entry};
      }
      const at=state.entry?.at||area;
      if(name==='headerReference'||name==='footerReference'){
        const type=name==='headerReference'?'header':'footer';
        const id=[...node.attributes].find(a=>a.localName==='id')?.value;
        if(!id||relationTypes.get(id)!==type)missing.add(type==='header'?'页眉':'页脚');
      }else if(name==='footnoteReference'||name==='endnoteReference'){
        const story=name==='footnoteReference'?'脚注':'尾注';
        if(!stories.has(story))missing.add(story);
      }else if(changes.has(name)){
        finding('存在修订标记',at+' · 请在 Word 中接受或拒绝修订');
        if(name==='del'||name==='moveFrom')state={...state,skip:true};
      }else if(name==='r'){
        const props=[...node.children].find(el=>el.localName==='rPr');
        if(props&&[...props.children].some(el=>el.localName==='vanish'&&wordFlag(el))){
          finding('含隐藏文字标记',at+' · 请在 Word 中显示隐藏文字并核对');
          state={...state,skip:true};
        }
      }else if(name==='showingPlcHdr'&&wordFlag(node)){
        finding('内容控件仍显示占位符',at+' · 请确认表单字段已填写');
      }else if(['commentReference','commentRangeStart','commentRangeEnd'].includes(name)){
        const id=wordAttr(node,'id');
        if(!references.has(id))references.set(id,at);
      }else if(name==='t'&&state.entry&&!state.skip){
        state.entry.text.push(node.textContent);
      }
      context.set(node,state);
    }
    for(const [i,entry] of paragraphs.entries()){
      if(i%128===0)await checkpoint(opts,'检查'+area+' · '+(i+1)+' / '+paragraphs.length+' 段');
      const text=entry.text.join('');
      check.line(entry.at,text,kind==='正文');
      if(/错误[!！]\s*(?:未找到引用源|未定义书签|找不到引用源)|Error!\s*(?:Reference source not found|Bookmark not defined)/i.test(text))
        finding('疑似失效的交叉引用',entry.at+' · 请在 Word 中更新域并核对引用');
    }
  }
  if(missing.size){
    add(3,'部分文档引用未解析',[...missing].join('、')+' · 请在 Word 中核对引用和内容');
    incomplete=true;
  }
  let unresolved=0;
  for(const [id,at] of references){
    if(!comments.has(id))unresolved++;
    finding('保留批注',at+' · '+(comments.get(id)||'请在审阅面板确认'));
    comments.delete(id);
  }
  if(unresolved){
    add(3,'批注内容未解析',unresolved+' 条引用未匹配到批注正文');
    incomplete=true;
  }
  if(comments.size)add(1,'批注文件中另有内容',comments.size+' 条批注未匹配到引用，请核对审阅面板');
  for(const [title,count] of counts){
    if(count>8)add(1,title+' · 另有 '+(count-8)+' 处','仅展示前 8 处，请在 Word 中逐项核对');
  }
  if(!incomplete&&!references.size&&!comments.size&&!counts.has('存在修订标记'))
    add(2,'文档审阅标记','已读取的部件中未发现常见批注和修订标记');
  if(incomplete)check.incomplete=true;
}
