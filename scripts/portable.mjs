// Private, single-file build. Modules and images live in this document.
// No server, installation or user-specific state is bundled.
import "./build.mjs";
import {readFile,writeFile,readdir} from "node:fs/promises";
import {join,relative,posix} from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";

const root=fileURLToPath(new URL("../dist/pages",import.meta.url));
const pack={files:{},pages:{},sheets:{},modules:{}};
const types={png:"image/png",webp:"image/webp",svg:"image/svg+xml",woff2:"font/woff2",txt:"text/plain"};
const theme=await readFile(join(root,"theme.js"),"utf8");
const entries=new Map(),visiting=new Set();
for(const item of await readdir(root,{recursive:true,withFileTypes:true})){
  if(!item.isFile()||item.name.startsWith("."))continue;
  const file=join(item.parentPath,item.name);
  const id=relative(root,file).replaceAll("\\","/");
  const ext=id.split(".").at(-1), raw=await readFile(file);
  if(types[ext])pack.files["/"+id]="data:"+types[ext]+";base64,"+raw.toString("base64");
  if(ext==="css")pack.sheets[id]=raw.toString();
  if(ext==="js")entries.set(id,raw.toString());
  if(ext==="html"){
    const doc=raw.toString();
    const [,cls,body]=doc.match(/<body(?: class="([^"]+)")?>([\s\S]*?)<\/body>/);
    const match=regex=>Array.from(doc.matchAll(regex),m=>m[1]);
    pack.pages[id.slice(0,-5)]={
      title:doc.match(/<title>(.*?)<\/title>/)[1],cls,body,
      css:match(/<link rel="stylesheet" href="\/RahmTarot\/([^"]+)">/g),
      js:match(/<script type="module" src="\/RahmTarot\/([^"]+)"><\/script>/g)
    };
  }
}
// Resolve dependencies in build order so every blob imports the same module instance.
function include(id){
  if(Object.hasOwn(pack.modules,id))return;
  if(visiting.has(id)||!entries.has(id))throw Error("Unresolved module "+id);
  visiting.add(id);
  const source=entries.get(id).replace(/(["'])(\.[\w./-]+\.js)\1/g,(_,quote,spec)=>{
    const dep=posix.join(posix.dirname(id),spec);
    include(dep);
    return quote+"rahm-module:"+dep+quote;
  });
  visiting.delete(id);
  pack.modules[id]=source;
}
for(const p of Object.values(pack.pages)){
  if(!p.css.length||!p.js.length||p.css.some(k=>!pack.sheets[k]))throw Error("Incomplete page "+p.title);
  for(const name of p.js)include(name);
}
function launch(){
  const data=JSON.parse(document.getElementById("assets").textContent);
  document.getElementById("assets").remove();
  const id=new URL(location.href).searchParams.get("page");
  const page=Object.hasOwn(data.pages,id)?data.pages[id]:data.pages.index;
  const urls=new Map();
  const blob=(content,type)=>URL.createObjectURL(new Blob([content],{type}));
  Object.defineProperty(window,"rahmPortable",{value:Object.freeze(data.files)});
  const resolve=source=>source.replace(/\/RahmTarot\/([\w./-]*)/g,(_,key)=>{
    if(!key)return "?page=index";
    if(key.endsWith(".html"))return "?page="+key.slice(0,-5);
    if(key==="cards/LICENSE.txt")return "?page=credits";
    const url=urls.get(key)||data.files["/"+key];
    if(!url)throw Error("Missing local asset "+key);
    return url;
  });
  if(id==="credits"){
    const pre=document.createElement("pre");
    pre.style.whiteSpace="pre-wrap";
    const bytes=Uint8Array.from(atob(data.files["/cards/LICENSE.txt"].split(",")[1]),c=>c.charCodeAt(0));
    pre.textContent=new TextDecoder().decode(bytes);
    document.body.replaceChildren(pre);
    return;
  }
  document.title=page.title;
  for(const [key,css] of Object.entries(data.sheets))urls.set(key,blob(resolve(css),"text/css"));
  for(const key of page.css){
    const link=document.createElement("link");
    link.rel="stylesheet";link.href=urls.get(key);
    document.head.append(link);
  }
  for(const [key,source] of Object.entries(data.modules)){
    const script=resolve(source).replace(/rahm-module:([\w./-]+)/g,(_,dep)=>urls.get(dep));
    urls.set(key,blob(script,"text/javascript"));
  }
  document.body.className=page.cls||"";
  // Only fixed markup from the four built pages goes into the template.
  document.body.innerHTML=resolve(page.body);
  for(const name of page.js){
    const tag=document.createElement("script");
    tag.type="module";tag.src=urls.get(name);
    document.head.append(tag);
  }
}
const script=theme+"\n;("+launch.toString()+")();";
const sha=createHash("sha256").update(script).digest("base64");
const policy="default-src 'none'; script-src 'sha256-"+sha+"' blob:; style-src 'unsafe-inline' blob:; font-src data:; img-src data: blob:; base-uri 'none'; form-action 'none'; connect-src 'none'";
const html='<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer">'+
  '<meta http-equiv="Content-Security-Policy" content="'+policy+'"><meta name="theme-color" content="#ffffff">'+
  '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content">'+
  '<title>람타로 비공개 테스트</title></head><body><p>람타로를 열고 있어요. 파일을 내려받아 최신 Chrome 또는 Edge로 열어 주세요.</p>'+
  '<script type="application/json" id="assets">'+JSON.stringify(pack).replaceAll("<","\\u003c")+'</script><script>'+script+'</script></body></html>';
const {version}=JSON.parse(await readFile(new URL("../package.json",import.meta.url),"utf8"));
const name="RahmTarot-"+version+".html";
await writeFile(join(root,"..",name),html);
console.log(name+" · "+Buffer.byteLength(html)+" bytes");
