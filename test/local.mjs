// CI only. Real Workers runtime, no account or external API, no persistent test secrets.
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
const testBase='http://127.0.0.1:8787';
async function operate(op, base, secret){
 if(base!==testBase)throw Error('local tests only');
 const r=await fetch(testBase+'/ops',{method:'POST',headers:{authorization:'Bearer '+secret,'x-operation':op},redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!r.ok) throw Error('Local operation failed: '+r.status);
 return r.json();
}
const root=fileURLToPath(new URL('../relay/',import.meta.url));
export async function start(){
 const bindings=Object.fromEntries(['ADMIN_SECRET','HOST_SECRET'].map(k=>[k,randomBytes(32).toString('base64url')]));
 const mf=new Miniflare(convertV4MiniflareOptions({host:"127.0.0.1",port:8787,cf:false,workers:[{name:"pilot",compatibilityDate:'2026-12-01',modules:[{type:'ESModule',path:root+'worker.mjs'},{type:'ESModule',path:root+'policy.mjs'}],durableObjects:{GATE:{className:'RahmGate',useSQLite:true}},bindings}]}));
 await mf.ready;
 return {operate:op=>operate(op,testBase,bindings.ADMIN_SECRET),mf,bindings};
}
import {createInterface} from 'node:readline';
if(import.meta.main){
 const {mf,operate:ops}=await start();
 try{
  const rl=createInterface({input:process.stdin});
  console.log('READY');
  for await (const op of rl){
   if(op==='STOP')break;
   console.log(JSON.stringify(await ops(op)));
  }
 }finally{await mf.dispose()}
}
