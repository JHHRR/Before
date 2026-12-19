'use strict';

// Only pass a minimal projection to the renderers. In particular the anonymous
// path never receives the scene, clock, query, filenames or any result strings.
function reportSource(row){
  const prefix=row.indices?.length?'材料 '+row.indices.map(i=>i+1).join('、'):'整批';
  return prefix+' · '+row.file;
}
function reportModel(record,rows,anonymous,version){
  const counts=labels.map((label,i)=>({label,count:rows.filter(r=>r.level===i).length}));
  const scope=rows.length===record.rows.length?'全部检查项':'部分检查项 · 已筛选';
  const base={version,scope,counts};
  if(anonymous)return base;
  const clean=text=>String(text).replace(/[\u0000-\u001f\u007f\u2028-\u202e\u2066-\u2069]/g,
    c=>c==='\n'?' ↵ ':'�');
  return {...base,scene:data[record.mode][0],time:record.time,
    entries:rows.map(r=>({
      level:r.level,title:clean(r.title),detail:clean(r.detail),source:clean(reportSource(r))
    }))};
}
function textReport({version,scope,counts,scene,time,entries}){
  const summary=counts.map(c=>c.label+' '+c.count+' 项').join('　');
  const body=entries?.map(r=>'['+labels[r.level]+'] '+r.title+'\n'+r.source+' · '+r.detail).join('\n\n');
  return [version+' · '+scope,entries?scene+' · '+time:'',summary,body].filter(Boolean).join('\n\n');
}
function printableReport({version,scope,counts,scene,time,entries}){
  const heading=entries?scene+' · 检查报告':'匿名统计';
  const summary=counts.map(({label,count},i)=>
    '<div class="s'+i+'"><dt>'+esc(label)+'</dt><dd>'+count+'</dd></div>').join('');
  const items=entries?.map(r=>
    '<li><div class="s'+r.level+'">'+esc(labels[r.level])+'</div><section>'+
    '<h2>'+esc(r.title)+'</h2><p>'+esc(r.detail)+'</p><small>'+esc(r.source)+'</small></section></li>'
  ).join('')||'';
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Before · ${esc(heading)}</title>
<style>
*{box-sizing:border-box}
body{max-width:880px;margin:auto;padding:5vw 4%;font:15px/1.55 system-ui,sans-serif;color:#152136;overflow-wrap:anywhere}
header{color:#1362ce;font-weight:650;letter-spacing:.04em}
h1{margin:14px 0 3px;font-size:1.85em}
h2,p,dd{margin:0}
h2{font-size:1.04em}
small,footer,time{display:block;color:#51647d;font-size:.9em}
dl{display:grid;grid-template-columns:repeat(4,1fr);margin:22px 0;border:1px solid #d4deeb;border-radius:14px;break-inside:avoid}
dl div{padding:14px 0;text-align:center}
dd{font-size:1.55em;font-weight:650;font-variant-numeric:tabular-nums}
.s0{color:#b22133}.s1{color:#8d5100}.s2{color:#09734a}.s3{color:#51647d}
ol{list-style:none;margin:0;padding:0}
li{display:grid;grid-template-columns:4.6em 1fr;gap:6px;padding:14px 0;border-bottom:1px solid #d4deeb;break-inside:avoid}
li div{font-weight:600}section{min-width:0}p{margin:3px 0}
footer{margin-top:20px}
@page{margin:16mm}
@media print{body{font-size:10pt;padding:0;max-width:none}li{display:block;padding:8pt 0}li div{float:left}section{margin-left:5em}}
</style></head><body>
<header>${esc(version)}　·　${esc(scope)}</header>
<h1>${esc(heading)}</h1>
${entries?'<time>'+esc(time)+'</time>':''}
<dl>${summary}</dl>
${entries?'<ol>'+items+'</ol>':''}
<footer>统计仅覆盖已记录的检查项。交付前请自行确认最终版本。</footer>
</body></html>`;
}
