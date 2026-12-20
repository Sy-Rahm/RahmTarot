import {mkdir,readdir,readFile,writeFile,copyFile} from "node:fs/promises";
import {dirname,join,relative} from "node:path";
import {fileURLToPath} from "node:url";
import {serializeLayouts} from "./handbook.mjs";

const root=fileURLToPath(new URL("../",import.meta.url));
const source=join(root,"public"), out=join(root,"dist","pages");
const base="/RahmTarot/";
const policy="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; connect-src 'none'";
function render(name,body){
  if(name==="atlas-data.js"||name.startsWith("engine/")||name==="transport.js")return body;
  if(name==="layouts.js")return serializeLayouts();
  if(name.endsWith(".html")){
    const meta='<meta charset="utf-8">';
    if(!body.includes(meta))throw Error("Missing document header: "+name);
    body=body.replace(meta,meta+'\n<meta name="referrer" content="no-referrer">\n<meta http-equiv="Content-Security-Policy" content="'+policy+'">');
  }
  return body.replace(/(href=["'])\/(?=["'])/g,"$1"+base)
    .replace(/(["'(\x60])\/(?=(?:art|fonts)\/|cards\/LICENSE\.txt|[\w.-]+\.(?:js|css|html)\b)/g,"$1"+base);
}
const paths=new Set([".nojekyll"]);
await mkdir(out,{recursive:true});
for(const item of await readdir(source,{recursive:true,withFileTypes:true})){
  if(item.name.startsWith(".")||item.isSymbolicLink())throw Error(item.name);
  if(!item.isFile())continue;
  const f=join(item.parentPath,item.name),id=relative(source,f).replaceAll("\\","/"),target=join(out,id);
  await mkdir(dirname(target),{recursive:true});
  if(/\.(html|css|js)$/.test(id)){
    const body=render(id,await readFile(f,"utf8"));
    if(/chatgpt\.site|\bfetch\s*\(|sendBeacon\s*\(|new WebSocket\s*\(/i.test(body))throw Error("Unexpected network call: "+id);
    await writeFile(target,body);
  }else if(/\.(png|webp|svg|woff2|txt)$/.test(id))await copyFile(f,target);
  else throw Error("Unsupported file: "+id);
  paths.add(id);
}
await writeFile(join(out,".nojekyll"),"\n");
for(const item of await readdir(out,{recursive:true,withFileTypes:true})){
  const id=relative(out,join(item.parentPath,item.name)).replaceAll("\\","/");
  if(item.isSymbolicLink()||(!item.isDirectory()&&!paths.has(id)))throw Error("Unexpected file in build: "+id);
}
console.log(paths.size+" static files for "+base);
