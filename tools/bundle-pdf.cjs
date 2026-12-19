// Repackage pdfjs-dist 5.6.205 legacy modules as classic scripts for offline file://.
// The upstream modules already expose pdfjsLib and pdfjsWorker on globalThis.
const fs=require('node:fs'),path=require('node:path');
const dir=path.dirname(require.resolve('pdfjs-dist/package.json'));
if(require(path.join(dir,'package.json')).version!=='5.6.205')throw Error('Expected pdfjs-dist 5.6.205');
for(const name of ['pdf','pdf.worker']){
 const original=fs.readFileSync(path.join(dir,'legacy/build',name+'.min.mjs'),'utf8');
 const body=original.replace(/export\{[^}]+\};?\s*$/,'').replaceAll('import.meta.url','moduleURL');
 if(body.includes('export{')||!body.includes('globalThis.pdfjs'))throw Error('Unexpected PDF.js bundle');
 const output='// Modified by Before: classic-script wrapper for local offline use.\n(async(moduleURL)=>{\n'+body+'\n})(document.currentScript.src).catch(e=>console.warn(e.message));\n';
 fs.writeFileSync('vendor/'+name+'.js',output);
}
fs.copyFileSync(path.join(dir,'LICENSE'),'vendor/pdfjs-LICENSE');
