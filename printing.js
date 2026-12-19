'use strict';

// A range is strictly increasing. Never expand an untrusted end point into
// page numbers or silently clip a range to a shorter document.
function parsePrintRange(value=''){
  const text=value.normalize('NFKC').trim().replaceAll('、',',');
  if(!text)return [];
  if(text.length>500)throw Error('页码范围过长，请合并连续页码。');
  let last=0;
  return text.split(',').map(part=>{
    const match=/^\s*([1-9]\d{0,8})(?:\s*[-–—]\s*([1-9]\d{0,8}))?\s*$/.exec(part);
    if(!match)throw Error('请输入正整数页码，例如 1-3, 5。');
    const first=Number(match[1]),end=Number(match[2]||match[1]);
    if(first<=last||end<first)throw Error('页码需从小到大排列，不能重复或重叠。');
    last=end;
    return [first,end];
  });
}
function rangeLabel(ranges){
  return ranges.map(([first,end])=>first===end?first:first+'–'+end).join('、');
}
function printPosition(page,total,ranges,duplex){
  if(ranges.length&&ranges.at(-1)[1]>total)return '页码范围超出文档';
  let offset=0;
  for(const [a,b] of ranges.length?ranges:[[1,total]]){
    if(page>=a&&page<=b){
      const index=offset+page-a;
      return duplex?'第 '+(Math.floor(index/2)+1)+' 张'+(index%2?'反面':'正面'):'第 '+(index+1)+' 张';
    }
    offset+=b-a+1;
  }
  return '不在打印范围';
}
function paperLabel(width,height){
  const sizes=[['A3',297,420],['A4',210,297],['A5',148,210],['Letter',216,279],['Legal',216,356]];
  const size=sizes.find(([,w,h])=>Math.abs(Math.min(width,height)-w)<=1&&Math.abs(Math.max(width,height)-h)<=1);
  const direction=width===height?'方形':width>height?'横向':'纵向';
  return (size?size[0]+' ':'')+direction+' · '+width+' × '+height+' mm';
}
function physicalPage(page){
  const crop=page.getCropBox(),media=page.getMediaBox();
  const unit=page.node.lookup(PDFLib.PDFName.of('UserUnit'))?.asNumber()??1;
  const angle=page.getRotation().angle;
  // PDF viewers display the intersection of the crop box and media box.
  const length=(axis,key)=>Math.min(crop[axis]+crop[key],media[axis]+media[key])-Math.max(crop[axis],media[axis]);
  const dims=[length('x','width'),length('y','height')].map(x=>Math.round(x*unit*25.4/72));
  if(angle%90!==0||!dims.every(n=>Number.isSafeInteger(n)&&n>0))throw Error('页面尺寸或旋转角度无效');
  return angle%180?dims.reverse():dims;
}
function describeLayouts(dimensions,add){
  const groups=new Map();
  for(const [i,dims] of dimensions.entries()){
    const label=paperLabel(...dims);
    if(!groups.has(label))groups.set(label,[]);
    const ranges=groups.get(label);
    if(ranges.length&&ranges.at(-1)[1]===i)ranges.at(-1)[1]++;
    else ranges.push([i+1,i+1]);
  }
  if(groups.size<2)return;
  const firstChange=[...groups.values()][1][0][0];
  add(1,'页面尺寸或方向变化',groups.size+' 种版式，请核对纸张、缩放和双面翻转方向',firstChange);
  let count=0;
  for(const [label,ranges] of groups){
    if(count++===12){add(3,'版式较多','仅列出前 12 种，请逐页核对');break}
    add(1,label,'页码 '+rangeLabel(ranges.slice(0,32))+(ranges.length>32?'…（仅列前 32 段）':''),ranges[0][0]);
  }
}
function yuan(cents){
  const digits=String(cents).padStart(3,'0');
  return digits.slice(0,-2)+'.'+digits.slice(-2);
}
function estimatePrint(total,add,o){
  const {duplex,copies,price,ranges}=o;
  if(ranges.length&&ranges.at(-1)[1]>total){
    add(0,'打印页码超出范围','文档仅有 '+total+' 页，未估算此文件。请返回材料调整页码。');
    return;
  }
  const pages=ranges.length?ranges.reduce((sum,[a,b])=>sum+b-a+1,0):total;
  const sheets=Math.ceil(pages/(duplex?2:1))*copies;
  const faces=pages*copies;
  const cents=faces*Math.round(price*100);
  if(![sheets,faces,cents].every(Number.isSafeInteger)){add(3,'金额超出估算范围','请核对份数与价格');return}
  o.estimates.push({sheets,faces,cents});
  const range=ranges.length?'页码 '+rangeLabel(ranges):'全部页面';
  add(2,'预计 '+sheets+' 张纸',range+' · '+(duplex?'双面':'单面')+' · '+copies+' 份共 '+faces+' 面 · 每面 '+price+' 元 · 共 ¥'+yuan(cents)+'，含选中的空白页');
  if(duplex&&pages%2)add(2,'末张背面留空','每份单独起印，末张背面不计费。');
}
function printSummary(o,total){
  const result={indices:[],file:'打印清单'};
  if(o.estimates.length!==total)return {...result,level:3,title:'未计算整批费用',detail:'有文件未能估算，请核对页码或文件状态。'};
  const sum=key=>o.estimates.reduce((v,e)=>v+e[key],0);
  const cents=sum('cents');
  if(![sum('sheets'),sum('faces'),cents].every(Number.isSafeInteger))return {...result,level:3,title:'整批金额超出范围',detail:'请分别核对费用。'};
  return {...result,level:2,title:'整批预计 '+sum('sheets')+' 张纸 · ¥'+yuan(cents),
    detail:total+' 个文件各 '+o.copies+' 份，共 '+sum('faces')+' 面。每份文件独立起印，按统一单价估算。'};
}
