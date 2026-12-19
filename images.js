'use strict';

// Read container headers before handing a large file to the platform decoder.
// Keep only field names, not the values of coordinates or camera identifiers.
function imageHeader(buffer){
  const view=new DataView(buffer);
  const size=view.byteLength;
  const info={width:0,height:0,format:'',animated:false,metadata:new Set()};
  const text=(i,n)=>String.fromCharCode(...new Uint8Array(buffer,i,n));
  const be16=i=>view.getUint16(i);
  const be32=i=>view.getUint32(i);
  const le24=i=>view.getUint16(i,true)+65536*view.getUint8(i+2);
  function requireValid(ok){if(!ok)throw Error('图片结构不完整或格式不受支持')}
  function readExif(start,end){
    info.metadata.add('EXIF');
    if(end-start>=6&&text(start,6)==='Exif\0\0')start+=6;
    if(end-start<8)return;
    const le=text(start,2)==='II';
    if(!le&&text(start,2)!=='MM')return;
    if(view.getUint16(start+2,le)!==42)return;
    const ifd=start+view.getUint32(start+4,le);
    if(ifd<start+8||ifd+2>end)return;
    const count=view.getUint16(ifd,le);
    if(ifd+2+12*count>end)return;
    for(let i=0;i<count;i++){
      const tag=view.getUint16(ifd+2+12*i,le);
      if(tag===0x8825)info.metadata.add('GPS');
      if(tag===0x10f||tag===0x110)info.metadata.add('设备信息');
    }
  }
  requireValid(size>=12);
  if(be16(0)===0xffd8){
    info.format='jpeg';
    for(let i=2;i<size;){
      requireValid(view.getUint8(i)===255);
      while(i<size&&view.getUint8(i)===255)i++;
      requireValid(i<size);
      const marker=view.getUint8(i++);
      if(marker===0xda||marker===0xd9)break;
      if(marker===1||marker>=0xd0&&marker<=0xd7)continue;
      requireValid(i+2<=size);
      const length=be16(i),end=i+length;
      requireValid(length>=2&&end<=size);
      if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
        requireValid(length>=8);
        info.width=be16(i+5);info.height=be16(i+3);
      }
      if(marker===0xe1&&length>=8&&text(i+2,6)==='Exif\0\0')readExif(i+2,end);
      else if(marker===0xe1)info.metadata.add('APP1 / 可能含 XMP');
      if(marker===0xed)info.metadata.add('APP13 / 可能含 IPTC');
      if(marker===0xfe)info.metadata.add('JPEG 注释');
      i=end;
    }
  }else if(be32(0)===0x89504e47&&be32(4)===0x0d0a1a0a){
    info.format='png';
    let complete=false;
    for(let i=8;i+12<=size;){
      const length=be32(i),type=text(i+4,4),data=i+8;
      requireValid(data+length+4<=size);
      if(i===8){
        requireValid(type==='IHDR'&&length===13);
        info.width=be32(data);info.height=be32(data+4);
      }
      if(type==='acTL'||type==='fcTL')info.animated=true;
      if(type==='eXIf')readExif(data,data+length);
      if(['iTXt','tEXt','zTXt'].includes(type))info.metadata.add('PNG 文本');
      if(type==='IEND'){complete=true;break}
      i=data+length+4;
    }
    requireValid(complete);
  }else if(text(0,4)==='RIFF'&&text(8,4)==='WEBP'){
    info.format='webp';
    const end=view.getUint32(4,true)+8;
    requireValid(end<=size);
    for(let i=12;i+8<=end;){
      const type=text(i,4),length=view.getUint32(i+4,true),data=i+8;
      requireValid(data+length<=end);
      if(type==='VP8X'){
        requireValid(length>=10);
        info.animated ||= !!(view.getUint8(data)&2);
        info.width=1+le24(data+4);info.height=1+le24(data+7);
      }else if(type==='VP8 '&&length>=10&&!info.width){
        info.width=view.getUint16(data+6,true)&16383;
        info.height=view.getUint16(data+8,true)&16383;
      }else if(type==='VP8L'&&length>=5&&!info.width){
        const bits=view.getUint32(data+1,true);
        info.width=1+(bits&16383);info.height=1+((bits>>>14)&16383);
      }
      if(type==='ANIM'||type==='ANMF')info.animated=true;
      if(type==='EXIF')readExif(data,data+length);
      if(type==='XMP ')info.metadata.add('XMP');
      i=data+length+length%2;
    }
  }
  requireValid(info.width>0&&info.height>0);
  return info;
}

