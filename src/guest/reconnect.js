import {Visitor} from "../room/rpc.js";
// An opaque, single-use proof stays in this tab. Never re-send user actions.
const transient=()=>Object.assign(Error("다시 연결 중이에요. 잠시 후 다시 시도하세요."),{status:503});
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
  signal.addEventListener("abort",wake,{once:true});
  document.addEventListener("visibilitychange",wake);
  window.addEventListener("online",wake);
  if(signal.aborted)wake();
 });
}
export function resilient(first,reply,invite,signal,dial,end,notify,delay=pause){
 let active=first,proof=reply.resume,stopped=false,recovery=null;
 const roomId=reply.room.id,member=reply.room.me.id;
 const handle={roomId,line:{},get closed(){return stopped},async request(op,data){
  const view=!op||op==="view";
  if(recovery){
   if(!view)throw transient();
   await recovery;
  }
  if(stopped)throw Object.assign(Error("연결이 끝났어요."),{status:404});
  const current=active;
  const prior=proof;
  if(op==="leave")proof=null;
  try{
   const result=await current.request(op,data);
   if(op==="leave"||result.closed)stop();
   return result;
  }catch(e){
   if(!stopped&&!current.closed&&op==="leave")proof=prior;
   if(!stopped&&(current.closed||current!==active)){
    if(view&&recovery){await recovery;if(!stopped)return active.request("view",{});}
    throw transient();
   }
   throw e;
  }
 }};
 function stop(message){
  if(stopped)return;
  stopped=true;proof=null;notify("");handle.line.ended?.();
  signal.removeEventListener("abort",abort);
  active.line.close();
  if(message&&!signal.aborted)end(message);
 }
 const abort=()=>stop();
 function watch(visitor){
  const closed=visitor.line.ended;
  visitor.line.ended=()=>{closed();if(!stopped&&active===visitor)lost()};
 }
 function lost(){
  if(stopped||recovery||signal.aborted)return;
  if(!proof||Date.now()>=invite.until)return stop("연결이 종료됐어요. 리더에게 새 초대 링크를 요청하세요.");
  recovery=retry().finally(()=>{recovery=null;if(!stopped&&active.closed)lost()});
 }
 async function retry(){
  const until=Math.min(invite.until,Date.now()+90000);
  for(const [index,ms] of [450,1500,4000].entries()){
   notify("다시 연결 중… ("+(index+1)+"/3)");
   await delay(ms,signal);
   if(stopped||signal.aborted)return;
   if(Date.now()>=until)break;
   let next;
   try{
    const line=await dial(invite,signal);
    if(stopped||signal.aborted){line.close();return}
    next=new Visitor(line);
    const out=await next.request("join",{resume:proof,actionId:crypto.randomUUID()});
    if(!out.resume||out.room?.id!==roomId||out.room.me?.id!==member||out.room.me.isReader||!out.room.joined){
     line.close();break;
    }
    if(stopped||signal.aborted){line.close();return}
    active=next;proof=out.resume;watch(next);
    if(!next.closed){notify("");return}
   }catch(e){
    next?.line.close();
    if(e.status===403||e.status===404&&!next?.closed||e.status===423)break;
   }
  }
  stop("다시 연결하지 못했어요. 초대 링크를 다시 열어 주세요.");
 }
 watch(first);
 signal.addEventListener("abort",abort,{once:true});
 if(signal.aborted)stop();
 else if(first.closed)lost();
 return handle;
}
