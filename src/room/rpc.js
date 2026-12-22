// Messages contain an action and payload only. Each line belongs to one invite.
const error=(message,status=400)=>Object.assign(Error(message),{status});
const disconnected=()=>error("연결이 종료되었습니다.\n리더에게 새 초대 링크를 요청해 주세요.",404);
const actions=new Set(["join","view","typing","chat","history","queue","withdraw","board","download","leave"]);
const validSeq=s=>typeof s==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
export function servePeer(line,call,ended=()=>{}){
  let joined=false,stopped=false,n=0,errors=0,chain=Promise.resolve(),start=0,requests=0;
  let memberId;
  const ttl=setTimeout(()=>line.close(),45000);
  line.ended=()=>{if(!stopped){stopped=true;clearTimeout(ttl);ended();}};
  function send(v){if(!stopped)try{line.send(v);}catch{line.close();}}
  line.receive=m=>{
    if(stopped)return;
    if(Date.now()-start>1000){requests=0;start=Date.now();}
    if(!m||!validSeq(m.seq)||!actions.has(m.op)||!m.data||typeof m.data!=="object"||Array.isArray(m.data)||
        Object.keys(m).some(k=>!["seq","op","data"].includes(k)) || ++n>8 || ++requests>24){line.close();return;}
    chain=chain.then(async()=>{
      if(stopped)return;
      const {seq,op,data}=m;
      if(joined===(op==="join"))return line.close();
      try{
        const state=await call(op,data);
        if(stopped)return;
        if(op==="join"){
          if(!state?.room?.joined||state.room.me.isReader)throw disconnected();
          joined=true;memberId=state.room.me.id;clearTimeout(ttl);
        }
        if(state?.room?.me?.isReader || state?.token) return line.close();
        send({seq,state});
        if(state.closed)line.close();
      }catch(e){
        const status=e.status||503;
        send({seq,error:{status,retryAfter:e.retryAfter,message:e.status?e.message:"리더가 응답하지 않아요."}});
        if(status===404||status>=500||(!joined&&++errors>=3))line.close();
      }
    }).catch(()=>line.close()).finally(()=>{n--;});
  };
  return {line,get memberId(){return memberId;}};
}
export class Visitor {
  constructor(line,ended=()=>{}){
    this.line=line;
    this.pending=new Map();this.closed=false;
    line.ended=()=>{
      if(this.closed)return;this.closed=true;
      for(const r of this.pending.values())r.reject(disconnected());
      this.pending.clear();ended();
    };
    line.receive=m=>{
      if(!m?.seq&&m?.chat){this.onChat?.(m.chat);return;}
      if(!m?.seq&&m?.nextRoute){this.onRoute?.(m.nextRoute);return;}
      const task=this.pending.get(m?.seq);
      if(!task)return;
      if(m.error)task.reject(Object.assign(error(m.error.message,m.error.status),{retryAfter:m.error.retryAfter}));
      else if(m.state?.room?.me?.isReader||m.state?.token)line.close();
      else task.resolve(m.state);
    };
  }
  async request(op,data={}){
    if(this.closed)throw disconnected();
    if(this.pending.size>=8)throw error("잠시 후 다시 시도해 주세요.",429);
    const seq=crypto.randomUUID();
    let time;
    try{
      return await new Promise((resolve,reject)=>{
        this.pending.set(seq,{resolve,reject});
        time=setTimeout(()=>{reject(disconnected());this.line.close();},12000);
        this.line.send({seq,op:op||"view",data:data||{}});
      });
    }finally{clearTimeout(time);this.pending.delete(seq);}
  }
}
