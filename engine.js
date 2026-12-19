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
function inspectLines(lines,add){
  const hits=lines.filter(([,s])=>issueWords.test(s));
  if(hits.length){
    for(const [at,s] of hits.slice(0,10)){
      const i=s.search(issueWords);
      add(1,'疑似占位文字',at+' · '+s.slice(Math.max(i-22,0),i+45));
    }
    if(hits.length>10)add(1,'还有 '+(hits.length-10)+' 处疑似占位文字','修改后请重新检查');
  }else if(lines.some(([,s])=>s.trim()))add(2,'占位词检查','可读取文本中未匹配内置占位词');
  else add(3,'无可读取文字','未进行 OCR');
}
async function inspectOffice(f,add){
  const z=await archive(f), type=kind(f);
  const core=await xml(z,'docProps/core.xml');
  const fields=['creator','lastModifiedBy'].map(k=>core&&value(core,k).trim()).filter(Boolean);
  if(fields.length)add(1,'含作者或最后编辑者', [...new Set(fields)].join('、')+' · 匿名交付时请移除');
  else add(2,'核心属性','未读到作者或最后编辑者');
  const paths=Object.keys(z.files);
  const lines=[];
  if(type==='docx'){
    const doc=await xml(z,'word/document.xml',true);
    const comments=await xml(z,'word/comments.xml');
    const notes=new Map((comments?elements(comments,'comment'):[]).map(c=>[c.getAttribute('w:id'),value(c,'t')]));
    const paras=elements(doc,'p');
    let edits=0,refs=0;
    paras.forEach((p,i)=>{
      const at='正文段落 '+(i+1);
      lines.push([at,value(p,'t')]);
      for(const ref of elements(p,'commentReference')){
        if(refs++<10)add(1,'保留批注',at+' · '+(notes.get(ref.getAttribute('w:id'))||'请在审阅面板确认').slice(0,120));
      }
      if(['ins','del','moveFrom','moveTo'].some(k=>elements(p,k).length)){
        if(edits++<8)add(1,'存在修订标记',at+' · 请在 Word 中接受或拒绝修订');
      }
    });
    if(notes.size>refs)add(1,'批注文件中另有内容','批注总数 '+notes.size+'，请核对审阅面板');
    if(!refs&&!edits&&!notes.size)add(2,'正文审阅标记','未发现常见批注引用和增删修订');
  }else if(type==='pptx'){
    const pres=await xml(z,'ppt/presentation.xml',true);
    const ids=elements(pres,'sldId');
    const rel=await xml(z,'ppt/_rels/presentation.xml.rels',true);
    const order=new Map(elements(rel,'Relationship').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
    if(!ids.length)throw Error('无幻灯片');
    let hidden=0,notes=0;
    for(const [i,id] of ids.entries()){
      const target=order.get(id.getAttribute('r:id'));
      if(!target)throw Error('缺少页面关系');
      const path=target.startsWith('/')?target.slice(1):'ppt/'+target;
      const slide=await xml(z,path,true), at='第 '+(i+1)+' 页';
      if(['0','false'].includes(slide.documentElement.getAttribute('show'))){hidden++;add(1,'隐藏幻灯片',at)}
      elements(slide,'p').forEach(p=>lines.push([at,value(p,'t')]));
      const links=await xml(z,path.replace(/([^/]+)$/,'_rels/$1.rels'));
      for(const r of links?elements(links,'Relationship'):[]){
        if(!/\/notesSlide$/.test(r.getAttribute('Type')))continue;
        const note=await xml(z,new URL(r.getAttribute('Target'),'https://local.invalid/'+path).pathname.slice(1),true);
        const text=elements(note,'sp').filter(s=>!['sldNum','hdr','ftr','dt'].includes(elements(s,'ph')[0]?.getAttribute('type'))).map(s=>value(s,'t')).join('').trim();
        if(text){notes++;add(1,'含演讲备注',at+' · '+text.slice(0,95))}
      }
    }
    add(2,'已读取 '+ids.length+' 页','隐藏页 '+hidden+' · 非空备注 '+notes+' 页');
    const fonts=new Set();
    for(const p of paths.filter(p=>/^ppt\/(slides\/slide|theme\/theme)\d+\.xml$/.test(p))){
      const doc=await xml(z,p);
      for(const t of ['latin','ea'])for(const el of elements(doc,t)){
        const font=el.getAttribute('typeface');if(font&&!font.startsWith('+'))fonts.add(font);
      }
    }
    if(fonts.size)add(1,'字体清单',[...fonts].slice(0,18).join('、')+' · 请在目标设备试播');
    if(paths.some(p=>/^ppt\/(comments|threadedComments)\//.test(p)))add(1,'存在批注文件','请核对演示文稿批注');
  }else{
    const book=await xml(z,'xl/workbook.xml',true);
    for(const s of elements(book,'sheet'))if(/hidden/i.test(s.getAttribute('state')))add(1,'隐藏工作表',s.getAttribute('name'));
    const strings=await xml(z,'xl/sharedStrings.xml');
    if(strings)elements(strings,'si').forEach((s,i)=>lines.push(['共享字符串 '+(i+1),value(s,'t')]));
    if(paths.some(p=>/^xl\/(comments|threadedComments)/.test(p)))add(1,'工作簿含批注','请检查单元格批注');
    add(3,'仅检查共享字符串和工作表属性','未分析公式或内联文本');
  }
  for(const p of paths.filter(p=>p.endsWith('.rels'))){
    const rel=await xml(z,p);
    for(const r of elements(rel,'Relationship')){
      if(r.getAttribute('TargetMode')!=='External')continue;
      const link=r.getAttribute('Target')||'';
      if(!/hyperlink$/i.test(r.getAttribute('Type'))||/^file:|^[a-z]:/i.test(link))
        add(1,'依赖外部文件',p+' · '+link.slice(0,140));
    }
  }
  inspectLines(lines,add);
}
async function inspectPDF(f,add,opts){
  const doc=await PDFLib.PDFDocument.load(await f.arrayBuffer(),{updateMetadata:false,throwOnInvalidObject:true});
  const pages=doc.getPages(), author=doc.getAuthor();
  if(!pages.length)throw Error('没有可读取页面');
  if(author)add(1,'PDF 作者属性',author);
  const dimensions=pages.map(p=>{
    let {width:w,height:h}=p.getCropBox();
    if(p.getRotation().angle%180)[w,h]=[h,w];
    return [w,h].map(x=>Math.round(x*25.4/72));
  });
  add(2,'共 '+pages.length+' 页','首页 '+dimensions[0].join(' × ')+' mm');
  const other=[];
  for(const [i,p] of pages.entries()){
    const [w,h]=dimensions[i];
    if(dimensions[0].join()!=[w,h].join())other.push(i+1);
    const a=p.node.Annots();
    if(a)for(let j=0;j<a.size();j++){
      const subtype=a.lookup(j)?.get?.(PDFLib.PDFName.of('Subtype'))?.toString();
      if(subtype!='/Link')add(1,'含注释或交互对象','第 '+(i+1)+' 页 · '+(subtype||'类型未知'));
    }
    if(!p.node.Contents())add(1,'页面无内容流','第 '+(i+1)+' 页 · 请检查是否需要保留空页');
  }
  if(other.length)add(1,'页面尺寸或方向变化','页码 '+other.join('、'));
  if(opts.print){
    const {duplex,copies,price}=opts;
    add(2,'预计 '+Math.ceil(pages.length/(duplex?2:1))*copies+' 张纸','按每面 '+price+' 元，'+copies+' 份共 ¥'+(copies*pages.length*price).toFixed(2)+'，含文件内空白页');
  }
  add(3,'正文与图像未检查','仅解析 PDF 属性、页面结构及注释，不判断正文、颜色或实际裁切');
}
async function inspectZip(f,add){
  const z=await archive(f);
  const entries=Object.values(z.files).filter(e=>!e.dir);
  add(2,'已读取目录',entries.length+' 个文件，未运行其中代码');
  for(const e of entries){
    if(/(^|\/)(\.env(?!\.(example|sample|template)$)(\.|$)|id_rsa$|id_ed25519$)|\.(pem|key|p12|pfx)$/i.test(e.name))
      add(1,'疑似私密配置',e.name+' · 请核对后手动排除');
    else if(/(^|\/)(\.git|node_modules|__pycache__|\.DS_Store|__MACOSX)(\/|$)|\.log$/i.test(e.name))
      add(1,'可能无需交付',e.name);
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
function jpegExif(bytes){
  const v=new DataView(bytes);
  if(v.getUint16(0)!==0xffd8)return null;
  for(let i=2;i+10<v.byteLength;){
    const marker=v.getUint16(i),size=v.getUint16(i+2);
    if(marker===0xffda||size<2)break;
    if(marker===0xffe1&&v.getUint32(i+4)===0x45786966){
      const base=i+10,le=v.getUint16(base)===0x4949;
      const offset=base+v.getUint32(base+4,le);
      const tags=[];
      for(let k=0;k<v.getUint16(offset,le);k++)tags.push(v.getUint16(offset+2+k*12,le));
      return {gps:tags.includes(0x8825),device:tags.includes(0x110)||tags.includes(0x10f)};
    }
    i+=size+2;
  }
  return null;
}
async function inspect(f,opts={}){
  const rows=[];
  const add=(level,title,detail)=>{if(rows.length<150||level===3)rows.push({level,title,detail:String(detail),file:f.name})};
  try{
    if(f.size>48*MB||!f.size)throw Error('文件为空或超过 48 MB');
    const type=kind(f);
    if(office.includes(type))await inspectOffice(f,add);
    else if(type==='pdf')await inspectPDF(f,add,opts);
    else if(type==='zip')await inspectZip(f,add);
    else if(['txt','md','csv'].includes(type)){
      if(f.size>2*MB)throw Error('纯文本超过 2 MB');
      inspectLines((await f.text()).split(/\r?\n/).map((s,i)=>['第 '+(i+1)+' 行',s]),add);
    }else if(pictures.includes(type)){
      const bitmap=await createImageBitmap(f);
      add(2,'图片尺寸',bitmap.width+' × '+bitmap.height+' px');bitmap.close();
      if(['jpg','jpeg'].includes(type)){
        const info=jpegExif(await f.arrayBuffer());
        if(info)add(1,info.gps?'含 GPS 定位字段':'含 EXIF 元数据',info.device?'同时含设备信息':'请查看分享副本');
        else add(2,'未读到 JPEG EXIF 段','不覆盖其他元数据');
      }
      add(3,'画面隐私需手动核对','请查看地址、二维码、人脸和背景倒影');
    }else throw Error('暂不支持这种文件格式');
  }catch(e){add(3,'无法完整检查',/encrypt|password/i.test(e.message)?'文件已加密，请解锁后重试':e.message.slice(0,150))}
  if(rows.length>=150)add(3,'结果过多','仅展示前 150 项');
  return rows;
}
function crossCheck(files,o){
  const out=[];
  const add=(level,title,detail)=>out.push({level,title,detail,file:'交付清单'});
  for(const f of files){
    if(office.includes(kind(f))){
      const pdf=files.find(g=>g.name.toLowerCase()===f.name.replace(/\.[^.]+$/,'.pdf').toLowerCase());
      if(pdf&&f.lastModified>pdf.lastModified)add(1,'源稿晚于 PDF 保存',f.name+' · 相差约 '+Math.ceil((f.lastModified-pdf.lastModified)/60000)+' 分钟，请核对正文');
    }
    if(o.limit&&f.size>o.limit*MB)add(0,'超出大小限制',f.name+' · '+(f.size/MB).toFixed(2)+' MB');
    if(o.keyword&&!f.name.includes(o.keyword))add(0,'文件名缺少「'+o.keyword+'」',f.name);
  }
  for(const req of (o.required||'').split(/[,，、\n]/).map(x=>x.trim()).filter(Boolean)){
    const ok=files.some(f=>f.name.toLowerCase().includes(req.toLowerCase()));
    add(ok?2:0,ok?'已找到要求的材料':'未找到要求的材料',req+' · 按文件名包含匹配');
  }
  if(o.mode===3){
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.to))add(1,'请检查收件人','请输入单个完整邮箱地址');
    if(/附件|随信|附上|attach/i.test(o.body)&&!files.length)add(0,'正文提到附件，列表为空','请确认实际邮件中的附件');
    if(/Original Message|转发邮件|From:|发件人：/i.test(o.body))add(1,'疑似历史引用','请确认旧邮件是否适合转发');
    add(3,'仅检查输入的草稿','未读取邮箱、核实身份或发送邮件');
  }
  if(o.mode===8){
    if(/离家|出发|门牌|住址|\b1[3-9]\d{9}\b|\S+@\S+\.\w+/.test(o.body))add(1,'可能透露行程或联系方式','请对照图片确认可见范围');
    add(3,'发布前人工确认','仅匹配少量文字模式，不识别图文组合');
  }
  return out;
}
