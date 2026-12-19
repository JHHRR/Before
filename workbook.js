'use strict';

// Resolve only ZIP entries. A worksheet or string table may use a custom
// part name. An external target is never fetched.
function workbookPath(z,rel){
  const target=rel.getAttribute('Target');
  if(!target||rel.getAttribute('TargetMode')==='External')
    throw Error('指向外部或缺少路径');
  const url=new URL(target,'https://local.invalid/xl/workbook.xml');
  if(url.origin!=='https://local.invalid')throw Error('指向外部路径');
  const path=url.pathname.slice(1);
  return z.file(path)?path:decodeURIComponent(path);
}
function workbookText(item){
  // Phonetic hints (rPh) are not part of a cell's displayed value.
  return [...item.children].map(node=>node.localName==='t'?node.textContent:
    node.localName==='r'?value(node,'t'):'').join('');
}
function brokenReference(expression){
  // Literal strings, quoted sheet names and escaped quotes are not references.
  let quote='';
  for(let i=0;i<expression.length;i++){
    const c=expression[i];
    if(quote){
      if(c===quote){
        if(expression[i+1]===quote)i++;
        else quote='';
      }
    }else if(c==='"'||c==="'")quote=c;
    else if(c==='#'&&expression.slice(i,i+5).toUpperCase()==='#REF!')return true;
  }
  return false;
}
async function inspectWorkbook(z,add,check,opts){
  const book=await xml(z,'xl/workbook.xml',true);
  const rels=await xml(z,'xl/_rels/workbook.xml.rels',true);
  const links=new Map(elements(rels,'Relationship').map(r=>[r.getAttribute('Id'),r]));
  const table=[...links.values()].find(r=>r.getAttribute('Type')?.endsWith('/sharedStrings'));
  const shared=[];
  try{
    const strings=await xml(z,table?workbookPath(z,table):'xl/sharedStrings.xml',!!table);
    if(strings){
      if(strings.documentElement.localName!=='sst')throw Error('共享文本格式异常');
      for(const item of elements(strings,'si')){
        if(shared.length%512===0)await checkpoint(opts,'读取共享文本');
        shared.push(workbookText(item));
      }
    }
  }catch(e){
    if(opts.cancelled?.())throw e;
    check.incomplete=true;
    add(3,'无法读取共享文本',e.message);
  }
  const sheets=elements(book,'sheet');
  if(!sheets.length)throw Error('工作簿无工作表');
  const manual=elements(book,'calcPr')[0]?.getAttribute('calcMode')==='manual';
  let cells=0,formulas=0,read=0;
  const issues=new Map();
  function record(title,at){
    if(!issues.has(title))issues.set(title,{count:0,examples:[]});
    const item=issues.get(title);
    item.count++;
    if(item.examples.length<8)item.examples.push(at);
  }
  for(const item of elements(book,'definedName')){
    if(brokenReference(item.textContent))record('定义名称疑似引用失效',item.getAttribute('name')||'未命名');
  }
  for(const sheet of sheets){
    await checkpoint(opts,'检查工作表');
    const name=sheet.getAttribute('name')||'未命名工作表';
    if(/hidden/i.test(sheet.getAttribute('state')))add(1,'隐藏工作表',name);
    const id=[...sheet.attributes].find(a=>a.localName==='id'&&a.namespaceURI)?.value;
    const rel=links.get(id);
    let doc;
    try{
      if(!rel?.getAttribute('Type')?.endsWith('/worksheet'))throw Error('未知表类型或缺少关系');
      doc=await xml(z,workbookPath(z,rel),true);
      if(doc.documentElement.localName!=='worksheet'||!elements(doc,'sheetData').length)
        throw Error('工作表结构异常');
    }catch(e){
      check.incomplete=true;
      add(3,'未读取工作表',name+' · '+e.message);continue;
    }
    read++;
    const hidden=el=>['1','true','on'].includes(el.getAttribute('hidden'));
    const rows=elements(doc,'row').filter(hidden).map(el=>el.getAttribute('r'));
    const cols=elements(doc,'col').filter(hidden).map(el=>el.getAttribute('min')+'–'+el.getAttribute('max'));
    if(rows.length)add(1,'工作表有隐藏行',name+' · 行号 '+rows.slice(0,15).join('、')+(rows.length>15?' 等':''));
    if(cols.length)add(1,'工作表有隐藏列',name+' · 列序号 '+cols.slice(0,15).join('、')+(cols.length>15?' 等':''));
    for(const cell of elements(doc,'c')){
      if(cells%256===0)await checkpoint(opts,'检查表格 · '+cells+' 个单元格');
      if(++cells>150000)throw Error('超过 15 万个单元格，检查中止');
      const at=name+'!'+(cell.getAttribute('r')||'?');
      const type=cell.getAttribute('t'),raw=value(cell,'v');
      const formula=elements(cell,'f')[0];
      if(formula){
        formulas++;
        if(brokenReference(formula.textContent))record('公式疑似引用失效',at);
        if(!raw.trim())record('公式缓存为空或缺失',at);
      }
      if(type==='e')add(1,'单元格错误值',at+' · '+raw.slice(0,60)+' · 请在表格软件中重新计算');
      if(type==='s'){
        if(!/^\d+$/.test(raw)||shared[Number(raw)]===undefined){
          record('部分文字索引无效',at);
          check.incomplete=true;
        }else check.line(at,shared[Number(raw)]);
      }
      if(type==='inlineStr'){
        const inline=elements(cell,'is')[0];
        if(inline)check.line(at,workbookText(inline));
      }
      if(type==='str')check.line(at,raw);
    }
  }
  for(const [title,{count,examples}] of issues){
    const unknown=title==='部分文字索引无效'||title==='公式缓存为空或缺失';
    const tip=title==='公式缓存为空或缺失'?' · 也可能是空字符串，请重新计算并保存':'';
    add(unknown?3:1,title,count+' 处 · '+examples.join('、')+(count>8?' 等':'')+tip);
  }
  if(Object.keys(z.files).some(p=>/^xl\/(comments|threadedComments)/.test(p)))
    add(1,'工作簿含批注','请检查单元格批注');
  if(formulas&&manual)add(1,'工作簿为手动计算','公式缓存可能尚未更新，请重新计算后保存');
  if(formulas)add(3,'公式未重算',formulas+' 个公式单元格，仅检查保存的缓存值和常见失效引用标记');
  add(read===sheets.length?2:3,'读取工作簿结构','已读取 '+read+' / '+sheets.length+' 张表 · '+cells+' 个单元格');
}
