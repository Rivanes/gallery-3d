import {readdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('./assets/',import.meta.url));
const files=await readdir(root,{withFileTypes:true});
const names=files.filter(f=>f.isFile()).map(f=>f.name);
const url=name=>'assets/'+encodeURIComponent(name);
const list=names.filter(name=>/\.glb$/i.test(name)).sort((a,b)=>a.localeCompare(b,'pl',{numeric:true})).map(file=>{
 const stem=path.parse(file).name;
 const image=names.find(name=>path.parse(name).name===stem&&/\.(webp|png|jpe?g|avif)$/i.test(name));
 return {name:stem,model:url(file),thumbnail:image?url(image):null};
});
await writeFile(path.join(root,'catalog.js'),'window.GALLERY_ASSETS = '+JSON.stringify(list,null,2)+';\n');
console.log('Models:',list.length);

