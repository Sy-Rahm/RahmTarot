// Static loopback preview of the GitHub Pages output. No room or API endpoints.
import http from "node:http";
import {readFile,realpath} from "node:fs/promises";
import {join,sep} from "node:path";
import {fileURLToPath} from "node:url";
const version=JSON.parse(await readFile(new URL("./package.json",import.meta.url),"utf8")).version;
const root=await realpath(fileURLToPath(new URL("./dist/pages/",import.meta.url)));
const mime={html:"text/html; charset=utf-8",js:"text/javascript; charset=utf-8",css:"text/css; charset=utf-8",txt:"text/plain; charset=utf-8",woff2:"font/woff2",svg:"image/svg+xml",png:"image/png",webp:"image/webp"};
const base="/RahmTarot/";
const server=http.createServer(async(req,res)=>{
  try{
    if(!["GET","HEAD"].includes(req.method))throw Error();
    const path=decodeURIComponent(new URL(req.url,"http://localhost").pathname);
    if(path==="/"||path===base.slice(0,-1)){res.writeHead(302,{Location:base});return res.end();}
    if(!path.startsWith(base))throw Error();
    const id=path.slice(base.length)||"index.html";
    if(!/^[a-zA-Z0-9._/-]+$/.test(id)||id.includes(".."))throw Error();
    const fixture=process.argv.includes("--test-ui")&&/^check(-[a-z-]+)?\.(html|js)$/.test(id);
    const portable=process.argv.includes("--test-ui") && id==="portable.html";
    const target=portable?join(root,"..","RahmTarot-"+version+".html"):fixture?fileURLToPath(new URL("./browser-tests/"+id,import.meta.url)):await realpath(join(root,id));
    if(!portable&&!fixture&&!target.startsWith(root+sep))throw Error();
    const content=await readFile(target);
    res.writeHead(200,{"Content-Type":mime[id.split(".").at(-1)]||"application/octet-stream","X-Content-Type-Options":"nosniff","Cache-Control":"no-store","Referrer-Policy":"no-referrer"});
    res.end(req.method==="HEAD"?undefined:content);
  }catch{res.writeHead(404);res.end("Not found");}
});
server.listen(Number(process.env.PORT||4179),"127.0.0.1",()=>console.log("http://127.0.0.1:"+server.address().port+base));
if(process.argv.includes("--test-ui")){
  process.stdin.setEncoding("utf8");
  process.stdin.on("data",s=>{if(s.includes("stop"))process.exit(0);});
}
