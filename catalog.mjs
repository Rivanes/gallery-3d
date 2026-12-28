import {readdir,readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import path from 'node:path';

const base=fileURLToPath(new URL('.',import.meta.url));
const root=path.join(base,'assets');
const names=(await readdir(root,{withFileTypes:true})).filter(f=>f.isFile()).map(f=>f.name);
const url=name=>'assets/'+encodeURIComponent(name);
const list=names.filter(name=>/\.glb$/i.test(name)).sort((a,b)=>a.localeCompare(b,'pl',{numeric:true})).map(file=>{
  const stem=path.parse(file).name;
  const image=names.find(name=>path.parse(name).name===stem&&/\.(webp|png|jpe?g|avif)$/i.test(name));
  return {name:stem,model:url(file),thumbnail:image?url(image):null};
});

let browser;
async function render(model,dest){
  if(!browser){
    const {chromium}=createRequire(import.meta.url)('playwright-core');
    const channel=process.platform==='win32'?'msedge':'chrome';
    browser=await chromium.launch({channel,headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  }
  const page=await browser.newPage({viewport:{width:640,height:640},reducedMotion:'reduce'});
  try{
    // Only the local viewer and the selected GLB can be requested during a render.
    const origin='http://localhost';
    const files=new Map(['viewer.js','studio.bin','view.html',model].map(f=>['/'+f,path.join(base,decodeURIComponent(f))]));
    await page.route('**/*',async route=>{
      const u=new URL(route.request().url());
      if(u.origin!==origin)return route.abort();
      if(u.pathname==='/assets/catalog.js')return route.fulfill({contentType:'text/javascript',body:'window.GALLERY_ASSETS=[];'});
      const file=files.get(u.pathname);
      return file?route.fulfill({path:file}):route.abort();
    });
    await page.goto(origin+'/view.html?model='+encodeURIComponent(model));
    await page.addStyleTag({content:'header,footer,#note,body::before,body::after{display:none!important}canvas{opacity:1!important;transition:none!important}'});
    await page.waitForFunction(()=>!document.body.classList.contains('loading')||document.getElementById('note')?.textContent.includes('Nie udało'),null,{timeout:60000});
    if(await page.locator('body.loading').count())throw Error(await page.locator('#note').textContent());
    await page.locator('canvas').screenshot({path:dest,animations:'disabled',timeout:15000});
  }finally{await page.close()}
}
try{
  const missing=list.filter(item=>!item.thumbnail);
  if(missing.length){
    const dir=path.join(root,'previews');
    await mkdir(dir,{recursive:true});
    const version=createHash('sha256');
    for(const f of ['viewer.js','studio.bin','view.html','catalog.mjs'])version.update(await readFile(path.join(base,f)));
    for(const item of missing){
      const file=path.join(base,decodeURIComponent(item.model));
      const key=version.copy().update(await readFile(file)).digest('hex').slice(0,24)+'.png';
      const target=path.join(dir,key);
      if(!(await stat(target).catch(()=>null))?.size){
        console.log('Miniatura:',item.name);
        await render(item.model,target);
      }
      item.thumbnail='assets/previews/'+key;
    }
  }
}finally{await browser?.close()}
await writeFile(path.join(root,'catalog.js'),'window.GALLERY_ASSETS = '+JSON.stringify(list,null,2)+';\n');
console.log('Models:',list.length);
