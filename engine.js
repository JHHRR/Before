// All parsers run on local File objects. A missing check is never a pass.
'use strict';
const MB = 1024 * 1024;
const ext = name => name.split('.').pop().toLowerCase();
const kind = f => ext(f.name);
const office = ['docx','pptx','xlsx'];
const pictures = ['png','jpg','jpeg','webp'];
const elements = (node, tag) => [...node.getElementsByTagNameNS('*',tag)];
const value = (node, tag) => elements(node,tag).map(t=>t.textContent).join('');
function parseXML(raw) {
  if (/<!DOCTYPE|<!ENTITY/i.test(raw)) throw Error('不支持带 DTD 的文档');
  const doc = new DOMParser().parseFromString(raw,'application/xml');
  if(elements(doc,'parsererror').length) throw Error('XML 结构损坏');
  return doc;
}
async function archive(f){
  const z = await JSZip.loadAsync(await f.arrayBuffer());
  let total=0;
  const entries=Object.values(z.files);
  if(entries.length>4000) throw Error('压缩包超过 4000 项');
  for(const e of entries){
    total+=e._data?.uncompressedSize || 0;
    if(total>128*MB) throw Error('解压容量超出 128 MB');
    if(e.unsafeOriginalName && e.unsafeOriginalName!==e.name || /(^|[\\/])\.\.([\\/]|$)|^(?:[\\/]|[a-z]:)/i.test(e.name))
      throw Error('目录路径异常，已停止读取');
  }
  return z;
}
async function xml(z,path,required=false){
  const file=z.file(path);
  if(!file){if(required) throw Error('缺少 '+path);return null}
  if(file._data.uncompressedSize>12*MB) throw Error('XML 过大');
  return parseXML(await file.async('string'));
}
const issueWords = /待补充|待填写|此处插入|请在此输入|占位符|未完待续|\b(?:TODO|FIXME|TBD|XXX+)\b/i;
// Let the browser paint progress and dispatch cancellation between parsing units.
// A single native decode or XML parse cannot be preempted.
async function checkpoint(opts,label){
  if(opts.cancelled?.())throw new DOMException('检查已取消','AbortError');
  const now=performance.now();
  if(now-(opts.lastYield??-Infinity)<32)return;
  opts.lastYield=now;
  opts.progress?.(label);
  await new Promise(resolve=>setTimeout(resolve,0));
  if(opts.cancelled?.())throw new DOMException('检查已取消','AbortError');
}
const normalizeText=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\u00ad\u200b]/gu,'');