function imageLimit(width,height){
  if(width*height>24000000||Math.max(width,height)>16384)
    throw Error('图片超过 2400 万像素或单边超过 16384 像素，请先缩小。');
}
async function loadPicture(f,add){
  const info=imageHeader(await f.arrayBuffer());
  const actual=info.format;
  if(actual!==(kind(f)==='jpg'?'jpeg':kind(f)))
    add?.(1,'扩展名与图片格式不符','实际格式为 '+actual.toUpperCase());
  const fields=[...info.metadata];
  if(fields.length)add?.(1,info.metadata.has('GPS')?'含 GPS 定位字段':'含图片元数据',fields.join('、')+' · 请核对分享副本');
  else add?.(2,'未发现常见元数据段','仅检查已支持的容器字段，不覆盖图像内容或其他私有信息');
  if(info.animated)add?.(1,'检测到动态图','编辑和导出只保留静态首帧。请勿将原始动图作为已处理的副本分享。');
  imageLimit(info.width,info.height);
  const bitmap=await createImageBitmap(f);
  try{imageLimit(bitmap.width,bitmap.height)}
  catch(e){bitmap.close();throw e}
  return {bitmap,info};
}

async function editPhoto(i){
  const file=files[i];
  modal('图片副本',`
    <section id="photoEditor">
      <p id="photoHelp">正在本地读取图片…</p>
      <div class="photoTools">
        <select id="photoTool" aria-label="编辑工具">
          <option value="mask">遮挡</option><option value="crop">裁剪</option><option value="pan">移动</option>
        </select>
        <button id="undoMask" class="btn" disabled>撤销</button>
        <button id="redoMask" class="btn" disabled>重做</button>
        <button id="original" class="btn" disabled>按住看原图</button>
        <select aria-label="图片缩放" id="photoZoom">
          <option value="1">适应宽度</option><option value="2">放大 2 倍</option>
          <option value="4">放大 4 倍</option><option value="pixel">原始像素</option>
        </select>
      </div>
      <div class="photoViewport"><canvas id="photo" aria-label="拖动添加不透明遮挡"></canvas></div>
      <div class="actions">
        <small class="grow" role="status" id="photoState"></small>
        <button class="btn" id="editAgain" hidden>继续编辑</button>
        <button class="btn primary" id="reviewPhoto" disabled>复核副本</button>
      </div>
    </section>`);
  const root=$('#photoEditor'),canvas=$('#photo');
  const current=()=>root.isConnected&&dlg.open;
  let bitmap;
  try{
    const loaded=await loadPicture(file);
    bitmap=loaded.bitmap;
    if(!current()){bitmap.close();return}
    let {width,height}=bitmap;
    let left=0,top=0;
    canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d');
    if(!ctx)throw Error('无法分配画布，请先缩小图片。');
    const undo=$('#undoMask'),redo=$('#redoMask'),original=$('#original');
    const viewport=root.querySelector('.photoViewport'),zoom=$('#photoZoom'),tool=$('#photoTool');
    const state=$('#photoState'),help=$('#photoHelp'),review=$('#reviewPhoto'),back=$('#editAgain');
    const edits=[],future=[];
    let masks=[];
    const instruction=(loaded.info.animated?'动态图仅导出静态首帧。':'')+'拖动遮挡敏感区域。切换「裁剪」框选保留范围，放大后用「移动」查看细节。';
    let pointer=null,showOriginal=false,busy=false,output=null,frame=0,preview=null;
    help.textContent=instruction;
    function controls(){
      const locked=busy||!!output||!!pointer||showOriginal;
      undo.disabled=locked||!edits.length;
      redo.disabled=locked||!future.length;
      original.disabled=busy||!!output||!!pointer||!masks.length;
      review.disabled=busy||!!pointer||showOriginal;
      tool.disabled=locked;
      zoom.disabled=busy||!!pointer||showOriginal;
      back.hidden=!output;
      review.textContent=output?'保存 PNG':'复核副本';
      canvas.style.cursor=tool.value==='pan'?'grab':locked?'default':'crosshair';
      state.textContent=busy?'正在生成并复查…':showOriginal?'暂时隐藏遮挡，裁剪范围不变':
        width+' × '+height+' px · '+masks.length+' 处遮挡'+(output?' · '+size(output):'');
    }
    function paint(extra){
      ctx.clearRect(0,0,width,height);
      if(preview)ctx.drawImage(preview,0,0);
      else ctx.drawImage(bitmap,left,top,width,height,0,0,width,height);
      if(showOriginal||preview)return;
      ctx.fillStyle='#172234';
      for(const box of masks)ctx.fillRect(...box);
      if(extra&&tool.value==='crop'){
        ctx.fillStyle='rgba(15,23,42,.58)';
        ctx.beginPath();ctx.rect(0,0,width,height);ctx.rect(...extra);ctx.fill('evenodd');
        ctx.strokeStyle='white';ctx.lineWidth=2;ctx.strokeRect(...extra);
      }else if(extra)ctx.fillRect(...extra);
    }
    function refresh(){
      cancelAnimationFrame(frame);paint();controls();
    }
    // All edits are anchored to original bitmap pixels. Cropping never
    // scales a mask or discards it when the crop is undone.
    function replay(){
      const crop=edits.filter(edit=>edit.type==='crop').at(-1);
      [left,top,width,height]=crop?.rect||[0,0,bitmap.width,bitmap.height];
      masks=edits.filter(edit=>edit.type==='mask')
        .map(({rect:[x,y,w,h]})=>[x-left,y-top,w,h])
        .filter(([x,y,w,h])=>x<width&&y<height&&x+w>0&&y+h>0);
      if(canvas.width!==width||canvas.height!==height){
        canvas.width=width;canvas.height=height;
        zoom.value='1';canvas.style.width='100%';viewport.scrollTo(0,0);
      }
      refresh();
    }
    function position(e){
      const b=canvas.getBoundingClientRect();
      return [Math.max(0,Math.min(width,(e.clientX-b.left)*width/b.width)),
        Math.max(0,Math.min(height,(e.clientY-b.top)*height/b.height))];
    }
    function box(e){
      const [x,y]=position(e),[a,b]=pointer.anchor;
      const left=Math.floor(Math.min(a,x)),top=Math.floor(Math.min(b,y));
      return [left,top,Math.ceil(Math.max(a,x))-left,Math.ceil(Math.max(b,y))-top];
    }
    canvas.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0||pointer||busy||showOriginal||output&&tool.value!=='pan')return;
      canvas.setPointerCapture(e.pointerId);
      pointer={id:e.pointerId,anchor:position(e),x:e.clientX,y:e.clientY,
        left:viewport.scrollLeft,top:viewport.scrollTop,pan:tool.value==='pan'};
      controls();
    };
    canvas.onpointermove=e=>{
      if(pointer?.id!==e.pointerId)return;
      if(pointer.pan){
        viewport.scrollLeft=pointer.left+pointer.x-e.clientX;
        viewport.scrollTop=pointer.top+pointer.y-e.clientY;
      }else{
        const rect=box(e);
        cancelAnimationFrame(frame);
        frame=requestAnimationFrame(()=>paint(rect));
      }
    };
    canvas.onpointerup=e=>{
      if(pointer?.id!==e.pointerId)return;
      if(!pointer.pan){
        const rect=box(e);
        if(rect[2]&&rect[3]&&(e.clientX!==pointer.x||e.clientY!==pointer.y)){
          const [x,y,w,h]=rect;
          if(tool.value==='mask'||w>=4&&h>=4){
            edits.push({type:tool.value,rect:[x+left,y+top,w,h]});
            future.length=0;
            tool.value='mask';help.textContent=instruction;
          }
        }
      }
      pointer=null;replay();
    };
    canvas.onlostpointercapture=canvas.onpointercancel=e=>{
      if(pointer?.id===e.pointerId){pointer=null;refresh()}
    };
    undo.onclick=()=>{if(edits.length){future.push(edits.pop());replay()}};
    redo.onclick=()=>{if(future.length){edits.push(future.pop());replay()}};
    root.onkeydown=e=>{
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){
        e.preventDefault();(e.shiftKey?redo:undo).click();
      }
    };
    function endOriginal(){
      if(showOriginal){showOriginal=false;refresh()}
    }
    original.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary||original.disabled)return;
      original.setPointerCapture(e.pointerId);showOriginal=true;refresh();
    };
    original.onkeydown=e=>{
      if(!original.disabled&&[' ','Enter'].includes(e.key)){e.preventDefault();showOriginal=true;refresh()}
    };
    original.onkeyup=original.onpointerup=original.onpointercancel=original.onlostpointercapture=original.onblur=endOriginal;
    window.addEventListener('blur',endOriginal);
    tool.onchange=()=>{
      help.textContent=tool.value==='crop'?'拖动框选要保留的区域，松开即裁剪。最小 4 × 4 像素，可撤销。':instruction;
      controls();
    };
    zoom.onchange=()=>{
      const x=(viewport.scrollLeft+viewport.clientWidth/2)/canvas.offsetWidth;
      const y=(viewport.scrollTop+viewport.clientHeight/2)/canvas.offsetHeight;
      canvas.style.width=zoom.value==='pixel'?width+'px':Number(zoom.value)*100+'%';
      viewport.scrollLeft=x*canvas.offsetWidth-viewport.clientWidth/2;
      viewport.scrollTop=y*canvas.offsetHeight-viewport.clientHeight/2;
    };
    back.onclick=()=>{
      output=null;preview?.close();preview=null;tool.value='mask';
      help.textContent=instruction;refresh();
    };
    review.onclick=async()=>{
      if(output){save(output,output.name);dlg.close();return}
      if(showOriginal||busy||pointer)return;
      busy=true;refresh();
      try{
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
        if(!current())return;
        if(!blob)throw Error('生成 PNG 失败，请尝试较小的图片。');
        const checked=imageHeader(await blob.arrayBuffer());
        if(checked.format!=='png'||checked.width!==width||checked.height!==height||
           checked.animated||checked.metadata.size)throw Error('副本尺寸或元数据复查未通过。');
        const decoded=await createImageBitmap(blob);
        if(!current()){decoded.close();return}
        preview=decoded;
        output=new File([blob],file.name.replace(/\.[^.]+$/,'_分享.png'),{type:'image/png'});
        help.textContent=(edits.length?'请核对实际导出的图片。':'尚未遮挡画面，仅重新编码。')+
          '未检出 PNG 文本或 EXIF 数据。请自行查看人脸、地址和二维码。';
        tool.value='pan';
      }catch(e){
        if(current())help.textContent='暂未保存。'+e.message;
      }finally{busy=false;if(current())refresh()}
    };
    dlg.addEventListener('close',()=>{
      window.removeEventListener('blur',endOriginal);
      cancelAnimationFrame(frame);bitmap.close();preview?.close();output=null;
      canvas.width=0;root.remove();
    },{once:true});
    refresh();
  }catch(e){
    bitmap?.close();
    if(current())notify('无法打开图片。'+e.message);
  }
}
