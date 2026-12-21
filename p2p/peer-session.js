import {Room,actionBodyMaxBytes} from "./engine/room.js";
import {TableError} from "./engine/table.js";
import {endpoint,encodeSignal,decodeSignal} from "./peer-wire.js";

const uuid=()=>crypto.randomUUID();
const disconnected=()=>new TableError(503,"리더와 연결이 끊어졌어요. 새 초대로 다시 입장해 주세요.");
const validId=s=>typeof s==="string" && /^[0-9a-f-]{36}$/i.test(s);
const maySend=(line,message)=>{try{line.send(message);}catch{line.close();}};
const timeout=300000;
export const directoryName="p2p.rahm.private.directory.v1";
function tabLine(id){
  const bus=new BroadcastChannel("p2p.rahm.private.line."+id);
  let closed=false,last=Date.now();
  const timer=setInterval(()=>{
    if(Date.now()-last>95000)line.close();
    else bus.postMessage({ping:true});
  },15000);
  const line={
    send:msg=>{if(closed)throw disconnected();bus.postMessage({msg});},
    close:()=>{
      if(closed)return;
      closed=true;clearInterval(timer);
      bus.postMessage({bye:true});bus.close();line.ended?.();
    }
  };
  bus.onmessage=({data})=>{
    last=Date.now();
    if(data?.bye)line.close();
    else if(data?.msg)line.receive?.(data.msg);
    else if(data?.ready)line.opened?.();
  };
  line.ready=()=>bus.postMessage({ready:true});
  return line;
}
export function localGuest(id){
  const ticket=uuid(), line=tabLine(ticket);
  const discovery=new BroadcastChannel(directoryName);
  discovery.postMessage({knock:id,ticket});
  discovery.close();
  return line;
}
export class Host {
  constructor(state,persist,updated=()=>{}){
    this.room=new Room(state,persist);
    this.updated=updated;
    this.peers=new Set();
    this.invites=new Map();
    this.expired=false;
  }
  advertise(){
    if(!this.expired)this.directory?.postMessage({listing:this.room.info()});
  }
  listen(){
    if(!globalThis.BroadcastChannel)return;
    const bus=this.directory=new BroadcastChannel(directoryName);
    bus.onmessage=({data})=>{
      if(data?.list)this.advertise();
      if(data?.knock===this.room.id && validId(data.ticket) && this.peers.size<16){
        const line=tabLine(data.ticket);
        this.attach(line,true);
        line.ready();
      }
    };
    this.advertise();
  }
  notify(skip,typingOnly=false){
    this.updated();
    for(const p of [...this.peers]){
      if(!p.key || p===skip)continue;
      const state=this.room.snapshot(p.key);
      if(typingOnly && state.room?.joined)maySend(p.line,{typing:state.typing});
      else maySend(p.line,{state});
      if(state.closed||!state.room?.joined)this.drop(p);
    }
    if(!typingOnly)this.advertise();
  }
  drop(peer){
    if(!this.peers.delete(peer))return;
    clearTimeout(peer.timer);
    this.room.online.delete(peer.key);
    // Let the final leave / close notification drain before closing the channel.
    setTimeout(()=>peer.line.close(),250);
  }
  async request(op,data){
    const before=this.room.state.revision;
    const result=await this.room.run(this.room.reader,op,data);
    if(result.closed){this.notify();this.shutdown();}
    else if(this.room.state.revision!==before||op==="typing")this.notify(null,op==="typing");
    return result;
  }
  attach(line,local=true){
    if(this.expired||this.peers.size>=16){line.close();return;}
    const peer={line,local,key:null,inFlight:0,denied:0};
    this.peers.add(peer);
    peer.timer=setTimeout(()=>{if(!peer.key)line.close();},90000);
    line.ended=()=>{
      if(!this.peers.has(peer))return;
      this.drop(peer);
      if(peer.key&&!this.expired)this.notify();
    };
    // Serialize login with subsequent actions on this connection.
    let chain=Promise.resolve();
    line.receive=message=>{
      if(!this.peers.has(peer))return;
      if(!message||!validId(message.seq)||typeof message.op!=="string"||
        message.op.length>24||JSON.stringify(message).length>actionBodyMaxBytes+512||peer.inFlight>=16){
        line.close();return;
      }
      peer.inFlight++;
      chain=chain.then(()=>this.handle(peer,message)).catch(()=>line.close()).finally(()=>peer.inFlight--);
    };
  }
  async handle(peer,{seq,op,data,resume}){
    if(!this.peers.has(peer)||this.expired)return;
    const room=this.room;
    try{
      const joining=!peer.key;
      if(joining&&op!=="join"||!joining&&op==="join")throw new TableError(403,"입장 절차를 확인해 주세요.");
      const key=peer.key || (peer.local&&validId(resume)&&resume!==room.reader&&room.has(resume)?resume:uuid());
      if(joining&&data?.restoreOnly&&!room.has(key))throw new TableError(409,"기존 자리가 없어졌어요. 로비에서 방을 다시 선택해 주세요.");
      const before=room.state.revision;
      const state=await room.run(key,op,data);
      if(!this.peers.has(peer))return;
      if(joining){
        clearTimeout(peer.timer);
        for(const prev of this.peers)if(prev!==peer&&prev.key===key)this.drop(prev);
        peer.key=key;room.online.add(key);
      }
      const result=joining?room.snapshot(key):state;
      maySend(peer.line,{seq,state:result,...(joining&&peer.local?{resume:key}:{})});
      if(op==="leave")this.drop(peer);
      if(joining||op==="typing"||before!==room.state.revision)this.notify(peer,op==="typing");
    }catch(e){
      const status=e instanceof TableError?e.status:400;
      maySend(peer.line,{seq,error:{status,message:e instanceof TableError?e.message:"요청을 확인해 주세요."},
        ...(peer.key&&status===409?{state:room.snapshot(peer.key)}:{})});
      if(!peer.key&&++peer.denied>=5)this.drop(peer);
    }
  }
  async invite(stun=""){
    if(this.expired)throw disconnected();
    if(this.room.info().guestCount>=this.room.info().capacity)throw Error("만석이에요. 게스트가 나가거나 자리를 비운 사람을 내보낸 뒤 다시 시도하세요.");
    if(this.invites.size>=8)throw Error("사용하지 않은 초대를 먼저 취소해 주세요.");
    const connection=endpoint(stun),ticket=uuid();
    const until=Date.now()+timeout;
    const item={connection,until};
    this.invites.set(ticket,item);
    item.timer=setTimeout(()=>this.cancel(ticket),timeout);
    const {line}=connection;
    line.opened=()=>{
      clearTimeout(item.timer);this.invites.delete(ticket);this.attach(line,false);item.change?.("open");
    };
    line.ended=()=>{clearTimeout(item.timer);this.invites.delete(ticket);item.change?.("failed");};
    try{
      const sdp=await connection.offer(), {id,name,locked}=this.room.info();
      const code=await encodeSignal({v:1,type:"offer",id,ticket,name,locked,expires:until,sdp});
      const outside=/ typ srflx | typ srflx(?:\r?\n|$)/.test(sdp);
      return {code,ticket,until,outside,watch:callback=>{item.change=callback;}};
    }catch(e){this.cancel(ticket);throw e;}
  }
  async answer(text){
    const answer=await decodeSignal(text,"answer");
    const item=this.invites.get(answer.ticket);
    if(!item || item.started || Date.now()>=item.until || answer.id!==this.room.id)throw Error("이 탭의 대기 중인 초대와 일치하지 않아요.");
    item.started=true;
    try{await item.connection.accept(answer.sdp);}
    catch{this.cancel(answer.ticket);throw Error("응답 코드를 적용하지 못했어요. 새 초대로 시도해 주세요.");}
    if(this.invites.has(answer.ticket)){
      clearTimeout(item.timer);item.timer=setTimeout(()=>this.cancel(answer.ticket),30000);
    }
    return answer.ticket;
  }
  cancel(ticket){
    const p=this.invites.get(ticket);
    if(p){clearTimeout(p.timer);this.invites.delete(ticket);p.connection.line.close();}
  }
  shutdown(){
    if(this.expired)return;
    this.expired=true;
    this.directory?.postMessage({remove:this.room.id});this.directory?.close();
    for(const ticket of this.invites.keys())this.cancel(ticket);
    for(const p of [...this.peers])p.line.close();
  }
}
export async function answerOffer(input,stun=""){
  const {id,ticket,expires,sdp}=await decodeSignal(input,"offer");
  const rtc=endpoint(stun);
  try{
    const answer=await rtc.answer(sdp);
    const code=await encodeSignal({v:1,type:"answer",id,ticket,expires,sdp:answer});
    return {id,code,line:rtc.line};
  }catch(e){rtc.line.close();throw e;}
}
export class Guest {
  constructor(line, onUpdate=()=>{}, onEnd=()=>{}){
    this.line=line;this.pending=new Map();
    this.ready=false;this.stopped=false;
    line.ended=()=>{
      this.stopped=true;
      for(const call of this.pending.values())call.reject(disconnected());
      this.pending.clear();
      if(!this.cache?.closed)onEnd();
    };
    line.receive=message=>{
      if(Array.isArray(message?.typing)&&this.cache?.room){
        this.cache.typing=message.typing;
        this.receivedAt=Date.now();
        onUpdate();return;
      }
      const {state,seq,error,resume}=message;
      if(state?.closed||state?.room?.joined===false){
        this.cache={closed:true};onUpdate();
      }else if(state?.room && (!this.cache || state.room.revision>=this.cache.room?.revision)){
        this.cache=state;this.receivedAt=Date.now();
        if(!seq)onUpdate();
      }
      const call=this.pending.get(seq);
      if(!call)return;
      if(resume)this.resume=resume;
      if(error)call.reject(Object.assign(new Error(error.message),{status:error.status,room:state?.room}));
      else call.resolve(state);
    };
  }
  async request(op,data){
    if(this.cache?.closed)return {closed:true};
    if(this.stopped)throw disconnected();
    if(!op&&this.cache){
      const view=structuredClone(this.cache);
      const elapsed=Math.max(0,Date.now()-this.receivedAt);
      view.typing=(view.typing||[]).map(t=>({...t,remainingMs:t.remainingMs-elapsed})).filter(t=>t.remainingMs>0);
      return view;
    }
    const seq=uuid();
    const reply=Promise.withResolvers ? Promise.withResolvers() : deferred();
    this.pending.set(seq,reply);
    const timer=setTimeout(()=>reply.reject(disconnected()),12000);
    try{
      this.line.send({seq,op,data,...(op==="join"?{resume:this.resume}:{})});
      return await reply.promise;
    }finally{clearTimeout(timer);this.pending.delete(seq);}
  }
}
function deferred(){
  let resolve,reject;
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
  return {resolve,reject,promise};
}
