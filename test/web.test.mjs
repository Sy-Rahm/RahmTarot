import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {start} from './local.mjs';
import {parseLink} from '../src/guest-link.js';
const random=()=>randomBytes(32).toString('base64url');
const base='http://127.0.0.1:8787',origin='https://sy-rahm.github.io';
test('The web can open rooms without access to management or old enrollment endpoints',async()=>{
 const {mf,operate:ops,bindings}=await start();
 try{
  assert.equal((await fetch(base+'/ops',{method:'POST'})).status,403);
  assert.equal((await fetch(base+'/ops',{method:'POST',headers:{origin,authorization:'Bearer '+bindings.ADMIN_SECRET,'x-operation':'open'}})).status,403);
  assert.equal((await ops('status')).mode,'off');
  const st=await ops('open');
  assert.equal(st.version,'1.7.1');assert(!('devices' in st));assert(!JSON.stringify(st).includes(bindings.ADMIN_SECRET));
  for(const path of ['/host','/enroll','/reader'])assert.equal((await mf.dispatchFetch(base+path,{headers:{Upgrade:'websocket',origin}})).status,404);
  for(const path of ['/guest','/room']) {
   assert.equal((await mf.dispatchFetch(base+path,{headers:{Upgrade:'websocket',origin:'https://another.invalid'}})).status,403);
   assert.equal((await mf.dispatchFetch(base+path,{headers:{Upgrade:'websocket'}})).status,403);
  }
 }finally{await mf.dispose()}
});
test('Three distinct hosts, room cap, seat count and operator controls',{timeout:14500},async()=>{
 const {mf,operate:ops}=await start();
 const connect=async data=>{
  const r=await mf.dispatchFetch(base+'/room',{headers:{Upgrade:'websocket',origin}});
  assert.equal(r.status,101);
  const ws=r.webSocket;
  const result=new Promise(resolve=>{
   ws.addEventListener('message',e=>resolve(JSON.parse(e.data)),{once:true});
   ws.addEventListener('close',e=>resolve({closed:e.code}),{once:true});
  });
  ws.accept();ws.send(JSON.stringify(data));
  return {ws,status:await result};
 };
 const host=()=>connect({op:'host',seats:8});
 try{
  await ops('open');
  for(const seats of [0,9,1.5])assert.equal((await connect({op:'host',seats})).status.closed,4003);
  const a=await host(),b=await host(),c=await host();
  assert.equal(new Set([a,b,c].map(x=>x.status.id)).size,3);
  for(const x of [a,b,c])assert.match(x.status.id,/^[a-zA-Z0-9_-]{43}$/);
  assert.equal((await ops('status')).rooms,3);
  assert.equal((await host()).status.closed,4005);
  c.ws.close(1000,'bye');
  for(let n=0;n<30&&(await ops('status')).rooms>2;n++)await new Promise(f=>setTimeout(f,40));
  assert.equal((await ops('hold')).rooms,2);
  assert.equal((await host()).status.closed,4008);
  assert.equal((await ops('open')).rooms,2);
  assert.equal((await host()).status.op,'ready');
  await ops('off');
  assert.equal((await ops('status')).rooms,0);
 }finally{await mf.dispose()}
});
test('Browser link expiration and optional PIN',()=>{
 const link='W1.'+random()+'.'+random()+random()+'x.'+random()+'.';
 assert.equal(parseLink(link+(Date.now()+1799000)+'.1').locked,true);
 assert.throws(()=>parseLink(link+(Date.now()-1)+'.0'), /초대 링크가 만료되었습니다/);
 assert.throws(()=>parseLink('invalid'), /유효하지 않은 초대 링크입니다/);
 assert.throws(()=>parseLink(link+(Date.now()+3600000)+'.0'));
});
test('Public bundle integrity, no registration or administration secrets or native launch',()=>{
 const folder=new URL('../dist/',import.meta.url);
 for(const f of readdirSync(folder)){
  if(!f.endsWith('.html')&&!f.endsWith('.js'))continue;
  const s=readFileSync(new URL(f,folder),'utf8');
  assert.doesNotMatch(s,/ADMIN_SECRET|HOST_SECRET|Register\.cmd|indexedDB\.open|등록된 리더|등록한 브라우저|리더 등록|\/enroll["']|#approve=|operator\.json|PRIVATE KEY|rahmtarot-v1|\/ops["']|RTCPeerConnection|WebTransport|localhost:|127\.0\.0\.1:|응답 코드|\.exe["']/);
  if(!["index","reader","guest","atlas","guide"].some(page=>f===page+".html"))continue;
  const [,script,digest]=s.match(/src="\/RahmTarot\/(web-[a-z-]+\w+\.js)" integrity="sha384-([^"]+)"/);
  assert.equal(createHash('sha384').update(readFileSync(new URL(script,folder))).digest('base64'),digest);
  assert.match(s,/connect-src wss:\/\/rahmtarot-relay-pilot\.homucz\.workers\.dev/);
 }
});
