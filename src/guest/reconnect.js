import {Visitor} from "../room/rpc.js";
import {seatGrace} from "../seat.js";

// Only a tab holding the latest ticket may resume. Never replay a user action.
const transient=()=>Object.assign(Error("재접속 후 다시 시도해 주세요."),{status:503});
const expired=()=>Object.assign(Error("재접속에 실패했습니다.\n리더에게 새 초대 링크를 요청해 주세요."),{status:403});
function pause(ms,signal){
 return new Promise(resolve=>{
  const wake=()=>{
   if(!signal.aborted&&document.hidden)return;
   clearTimeout(timer);
   document.removeEventListener("visibilitychange",wake);
   window.removeEventListener("online",wake);
   signal.removeEventListener("abort",wake);
   resolve();
  };
  const timer=setTimeout(wake,ms);
  document.addEventListener("visibilitychange",wake);
  window.addEventListener("online",wake);
  signal.addEventListener("abort",wake,{once:true});
  if(signal.aborted)wake();
 });
}
async function recoverOnce(seat,signal,dial){
 if(signal.aborted||!seat.proof||Date.now()>=seat.expires)throw expired();
 const line=await dial(seat.route,signal,true);
 try{
  if(signal.aborted||Date.now()>=seat.expires)throw expired();
  const visitor=new Visitor(line);
  const reply=await visitor.request("join",{resume:seat.proof,actionId:crypto.randomUUID()}).catch(e=>{
   if(e.status===404&&!visitor.closed)e.refused=true;
   throw e;
  });
  const room=reply.room;
  if(!reply.resume||room?.id!==seat.roomId||room.me?.id!==seat.member||room.me.isReader||
     !room.joined||signal.aborted||visitor.closed)throw expired();
  visitor.roomId=room.id;
  return {visitor,reply};
 }catch(e){line.close();throw e}
}
export async function recover(seat,signal,dial,notify,delay=pause){
 // pagehide and the relay's disconnect notification can arrive out of order.
 const waits=[300,500,1000,2000,4000,8000,12000,16000,20000,20000];
 for(const [n,ms] of waits.entries()){
  if(signal.aborted||Date.now()>=seat.expires)break;
  notify("재접속 중 ("+(n+1)+"/"+waits.length+")");
  if(ms)await delay(ms,signal);
  try{return await recoverOnce(seat,signal,dial)}
  catch(e){
   if(signal.aborted||e.status===403||e.status===423||e.refused||e.relayCode===4004||e.relayCode===4008)throw e;
  }
 }
 throw expired();
}
export function resilient(first,reply,invite,signal,dial,end,notify){
 let active=first,proof=reply.resume,route=reply.nextRoute||invite,stopped=false,recovery=null;
 let deadline=0,moveAfter=0;
 const roomId=reply.room.id,member=reply.room.me.id;
 const seat=()=>({roomId,member,proof,route,expires:deadline||Date.now()+seatGrace});
 const handle={roomId,line:{},get closed(){return stopped},
  checkpoint(){return !stopped&&proof?seat():null},
  async request(op,data){
   const view=!op||op==="view";
   if(recovery){
    if(!view&&active.closed)throw transient();
    await recovery;
   }
   if(stopped)throw transient();
   const current=active,prior=proof;
   if(op==="leave")proof=null;
   try{
    const result=await current.request(op,data);
    if(op==="leave"||result.closed)stop();
    else if(result.nextRoute&&current===active){
     route=result.nextRoute;
     if(view&&!current.pending.size&&Date.now()>=moveAfter&&!recovery)move();
    }
    return result;
   }catch(e){
    if(!stopped&&!current.closed&&op==="leave")proof=prior;
    if(stopped||current.closed||current!==active){
     if(view&&recovery){await recovery;if(!stopped)return active.request("view",{});}
     throw transient();
    }
    throw e;
   }
  }
 };
 function stop(message){
  if(stopped)return;
  stopped=true;proof=null;notify("");handle.line.ended?.();
  signal.removeEventListener("abort",abort);
  active.line.close();
  if(message&&!signal.aborted)end(message);
 }
 const abort=()=>stop();
 function watch(visitor){
  visitor.onChat=chat=>{
   if(!stopped && visitor===active)handle.onChat?.(chat);
  };
  visitor.onRoute=next=>{
   if(stopped||visitor!==active||!proof)return;
   route=next;
   if(!visitor.pending.size&&!recovery&&!visitor.closed)move();
  };
  const closed=visitor.line.ended;
  visitor.line.ended=()=>{closed();if(!stopped&&active===visitor)lost()};
 }
 function adopt({visitor,reply}){
  if(stopped||signal.aborted){visitor.line.close();return}
  const prior=active;
  active=visitor;proof=reply.resume;route=reply.nextRoute||route;deadline=0;
  watch(active);prior.line.close();notify("");
 }
 function settled(){
  recovery=null;
  if(!stopped&&active.closed)lost();
 }
 function move(){
  // On long readings move only at an idle boundary. An unavailable replacement
  // leaves the working socket intact; the next poll can safely try again.
  moveAfter=Date.now()+15000;
  recovery=recoverOnce(seat(),signal,dial).then(adopt,()=>{}).finally(settled);
 }
 function lost(){
  if(stopped||recovery||signal.aborted)return;
  if(!proof)return stop();
  deadline=Date.now()+seatGrace;
  recovery=recover(seat(),signal,dial,notify).then(adopt,err=>stop(err.message)).finally(settled);
 }
 watch(first);
 signal.addEventListener("abort",abort,{once:true});
 if(signal.aborted)stop();
 else if(first.closed)lost();
 return handle;
}
