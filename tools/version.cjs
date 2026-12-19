// Keep product versions in sync without touching pinned dependency versions.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const targets = [
  ['build.sh', /^version=(\d+\.\d+\.\d+)$/gm, 1],
  ['mac/Info.plist', /<key>CFBundleShortVersionString<\/key><string>(\d+\.\d+\.\d+)<\/string>/g, 1],
  ['README.md', /\| 场景 \| v(\d+\.\d+\.\d+) 能力与边界/g, 1],
  ['ui.js', /Before v?(\d+\.\d+\.\d+)/g, 3]
];
const next=process.argv[2];
if(next && !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(next))
  throw Error('Expected a numeric major.minor.patch version');
let current;
const edits=[];
for(const [name,pattern,count] of targets){
  const file=path.join(root,name);
  let data=fs.readFileSync(file,'utf8');
  const matches=[...data.matchAll(pattern)];
  if(matches.length!==count)throw Error('Unexpected version markers in '+name);
  current??=matches[0][1];
  if(matches.some(m=>m[1]!==current))throw Error('Version mismatch in '+name);
  if(!next||next===current)continue;
  data=data.replace(pattern,(text,old)=>text.replace(old,next));
  if(name==='mac/Info.plist'){
    const build=/(<key>CFBundleVersion<\/key><string>)(\d+)(<\/string>)/;
    if(!build.test(data))throw Error('Missing CFBundleVersion');
    data=data.replace(build,(_,before,n,after)=>before+(Number(n)+1)+after);
  }
  edits.push([file,data]);
}
for(const [file,data] of edits)fs.writeFileSync(file,data);
console.log(edits.length?current+' → '+next:'Before '+current);