// Record the first ten matching lines, not every line in a spreadsheet or TXT.
// Only paired sources need to retain paragraphs after the per-file checks.
function textInspector(f,add,opts){
  const paired=opts.texts&&opts.comparisonFiles?.has(f);
  const paragraphs=[];
  let hits=0,readable=false;
  return {
    line(at,text){
      if(!text.trim())return;
      readable=true;
      const i=text.search(issueWords);
      if(i>=0&&++hits<=10)
        add(1,'疑似占位文字',at+' · '+text.slice(Math.max(i-22,0),i+45));
      if(paired&&paragraphs.length<=3000&&normalizeText(text).length>=10)
        paragraphs.push([at,text]);
    },
    finish(){
      if(hits>10)add(1,'还有 '+(hits-10)+' 处疑似占位文字','修改后请重新检查');
      if(!readable)add(3,'无可读取文字','未进行 OCR');
      else if(!hits)add(2,'占位词检查','可读取文本中未匹配内置占位词');
      if(paired)opts.texts.set(f,paragraphs);
    }
  };
}
async function inspectPlain(f,add,opts){
  if(f.size>2*MB)throw Error('纯文本超过 2 MB');
  const bytes=new Uint8Array(await f.arrayBuffer());
  if(opts.cancelled?.())return;
  const encoding=bytes[0]===255&&bytes[1]===254?'utf-16le':
    bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8';
  let source;
  try{source=new TextDecoder(encoding,{fatal:true}).decode(bytes)}
  catch{throw Error('文本编码无法识别，请另存为 UTF-8 后重试。')}
  if(source.includes('\0'))throw Error('包含二进制内容或缺少编码标记，请另存为 UTF-8 后重试。');
  const check=textInspector(f,add,opts);
  let start=0,line=1,nextYield=0;
  for(let i=0;i<=source.length;i++){
    if(i>=nextYield){nextYield=i+65536;await checkpoint(opts,'检查文本 · 第 '+line+' 行')}
    const code=source.charCodeAt(i);
    if(code!==10&&code!==13&&i!==source.length)continue;
    if(i>start)check.line('第 '+line+' 行',source.slice(start,i));
    if(code===13&&source.charCodeAt(i+1)===10)i++;
    start=i+1;line++;
  }
  check.finish();
}
async function inspectOffice(f,add,opts){
  const z=await archive(f), type=kind(f);
  const core=await xml(z,'docProps/core.xml');
  const fields=['creator','lastModifiedBy'].map(k=>core&&value(core,k).trim()).filter(Boolean);
  if(fields.length)add(1,'含作者或最后编辑者', [...new Set(fields)].join('、')+' · 匿名交付时请移除');
  else add(2,'核心属性','未读到作者或最后编辑者');
  const paths=Object.keys(z.files);
  const check=textInspector(f,add,opts);
  if(type==='docx'){
    const doc=await xml(z,'word/document.xml',true);
    const comments=await xml(z,'word/comments.xml');
    const notes=new Map((comments?elements(comments,'comment'):[]).map(c=>[c.getAttribute('w:id'),value(c,'t')]));
    const paras=elements(doc,'p');
    let edits=0,refs=0;
    for(const [i,p] of paras.entries()){
      if(i%128===0)await checkpoint(opts,'检查正文 · '+(i+1)+' / '+paras.length+' 段');
      const at='正文段落 '+(i+1);
      check.line(at,value(p,'t'));
      for(const ref of elements(p,'commentReference')){
        if(refs++<10)add(1,'保留批注',at+' · '+(notes.get(ref.getAttribute('w:id'))||'请在审阅面板确认').slice(0,120));
      }
      if(['ins','del','moveFrom','moveTo'].some(k=>elements(p,k).length)){
        if(edits++<8)add(1,'存在修订标记',at+' · 请在 Word 中接受或拒绝修订');
      }
    }
    if(notes.size>refs)add(1,'批注文件中另有内容','批注总数 '+notes.size+'，请核对审阅面板');
    if(!refs&&!edits&&!notes.size)add(2,'正文审阅标记','未发现常见批注引用和增删修订');
  }else if(type==='pptx'){
    const pres=await xml(z,'ppt/presentation.xml',true);
    // Section extensions also contain slide IDs. Only the presentation's
    // direct slide list defines normal show order.
    const root=pres.documentElement;
    const list=[...root.children].find(el=>el.localName==='sldIdLst')||root;
    const ids=[...list.children].filter(el=>el.localName==='sldId');
    const rel=await xml(z,'ppt/_rels/presentation.xml.rels',true);
    const order=new Map(elements(rel,'Relationship').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
    if(!ids.length)throw Error('无幻灯片');
    const fonts=new Set();
    function collectFonts(doc){
      for(const t of ['latin','ea'])for(const el of elements(doc,t)){
        const font=el.getAttribute('typeface');if(font&&!font.startsWith('+'))fonts.add(font);
      }
    }
    const deck=[],slideWarnings=[];
    // Keep the aggregate counts and all-hidden warning ahead of the per-slide
    // detail limit. Do not retain speaker text beyond the displayed snippets.
    let hidden=0,notes=0;
    for(const [i,id] of ids.entries()){
      await checkpoint(opts,'检查幻灯片 · '+(i+1)+' / '+ids.length+' 页');
      const relationship=[...id.attributes].find(a=>a.localName==='id'&&a.namespaceURI);
      const target=order.get(relationship?.value);
      if(!target)throw Error('缺少页面关系');
      const path=target.startsWith('/')?target.slice(1):'ppt/'+target;
      const slide=await xml(z,path,true), at='第 '+(i+1)+' 页';
      const skipped=['0','false','off'].includes(slide.documentElement.getAttribute('show'));
      if(skipped){hidden++;slideWarnings.push(['隐藏幻灯片',at])}
      collectFonts(slide);
      let cue='',speaker='';
      for(const p of elements(slide,'p')){
        const text=value(p,'t');
        check.line(at,text);
        if(!cue&&text.trim())cue=text.trim().slice(0,140);
      }
      const title=elements(slide,'sp').find(shape=>['title','ctrTitle'].includes(elements(shape,'ph')[0]?.getAttribute('type')));
      if(title)cue=value(title,'t').trim().slice(0,140)||cue;
      const links=await xml(z,path.replace(/([^/]+)$/,'_rels/$1.rels'));
      for(const r of links?elements(links,'Relationship'):[]){
        if(!/\/notesSlide$/.test(r.getAttribute('Type')))continue;
        const note=await xml(z,new URL(r.getAttribute('Target'),'https://local.invalid/'+path).pathname.slice(1),true);
        const text=elements(note,'sp').filter(s=>!['sldNum','hdr','ftr','dt'].includes(elements(s,'ph')[0]?.getAttribute('type'))).map(s=>{
          const paragraphs=elements(s,'p');
          return paragraphs.length?paragraphs.map(p=>value(p,'t')).join('\n'):value(s,'t');
        }).join('\n').trim();
        if(text){
          if(!speaker)notes++;
          speaker=text.length>1200?text.slice(0,1200)+'…':text;
          slideWarnings.push(['含演讲备注',at+' · '+text.slice(0,95)]);
        }
      }
      if(!skipped&&opts.decks)deck.push({number:i+1,cue,speaker});
    }
    const visible=ids.length-hidden;
    if(!visible)add(0,'没有可放映页面','所有幻灯片均已隐藏，无法按可见页分配时间。');
    if(opts.decks&&visible){
      opts.decks.set(f,deck);
      const seconds=opts.minutes?Math.round(Number(opts.minutes)*60):0;
      if(seconds){
        const pace=seconds<visible?'不足 1':'约 '+Math.round(seconds/visible);
        add(2,'彩排参考','按 '+visible+' 页可见幻灯片平均每页'+pace+' 秒，跳过 '+hidden+' 页隐藏幻灯片。');
      }
    }
    add(2,'已读取 '+ids.length+' 页','可见页 '+visible+' · 隐藏页 '+hidden+' · 非空备注 '+notes+' 页');
    for(const [title,detail] of slideWarnings)add(1,title,detail);
    for(const p of paths.filter(p=>/^ppt\/theme\/theme\d+\.xml$/.test(p))){
      await checkpoint(opts,'核对演示主题');
      collectFonts(await xml(z,p));
    }
    if(fonts.size)add(1,'字体清单',[...fonts].slice(0,18).join('、')+' · 请在目标设备试播');
    if(paths.some(p=>/^ppt\/(comments|threadedComments)\//.test(p)))add(1,'存在批注文件','请核对演示文稿批注');
  }else{
    await inspectWorkbook(z,add,check,opts);
  }
  for(const p of paths.filter(p=>p.endsWith('.rels'))){
    await checkpoint(opts,'核对外部引用');
    const rel=await xml(z,p);
    for(const r of elements(rel,'Relationship')){
      if(r.getAttribute('TargetMode')!=='External')continue;
      const link=r.getAttribute('Target')||'';
      if(!/hyperlink$/i.test(r.getAttribute('Type'))||/^file:|^[a-z]:/i.test(link))
        add(1,'依赖外部文件',p+' · '+link.slice(0,140));
    }
  }
  check.finish();
}
async function inspectPDF(f,add,opts){
  const doc=await PDFLib.PDFDocument.load(await f.arrayBuffer(),{updateMetadata:false,throwOnInvalidObject:true});
  const pages=doc.getPages(), author=doc.getAuthor();
  if(!pages.length)throw Error('没有可读取页面');
  if(author)add(1,'PDF 作者属性',author);
  const dimensions=[];
  for(const [i,p] of pages.entries()){
    if(i%64===0)await checkpoint(opts,'读取页面尺寸 · '+(i+1)+' / '+pages.length);
    dimensions.push(physicalPage(p));
  }
  add(2,'共 '+pages.length+' 页','首页 '+paperLabel(...dimensions[0]));
  if(opts.print)estimatePrint(pages.length,add,opts);
  describeLayouts(dimensions,add);
  for(const [i,p] of pages.entries()){
    if(i%64===0)await checkpoint(opts,'核对注释 · '+(i+1)+' / '+pages.length);
    const a=p.node.Annots();
    if(a)for(let j=0;j<a.size();j++){
      const subtype=a.lookup(j)?.get?.(PDFLib.PDFName.of('Subtype'))?.toString();
      if(subtype!='/Link')add(1,'含注释或交互对象','第 '+(i+1)+' 页 · '+(subtype||'类型未知'),i+1);
    }
    if(!p.node.Contents())add(1,'页面无内容流','第 '+(i+1)+' 页 · 请检查是否需要保留空页',i+1);
  }
  await checkpoint(opts,'提取 PDF 文字');
  await pdfText(f,add,opts);
  add(3,'图像未检查','不判断颜色、隐私画面或实际裁切');
}
function zipPriority(name){
  if(/(^|\/)(\.env(?!\.(example|sample|template)$)(\.|$)|id_rsa$|id_ed25519$)|\.(pem|key|p12|pfx)$/i.test(name))return 2;
  if(/(^|\/)(\.git|node_modules|__pycache__|\.DS_Store|__MACOSX)(\/|$)|\.log$/i.test(name))return 1;
  return 0;
}
function zipEntries(z){
  return Object.values(z.files).filter(e=>!e.dir).map(e=>({entry:e,priority:zipPriority(e.name)}))
    .sort((a,b)=>b.priority-a.priority||a.entry.name.localeCompare(b.entry.name));
}
async function inspectZip(f,add,opts){
  const z=await archive(f);
  const entries=zipEntries(z);
  const config=entries.filter(item=>item.priority===2).length;
  const expendable=entries.filter(item=>item.priority===1).length;
  add(2,'已读取目录',entries.length+' 个文件，未运行其中代码');
  if(config||expendable)add(1,'目录复核汇总','疑似私密配置 '+config+' 项 · 可能无需交付 '+expendable+' 项');
  for(const [i,{entry:e,priority}] of entries.entries()){
    if(i%64===0)await checkpoint(opts,'核对目录 · '+(i+1)+' / '+entries.length+' 项');
    if(priority===2)add(1,'疑似私密配置',e.name+' · 请核对后手动排除');
    else if(priority===1)add(1,'可能无需交付',e.name);
    if(/(^|\/)readme(\..*)?$/i.test(e.name)&&e._data.uncompressedSize<MB){
      const text=await e.async('string');
      if(/(?:\/Users\/|\/home\/|[A-Z]:\\Users\\)/i.test(text))add(1,'说明中含本地路径',e.name);
    }
  }
  add(3,'仅检查常见文件名和小型 README','未扫描代码内凭据、嵌套压缩包和版本历史');
}
async function stripOffice(f){
  const z=await archive(f),path='docProps/core.xml',core=await xml(z,path,true);
  for(const k of ['creator','lastModifiedBy'])elements(core,k).forEach(e=>e.remove());
  z.file(path,new XMLSerializer().serializeToString(core));
  return new File([await z.generateAsync({type:'blob',compression:'DEFLATE'})],f.name.replace(/(\.[^.]+)$/,'_副本$1'),{type:f.type});
}
async function inspect(f,opts={}){
  const rows=[];
  let hidden=0;
  const add=(level,title,detail,pageNumber)=>{
    if(rows.length>=150&&(level!==3||rows.length>=160)&&title!=='无法完整检查'){hidden++;return}
    const short=String(detail);
    rows.push({level,title,pageNumber,detail:short.length>1024?short.slice(0,1024)+'…':short,file:f.name});
  };
  try{
    if(f.size>48*MB||!f.size)throw Error('文件为空或超过 48 MB');
    const type=kind(f);
    if(office.includes(type))await inspectOffice(f,add,opts);
    else if(type==='pdf')await inspectPDF(f,add,opts);
    else if(type==='zip')await inspectZip(f,add,opts);
    else if(['txt','md','csv'].includes(type)){
      await inspectPlain(f,add,opts);
    }else if(pictures.includes(type)){
      const {bitmap}=await loadPicture(f,add);
      add(2,'图片尺寸',bitmap.width+' × '+bitmap.height+' px');bitmap.close();
      add(3,'画面隐私需手动核对','请查看地址、二维码、人脸和背景倒影');
    }else throw Error('暂不支持这种文件格式');
  }catch(e){
    if(opts.cancelled?.())return [];
    const message=String(e?.message||'文件读取失败');
    add(3,'无法完整检查',/encrypt|password/i.test(message)?'文件已加密，请解锁后重试':message.slice(0,150));
  }
  if(hidden)rows.push({level:3,title:'部分明细已省略',detail:'超过 150 项，另有 '+hidden+' 项未列出。请查看原件或整理副本后复查。',file:f.name});
  return rows;
}
// Resolve relationships against the selected files before parsing. A failed
// PDF must never cause its source to be silently compared to a different file.
const hasSourceText = f => ['docx','pptx','txt','md'].includes(kind(f));
const stem = f => f.name.replace(/\.[^.]+$/, '').normalize().toLowerCase();
function versionPairs(files, choices=new Map()){
  const pdfs=files.filter(f=>kind(f)==='pdf');
  if(!pdfs.length)return [];
  const sources=files.filter(hasSourceText);
  return sources.map(src=>{
    const manual=choices.get(src);
    if(manual===null)return {src,skipped:true};
    if(pdfs.includes(manual))return {src,pdf:manual,manual:true};
    const candidates=pdfs.filter(f=>stem(f)===stem(src));
    const duplicates=sources.filter(f=>kind(f)===kind(src)&&stem(f)===stem(src));
    if(candidates.length===1&&duplicates.length===1)return {src,pdf:candidates[0]};
    return {src,reason:candidates.length?'存在同名候选文件':'没有同名 PDF'};
  });
}

// Evidence for a user-specified requirement always includes the observed value.
function ruleList(value=''){
  return [...new Set(value.split(/[,，、;；\n]/).map(x=>x.trim()).filter(Boolean))];
}
function formatList(value=''){
  return ruleList(value).map(x=>x.toLowerCase().replace(/^\./,''));
}
function mailChecks(files,o,add){
  const address=o.to.trim();
  if(!/^[^\s@,;，；<>]+@[^\s@,;，；<>]+\.[^\s@,;，；<>]+$/.test(address))
    add(1,'请检查收件人','请输入单个完整邮箱地址');
  else add(2,'收件人格式','地址格式符合基本规则，域名为 '+address.split('@')[1]+'，未验证地址是否存在');

  const quoted=/(?:^|\n)\s*(?:-+\s*Original Message|转发邮件|From:|发件人[：:]|>)/i.exec(o.body);
  const current=quoted?o.body.slice(0,quoted.index):o.body;
  if(quoted)add(1,'疑似历史引用','请确认旧邮件是否适合转发。附件提示仅检查引用前的内容。');
  if(!current.trim())add(1,'未填写邮件正文','请确认是否需要说明所附材料');
  const count=current.match(/(?:附件(?:共|有|为)?|随信附上|附上)\s*([0-9]{1,2}|[一二两三四五六七八九十])\s*(?:份|个|件)(?:附件|材料|文件)?/);
  if(count){
    const promised=Number(count[1])||('一二三四五六七八九十'.indexOf(count[1].replace('两','二'))+1);
    if(promised!==files.length)add(1,'附件数量可能不一致','正文提到「'+count[0]+'」，实际选择 '+files.length+' 个文件。请核对压缩包和合并材料。');
  }
  if(!files.length&&/附件|随信|附上|attach/i.test(current)&&!/无附件|没有附件|无需附件|no attachments?\b/i.test(current))
    add(1,'正文提到附件，列表为空','请确认实际邮件中的附件');
  // Only infer exact names from explicit delimiters. Ordinary prose is ambiguous.
  const mentions=new Set();
  for(const match of current.matchAll(/[《「“"【](.{1,150}?\.[a-z0-9]{1,8})[》」”"】]/gi)){
    const filename=match[1];
    if(/[《「“"【》」”】]/.test(filename)||mentions.has(filename))continue;
    mentions.add(filename);
    const found=files.filter(f=>f.name.normalize().toLowerCase()===filename.normalize().toLowerCase());
    if(found.length>1)add(1,'正文文件名对应多个附件',filename+' · 请核对需要发送的版本',found);
    else if(found.length)add(2,'正文文件名与附件一致',filename,found);
    else add(1,'正文文件名未在附件中找到',filename+' · 请检查是否改名、遗漏或仅作引用');
    if(mentions.size>=30){add(3,'正文引用过多','仅核对前 30 个明确文件名');break}
  }
  add(3,'仅检查输入的草稿','未读取邮箱、核实身份或发送邮件');
}
function crossCheck(files,o){
  const out=[];
  const add=(level,title,detail,related=[])=>{
    const items=Array.isArray(related)?related:[related];
    const file=[...new Set(items.map(f=>f.name))].join('、')||'交付清单';
    out.push({level,title,detail,file,indices:items.map(f=>files.indexOf(f))});
  };
  const allowed=formatList(o.formats);
  const keyword=o.keyword?.trim();
  const requirements=ruleList(o.required);
  if(o.mode===1&&!allowed.length&&!keyword&&!o.limit&&!requirements.length)
    add(3,'未指定提交要求','仅执行文件检查。返回材料填写文件名、格式、大小或必需材料后再检查。');
  const groups=new Map();
  for(const f of files){
    const key=f.name.normalize().toLowerCase();
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(f);
  }
  for(const group of groups.values()){
    if(group.length>1)add(1,'存在重名文件',group.length+' 份材料名称相同，请核对版本，避免覆盖。',group);
  }
  for(const f of files){
    if(kind(f)==='xlsx'){
      const candidates=files.filter(g=>kind(g)==='pdf'&&stem(g)===stem(f));
      if(candidates.length===1&&f.lastModified>candidates[0].lastModified)
        add(1,'源稿晚于 PDF 保存','请核对导出版本',[f,candidates[0]]);
    }
    if(o.limit){
      const ok=f.size<=o.limit*MB;
      add(ok?2:0,ok?'符合大小限制':'超出大小限制',f.size.toLocaleString('zh-CN')+' 字节 · 上限 '+o.limit+' MiB',f);
    }
    if(keyword){
      const ok=f.name.normalize().includes(keyword.normalize());
      add(ok?2:0,(ok?'文件名包含':'文件名缺少')+'「'+keyword+'」',f.name,f);
    }
    if(allowed.length){
      const suffix=f.name.includes('.')?kind(f):'';
      const ok=allowed.includes(suffix);
      add(ok?2:0,ok?'扩展名符合要求':'扩展名不符合要求','实际 '+(suffix||'无扩展名')+' · 允许 '+allowed.join('、')+'。仅核对扩展名。',f);
    }
  }
  for(const req of requirements){
    const matches=files.filter(f=>f.name.normalize().toLowerCase().includes(req.normalize().toLowerCase()));
    if(!matches.length)add(0,'未找到要求的材料','「'+req+'」· 按文件名包含匹配');
    else {
      add(matches.length>1?1:2,matches.length>1?'同一要求匹配多份材料':'已找到要求的材料','「'+req+'」· 按文件名包含匹配',matches);
    }
  }
  if(o.mode===3)mailChecks(files,o,add);
  if(o.mode===8){
    if(/离家|出发|门牌|住址|\b1[3-9]\d{9}\b|\S+@\S+\.\w+/.test(o.body))add(1,'可能透露行程或联系方式','请对照图片确认可见范围');
    add(3,'发布前人工确认','仅匹配少量文字模式，不识别图文组合');
  }
  return out;
}

// Extract actual text, keeping page boundaries; never execute document actions.
async function withPDF(file, action){
  if(!globalThis.pdfjsLib||!globalThis.pdfjsWorker)throw Error('文本解析组件未就绪');
  const task=pdfjsLib.getDocument({
    data:new Uint8Array(await file.arrayBuffer()),useWorkerFetch:false,
    isEvalSupported:false,disableFontFace:true,useWasm:false,
    maxImageSize:16000000,verbosity:0
  });
  try{return await action(await task.promise)}
  finally{await task.destroy()}
}
async function pdfText(f,add,opts){
  try{
    await withPDF(f,async doc=>{
      const lines=[];
      let count=0,empty=0,rawLength=0;
      for(let pageNo=1;pageNo<=Math.min(doc.numPages,120);pageNo++){
        await checkpoint(opts,'提取 PDF 文字 · '+pageNo+' / '+Math.min(doc.numPages,120)+' 页');
        const page=await doc.getPage(pageNo);
        const data=await page.getTextContent();
        let text='';
        for(const item of data.items)if(item.str)text+=item.str+(item.hasEOL?'\n':'');
        page.cleanup();
        if(!text.trim())empty++;
        rawLength+=text.length;
        if(rawLength>2000000){add(3,'文本提取达到上限','含空白字符超过 200 万，未做全文对照');return}
        count+=text.replace(/\s/g,'').length;
        if(count>600000){add(3,'文本提取达到上限','超过 60 万个非空白字符，未做全文对照');return}
        lines.push(['第 '+pageNo+' 页',text]);
      }
      if(doc.numPages>120)add(3,'文档较长','仅提取前 120 页，未做全文对照');
      if(empty)add(3,empty+' 页未提取到文字','可能为扫描图片、空白页或字体编码问题，未做 OCR');
      if(count){
        add(2,'提取到 '+count.toLocaleString('zh-CN')+' 个非空白字符','含页眉和页脚，不等同于课程要求的正文字数');
        const check=textInspector(f,add,{});
        for(const [at,text] of lines)check.line(at,text);
        check.finish();
        if(doc.numPages<=120&&opts.comparisonFiles?.has(f))opts.texts.set(f,lines);
      }
    });
  }catch(e){add(3,'PDF 文字未完整检查',e.message.slice(0,140))}
}
async function compareText(texts, pairs, batch,opts){
  const rows=[];
  const clean=normalizeText;
  for(const {src,pdf:dest,skipped,reason} of pairs){
    if(skipped)continue;
    const file=dest?src.name+' ↔ '+dest.name:src.name;
    const indices=[src,dest].filter(Boolean).map(f=>batch.indexOf(f));
    const add=(level,title,detail)=>rows.push({level,title,detail,file,indices});
    if(!dest){
      add(3,'未选择导出件',reason+'，返回材料可手动指定 PDF 或跳过');
      continue;
    }
    if(src.lastModified>dest.lastModified){
      add(1,'源稿晚于 PDF 保存','相差约 '+Math.ceil((src.lastModified-dest.lastModified)/60000)+' 分钟，修改时间不能证明内容有差异');
    }
    if(!texts.has(src)||!texts.has(dest)){
      add(3,'未能对照源稿与 PDF','至少一份材料无法完整提取文字，请核对文件格式、页数和扫描件');
      continue;
    }
    const pdf=clean(texts.get(dest).map(x=>x[1]).join(''));
    const paras=texts.get(src);
    if(!paras.length||paras.length>3000||pdf.length<10){
      add(3,'无法可靠对照文本','须有 1–3000 个至少 10 字符的源段落和可读 PDF 文字');continue;
    }
    let missing=0;
    for(const [index,[at,text]] of paras.entries()){
      if(index%16===0)await checkpoint(opts,'对照源稿与 PDF · '+(index+1)+' / '+paras.length+' 段');
      if(!pdf.includes(clean(text))){
        missing++;
        if(missing<=5)add(1,'导出件未匹配到源稿段落',at+' · '+text.slice(0,100)+' · 请核对版本、排版或文字编码');
      }
    }
    add(missing?1:2,'源稿段落匹配 '+(paras.length-missing)+' / '+paras.length,
      '忽略空白与大小写，仅比对至少 10 字符的段落。未比较图片、顺序、重复次数或 PDF 增加的内容。');
  }
  return rows;
}

// Use workbook relationships, not the order of ZIP entries, to locate cells.
async function inspectWorkbook(z,add,check,opts){
  const book=await xml(z,'xl/workbook.xml',true);
  const rels=await xml(z,'xl/_rels/workbook.xml.rels',true);
  const links=new Map(elements(rels,'Relationship').map(r=>[r.getAttribute('Id'),r]));
  const strings=await xml(z,'xl/sharedStrings.xml');
  const shared=strings?elements(strings,'si').map(item=>value(item,'t')):[];
  const sheets=elements(book,'sheet');
  let cells=0, formulas=0, missing=0;
  if(!sheets.length)throw Error('工作簿无工作表');
  for(const sheet of sheets){
    await checkpoint(opts,'检查工作表');
    const name=sheet.getAttribute('name');
    if(/hidden/i.test(sheet.getAttribute('state')))add(1,'隐藏工作表',name);
    const rel=links.get(sheet.getAttribute('r:id'));
    if(!rel||!rel.getAttribute('Type')?.endsWith('/worksheet')){
      add(3,'未读取工作表',name+' · 未知表类型或缺少关系');continue;
    }
    if(rel.getAttribute('TargetMode')==='External'||!rel.getAttribute('Target')){
      add(3,'未读取工作表',name+' · 工作表指向外部或缺失');continue;
    }
    const target=new URL(rel.getAttribute('Target'),'https://local.invalid/xl/workbook.xml');
    const doc=await xml(z,target.pathname.slice(1),true);
    const hidden=el=>['1','true'].includes(el.getAttribute('hidden'));
    const rows=elements(doc,'row').filter(hidden).map(el=>el.getAttribute('r'));
    const cols=elements(doc,'col').filter(hidden).map(el=>el.getAttribute('min')+'–'+el.getAttribute('max'));
    if(rows.length)add(1,'工作表有隐藏行',name+' · 行号 '+rows.slice(0,15).join('、')+(rows.length>15?' 等':''));
    if(cols.length)add(1,'工作表有隐藏列',name+' · 列序号 '+cols.slice(0,15).join('、')+(cols.length>15?' 等':''));
    for(const cell of elements(doc,'c')){
      if(cells%256===0)await checkpoint(opts,'检查表格 · '+cells+' 个单元格');
      if(++cells>150000)throw Error('超过 15 万个单元格，检查中止');
      const at=name+'!'+(cell.getAttribute('r')||'?');
      const type=cell.getAttribute('t'),raw=value(cell,'v');
      if(elements(cell,'f').length)formulas++;
      if(type==='e')add(1,'单元格错误值',at+' · '+raw.slice(0,60)+' · 请在表格软件中重新计算');
      if(type==='s'){
        if(!/^\d+$/.test(raw)||shared[Number(raw)]===undefined)missing++;
        else check.line(at,shared[Number(raw)]);
      }
      if(type==='inlineStr')check.line(at,value(cell,'t'));
      if(type==='str')check.line(at,raw);
    }
  }
  if(missing)add(3,'部分文字索引无效',missing+' 个单元格未读取');
  if(Object.keys(z.files).some(p=>/^xl\/(comments|threadedComments)/.test(p)))
    add(1,'工作簿含批注','请检查单元格批注');
  if(formulas)add(3,'公式未重算',formulas+' 个公式单元格，仅查看文件保存的缓存值');
  add(2,'读取工作簿结构',sheets.length+' 张表 · '+cells+' 个单元格');
}
