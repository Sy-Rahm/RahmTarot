import {decodeUpdates} from "./relay/updates.js";
import {channel,identity,valid} from "./relay/protocol.js";
const trouble=()=>Error("리더가 방을 열어 뒀는지 확인한 뒤 다시 시도해 주세요.");
export const connect=tunnel;
export async function tunnel(invite,signal,resuming=false){
 if(signal.aborted||!globalThis.isSecureContext||(!resuming&&Date.now()>=invite.until)||!valid(invite.relay.id))throw trouble();
 const restore=decodeUpdates();
 const ws=new WebSocket(RELAY_BASE+"/guest");
 let codec,active=false,closed=false,from=Promise.resolve(),to=Promise.resolve(),n=0,incoming=0,resolve,reject;
 const ready=new Promise((a,b)=>{resolve=a;reject=b});
 const timer=setTimeout(close,10000);
 const line={close,send(m){
  if(closed||!active||++n>8){close();throw trouble()}
  to=to.then(async()=>emit(await codec.seal(m))).catch(close).finally(()=>n--);
 }};
 function close(){
  if(closed)return;closed=true;clearTimeout(timer);signal.removeEventListener('abort',close);
  try{ws.close()}catch{}
  reject(trouble());line.ended?.();
 }
 function emit(body){
  if(closed||ws.readyState!==1||ws.bufferedAmount>262144)throw trouble();
  ws.send(JSON.stringify({op:"data",body}));
 }
 async function receive(raw){
  if(closed)return;
  if(typeof raw!=='string'||raw.length>4500100)throw trouble();
  const {op,body}=JSON.parse(raw);
  if(op!=='data')throw trouble();
  if(!codec){
   const guest=await identity();
   codec=await channel(guest,invite.relay.pub,body,'guest');
   emit(guest.pub+"."+await codec.seal({key:invite.key}));return;
  }
  const value=await codec.open(body);
  if(!active){
   if(value.ready!==true)throw trouble();
   clearTimeout(timer);active=true;resolve(line);return;
  }
  if(!closed)line.receive?.(restore(value));
 }
 ws.onmessage=e=>{if(++incoming>10)return close();from=from.then(()=>receive(e.data)).catch(close).finally(()=>incoming--)};
 ws.onopen=()=>ws.send(JSON.stringify({id:invite.relay.id}));
 ws.onclose=event=>from.finally(()=>{
  if(!active){
   const reason={
    4004:"입장할 수 없는 방이에요. 새 초대 링크를 요청해 주세요.",
    4005:"게스트 정원이 가득 찼어요.",
    4008:"지금은 새 초대를 받지 않아요. 잠시 후 다시 시도해 주세요."
   }[event.code];
   if(reason)reject(Object.assign(Error(reason),{relayCode:event.code}));
  }
  close();
 });
 signal.addEventListener('abort',close,{once:true});
 return ready;
}
