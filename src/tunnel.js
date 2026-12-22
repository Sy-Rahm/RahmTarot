import {admissionLimited} from "./admission-text.js";
import {encodeUpdates} from './relay/updates.js';
import {identity,secret,valid,channel} from './relay/protocol.js';
const failed=()=>Error("중계 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.");
export async function openTunnel(key,seats,onEvent,onExit,resumeKey){

 const own=await identity(),peers=new Map();
 // Keep space for the eight guests' regular requests under the existing relay
 // limits. A deferred push is included in the next authorized room view.
 let credits=120,refill=Date.now();
 const socket=new WebSocket(RELAY_BASE+"/room");
 const ready={};ready.promise=new Promise((resolve,reject)=>Object.assign(ready,{resolve,reject}));
 const timer=setTimeout(()=>{ready.reject(failed());close()},7000);
 let ended=false,active=false,locked=false;
 function emit(o){
  if(ended||socket.readyState!==1||socket.bufferedAmount>8*1024*1024)throw failed();
  socket.send(JSON.stringify(o));
 }
 function drop(peer,notify=true){
  const p=peers.get(peer);if(!p)return;
  peers.delete(peer);clearTimeout(p.timer);
  if(notify&&!ended)try{emit({op:'end',peer})}catch{close()}
  if(p.auth)onEvent({event:"end",peer});
 }
 function close(){
  if(ended)return;ended=true;clearTimeout(timer);ready.reject(failed());
  try{socket.close()}catch{}
  for(const peer of peers.keys())drop(peer,false);
  if(active)onExit();
 }
 function send(msg){
  const {peer,op,data}=msg;
  if(op==="rotate"){
   locked=true;
   try{emit({op:"lock"})}catch{close()}
   for(const [id,p] of peers)if(!p.auth)drop(id);
   return;
  }
  if(op==="end"){
   // Finish the ordered reply (especially the leave acknowledgement) before
   // removing this peer from the relay.
   const pending=peers.get(peer);
   if(pending?.buffer)return pending.out.then(()=>drop(peer));
   return drop(peer);
  }
  const p=peers.get(peer);if(!p?.auth)return;
  if(data?.chat&&!data.seq){
   const now=Date.now();
   credits=Math.min(120,credits+Math.max(0,now-refill)*.003);refill=now;
   if(credits<1||p.buffer>=5||p.deferred){p.deferred=true;return}
   credits--;
  }
  if(data?.state?.room)p.deferred=false;
  if(++p.buffer>10)return drop(peer);
  p.out=p.out.then(async()=>{
   const frame=await p.codec.seal(p.compact(data,p.chatDelta));
   if(peers.get(peer)===p)emit({op:"data",peer,body:frame});
  }).catch(()=>drop(peer)).finally(()=>p.buffer--);
 }
 async function receive(peer,p,body){
  if(peers.get(peer)!==p)return;
  if(!p.auth){
   if(locked||body.length>1600||body[87]!=='.')throw failed();
   const codec=await channel(own,body.slice(0,87),p.challenge,'reader');
   const hello=await codec.open(body.slice(88));
   const resumeOnly=!!resumeKey&&hello?.key===resumeKey;
   if((!resumeOnly&&hello?.key!==key)||locked||peers.get(peer)!==p)throw failed();
   p.auth=true;p.codec=codec;clearTimeout(p.timer);
   onEvent({event:"open",peer,host:p.net,resumeOnly});
   if(peers.has(peer))send({op:'send',peer,data:{ready:true}});
   return;
  }
  const data=await p.codec.open(body);
  if(data?.op==="view"&&data.data?.chatVersion===2)p.chatDelta=true;
  if(peers.get(peer)===p)onEvent({event:"message",peer,data});
 }
 socket.onopen=()=>{
  try{emit({op:'host',seats})}catch{close()}
 };
 socket.onmessage=({data})=>{

  try{
   if(ended||typeof data!=='string'||data.length>42000)throw failed();
   const m=JSON.parse(data),peer=m.peer;
   if(!active&&m.op==="ready"&&valid(m.id)){
    active=true;clearTimeout(timer);
    ready.resolve({info:{id:m.id,pub:own.pub,stage:m.stage},send,close,get closed(){return ended}});return;
   }
   if(!active||typeof peer!=="string"||!/^[a-f0-9-]{36}$/.test(peer))throw failed();
   if(m.op==="end")return drop(peer,false);
   if(m.op==="peer"){
    if(peers.has(peer)||locked||peers.size>=8||!/^[a-f0-9]{32}$/.test(m.net))return emit({op:"end",peer});
    const p={compact:encodeUpdates(),auth:false,net:m.net,challenge:secret(),inc:Promise.resolve(),out:Promise.resolve(),buffer:0,pending:0};
    peers.set(peer,p);p.timer=setTimeout(()=>drop(peer),15000);p.timer.unref?.();
    return emit({op:"data",peer,body:p.challenge});
   }
   const p=peers.get(peer);
   if(m.op!=="data"||!p)return;
   if(++p.pending>10)return drop(peer);
   p.inc=p.inc.then(()=>receive(peer,p,m.body)).catch(()=>drop(peer)).finally(()=>p.pending--);
  }catch{close()}
 };
 socket.onerror=()=>{};
 socket.onclose=e=>{
  if(!active&&e.code===4005)ready.reject(Error("중계 연결 한도에 도달했습니다. 잠시 후 다시 시도해 주세요."));
  if(!active&&e.code===4008)ready.reject(Error(admissionLimited));
  close();
 };
 return ready.promise;
}
