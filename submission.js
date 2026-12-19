'use strict';

function splitDeliveryName(name){
  const dot=name.lastIndexOf('.');
  return dot>0&&dot<name.length-1?[name.slice(0,dot),name.slice(dot)]:[name,''];
}
function deliveryError(name){
  if(!name.trim()||/^[. ]|[. ]$/.test(name))return '名称不能为空，首尾不能是点或空格';
  if(/[<>:"/\\|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name))
    return '请移除路径符号、特殊符号或控制字符';
  if(/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i.test(name))
    return '请避开系统保留名称';
  if(new TextEncoder().encode(name).length>255)return '名称超过 255 个 UTF-8 字节';
  return '';
}
function deliveryPlan(entries,prefix,numbered){
  const selected=entries.filter(e=>e.include);
  const errors=[],names=new Map();
  const parts=selected.map((e,i)=>{
    const base=e.base.trim();
    const name=prefix+(numbered?String(i+1).padStart(2,'0')+'_':'')+base+e.extension;
    const problem=base?deliveryError(name):'请填写文件名';
    const key=name.normalize('NFKC').toUpperCase();
    if(problem)errors.push('材料 '+e.id+' · '+problem);
    else if(names.has(key))errors.push('材料 '+names.get(key)+' 与 '+e.id+' 重名，请修改或勾选编号');
    else names.set(key,e.id);
    return {...e,name,size:e.file.size,lastModified:e.file.lastModified};
  });
  if(!selected.length)errors.push('请至少选择一份材料');
  return {parts,errors};
}

// STORE preserves the original bytes. Use a fixed ZIP timestamp so the
// container does not disclose local modification times. Files are unchanged.
async function verifiedBundle(parts,progress,active){
  if(!active())return;
  const zip=new JSZip();
  for(const p of parts)
    zip.file(p.name,p.file,{date:new Date(Date.UTC(2000,0,1)),createFolders:false});
  const blob=await zip.generateAsync({type:'blob',compression:'STORE',streamFiles:true},meta=>{
    if(active())progress('打包中 · '+Math.floor(meta.percent)+'%');
  });
  if(!active())return;
  const reopened=await JSZip.loadAsync(blob);
  if(Object.keys(reopened.files).length!==parts.length)throw Error('文件数量不一致');
  for(const [i,p] of parts.entries()){
    if(!active())return;
    progress('正在核对文件内容 · '+(i+1)+' / '+parts.length);
    const entry=reopened.file(p.name);
    if(!entry||entry.dir||entry.unsafeOriginalName!==p.name)throw Error('文件名不一致');
    const bytes=await entry.async('uint8array');
    if(bytes.length!==p.size)throw Error('文件大小不一致');
    for(let from=0;from<p.size;from+=MB){
      if(!active())return;
      const original=new Uint8Array(await p.file.slice(from,from+MB).arrayBuffer());
      if(original.length!==Math.min(p.size-from,MB))throw Error('无法完整读取原文件');
      for(let j=0;j<original.length;j++)
        if(original[j]!==bytes[from+j])throw Error('内容与原文件不一致');
    }
  }
  return blob;
}
function submissionBundle(){
  if(page!=='report'||n!==1||!files.length)return;
  const rules={...validateSubmission(opts,true),mode:1};
  const entries=files.map((file,i)=>{
    const [base,extension]=splitDeliveryName(file.name);
    return {file,id:i+1,include:true,base,extension};
  });
  modal('整理提交包','<div id="bundle"></div>');
  const root=$('#bundle');
  const active=()=>root.isConnected&&dlg.open;
  let prefix='',numbered=false;
  function edit(){
    root.innerHTML='<p>只调整 ZIP 内的文件名。打包使用原文件，不包含检查报告或另存的副本。</p>'+
      '<div class="flex bundleOptions"><label class="grow">统一前缀<input id="bundlePrefix" type="text" placeholder="例如 学号_"></label>'+
      '<label><input id="numbered" type="checkbox"> 自动编号</label></div>'+
      '<div class="box bundleList">'+entries.map(e=>
        '<div class="bundleItem"><label><input type="checkbox" aria-label="打包材料 '+e.id+'"> '+e.id+' · '+esc(e.file.name)+'</label>'+
        '<div class="flex"><input type="text" aria-label="材料 '+e.id+' 的新名称"><span>'+esc(e.extension)+'</span></div>'+
        '<small></small></div>').join('')+'</div>'+
      '<div id="bundleState" role="status"></div><div class="actions">'+
      '<button class="btn" id="toggleFiles"></button><button class="btn primary" id="reviewBundle">预览并复查</button></div>';
    $('#bundlePrefix').value=prefix;
    $('#numbered').checked=numbered;
    const items=[...root.querySelectorAll('.bundleItem')];
    const controls=items.map((el,i)=>{
      const [include,base]=el.querySelectorAll('input');
      include.checked=entries[i].include;base.value=entries[i].base;
      return {include,base,output:el.querySelector('small')};
    });
    let plan;
    function update(){
      prefix=$('#bundlePrefix').value;
      numbered=$('#numbered').checked;
      controls.forEach(({include,base,output},i)=>{
        entries[i].include=include.checked;
        entries[i].base=base.value;
        base.disabled=!include.checked;
        output.textContent='不打包';
      });
      plan=deliveryPlan(entries,prefix,numbered);
      for(const p of plan.parts)controls[p.id-1].output.textContent='→ '+p.name;
      const state=$('#bundleState');
      state.textContent=plan.errors[0]||'将打包 '+plan.parts.length+' / '+entries.length+' 份材料';
      state.classList.toggle('bundleError',!!plan.errors.length);
      $('#reviewBundle').disabled=!!plan.errors.length;
      $('#toggleFiles').textContent=plan.parts.length===entries.length?'取消全选':'全选材料';
    }
    root.oninput=update;
    $('#toggleFiles').onclick=()=>{
      const all=plan.parts.length===entries.length;
      for(const c of controls)c.include.checked=!all;
      update();
    };
    $('#reviewBundle').onclick=()=>{update();if(!plan.errors.length)review(plan.parts)};
    update();dlg.scrollTop=0;
  }
  function review(parts){
    root.oninput=null;
    const results=crossCheck(parts,rules);
    const warnings=results.filter(r=>r.level!==2);
    // Carry forward file findings, but never re-use obsolete name or pair checks.
    const concerns=reportData.rows.filter(r=>r.fileFinding&&r.level!==2&&
      parts.some(p=>r.indices.includes(p.id-1)));
    function previous(p){
      const rows=concerns.filter(r=>r.indices.includes(p.id-1));
      if(!rows.length)return '';
      const titles=[...new Set(rows.map(r=>r.title))].slice(0,3).join('、');
      return '<small class="bundleError">原文件仍有 '+rows.length+' 项需核对 · '+esc(titles)+'</small>';
    }
    const total=parts.reduce((v,p)=>v+p.size,0);
    root.innerHTML='<b>提交包预览 · '+parts.length+' 份 · '+size({size:total})+'</b>'+
      '<p>按新名称复查当前提交要求。文件内容、作者与批注保持原样，请同时核对原检查报告。</p>'+
      '<div class="box bundleList">'+parts.map(p=>'<div class="bundleItem"><small>材料 '+p.id+' · '+esc(p.file.name)+'</small><b>→ '+esc(p.name)+'</b>'+previous(p)+'</div>').join('')+'</div>'+
      '<h3>提交要求 · '+(warnings.length?'请核对 '+warnings.length+' 项':'已匹配所填要求')+'</h3>'+
      (warnings.length?'<div class="box bundleList">'+warnings.map(r=>
        '<div class="bundleItem">'+tag(r.level,labels[r.level])+' '+esc(r.title)+'<small>'+esc(r.file)+' · '+esc(r.detail)+'</small></div>').join('')+'</div>':'')+
      '<div class="actions"><button class="btn" id="revise">返回调整</button>'+
      '<button class="btn primary" id="pack">'+(warnings.length||concerns.length?'仍然生成 ZIP':'生成 ZIP')+'</button></div>';
    $('#revise').onclick=edit;
    $('#pack').onclick=()=>build(parts);
    dlg.scrollTop=0;
  }
  async function build(parts){
    root.innerHTML='<p role="status">正在准备文件…</p>';
    const status=root.querySelector('p');
    try{
      const blob=await verifiedBundle(parts,message=>{
        if(status.textContent!==message)status.textContent=message;
      },active);
      if(!active()||!blob)return;
      status.textContent='已逐字节核对 '+parts.length+' 份材料 · '+size(blob)+'。ZIP 内文件内容与所选原件一致。';
      const download=document.createElement('button');
      download.className='btn primary';download.textContent='保存提交包';
      download.onclick=()=>{save(blob,'Before-submission.zip');dlg.close()};
      root.append(download);download.focus();
    }catch(e){
      if(!active())return;
      status.textContent='无法完成打包或校验，未保存文件。请确认原文件仍可读取，或减少单次打包数量。';
      const retry=document.createElement('button');
      retry.className='btn';retry.textContent='返回调整';retry.onclick=edit;root.append(retry);
    }
  }
  edit();
}
