import {admissionAutoPaused,admissionPaused,removeGuestDenied} from "../admission-text.js";
import {randomBytes,randomUUID,createHash} from "../cryptobridge.js";
import {Room,createRoom} from "../engine/room.js";
import {TableError} from "../engine/table.js";

export const issue = () => randomBytes(32).toString("base64url");
export const fingerprint = s => createHash("sha256").update(s).digest("hex");
export const idOK = s => typeof s==="string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(s);
const tokenOK = s => typeof s==="string" && /^[A-Za-z0-9_-]{43}$/.test(s);
export const fail = (status,message) => {throw new TableError(status,message);};
const denied = op => fail(403,op==="remove-guest" ? removeGuestDenied : "이 작업을 실행할 권한이 없어요.");
const gone = () => fail(404,"방이 닫혔거나 입장 권한이 만료됐어요.");
const throttle = () => fail(429,"잠시 후 다시 시도해 주세요.");
const ops=new Set(["view","join","gate","capacity","download","chat","history","leave","remove-guest","queue","withdraw","start-reader","next","visibility","edit-question","finish","reversals","highlight","lock","board","close","typing"]);
const readerOps=new Set(["gate","capacity","remove-guest","start-reader","next","visibility","edit-question","finish","reversals","highlight","lock","close"]);
const idle=45*60_000;
const life=12*3600_000;
export class Quota {
  constructor(now=Date.now){this.now=now;this.entries=new Map();}
  blocked(key,limit){
    const e=this.entries.get(key);
    return !!e&&e.until>this.now()&&e.n>=limit;
  }
  take(key,n,period){
    const time=this.now();
    let e=this.entries.get(key);
    if(!e||e.until<=time){
      if(this.entries.size>=8192){this.sweep();if(this.entries.size>=8192)throttle();}
      e={n:0,until:time+period};
      this.entries.set(key,e);
    }
    if(++e.n>n){
      const error=new TableError(429,"잠시 후 다시 시도해 주세요.");
      error.retryAfter=Math.max(1,e.until-time);
      throw error;
    }
  }
  sweep(){for(const [k,v] of this.entries)if(v.until<=this.now())this.entries.delete(k);}
}
function label(value,length){
  if(typeof value!=="string"||!value.trim()||value.length>length||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(value))fail(400,"이름을 확인해 주세요.");
  return value.trim();
}
function guardData(x,depth=0){
  if(!x||typeof x!=="object")return;
  if(depth>6 || Object.keys(x).length>100)fail(400,"잘못된 요청이에요.");
  for(const k of Object.keys(x)){
    if(["__proto__","constructor","prototype","readerKey","isReader","role","memberKey","session","actor","key"].includes(k))fail(400,"허용되지 않는 요청 항목이에요.");
    guardData(x[k],depth+1);
  }
}
export function safeRow(m){
  if(!m||!idOK(m.id)||!Number.isInteger(m.guestCount)||m.guestCount<0||m.guestCount>8)fail(400,"방 정보를 확인해 주세요.");
  const capacity=m.capacity===undefined?8:m.capacity;
  if(!Number.isInteger(capacity)||capacity<1||capacity>8||m.guestCount>capacity)fail(400,"정원을 확인해 주세요.");
  return {id:m.id,name:label(m.name,48),guestCount:m.guestCount,capacity,locked:m.locked===true,
    paused:m.paused===true,canJoin:m.canJoin===true&&!m.paused&&m.guestCount<capacity};
}
export class Authority {
  constructor({now=Date.now}={}){
    this.now=now;this.quota=new Quota(now);this.rooms=new Map();this.owners=new Map();
    this.claims=new Map();this.operations=0;this.salt=issue();this.creating=0;
  }
  network(ip){return fingerprint(this.salt+ip);}
  mint(){
    const ticket=issue();
    this.claims.clear();
    this.claims.set(fingerprint(ticket),this.now()+90000);
    return ticket;
  }
  claim(ticket){
    if(!tokenOK(ticket))denied();
    const key=fingerprint(ticket),until=this.claims.get(key);
    if(!until||until<=this.now())denied();
    this.claims.delete(key);
    if(this.owners.size>=32)this.owners.delete(this.owners.keys().next().value);
    const token=issue();
    this.owners.set(fingerprint(token),this.now()+life);
    return {token};
  }
  owner(token){return tokenOK(token)&&this.owners.get(fingerprint(token))>this.now();}
  restore(token,id,net){
    if(!this.owner(token))denied();
    this.sweep();
    const rec=this.rooms.get(id);
    if(!rec)gone();
    if(rec.queued)fail(409,"방 상태가 바뀌고 있어요. 잠시 후 다시 시도해 주세요.");
    delete rec.localInvite;
    for(const [k,a] of rec.sessions)if(a.key===rec.room.reader)rec.sessions.delete(k);
    rec.last=this.now();
    return this.grant(rec,rec.room.reader,net);
  }
  rows(){
    this.sweep();
    return [...this.rooms.values()].map(rec=>safeRow({...rec.room.info(),paused:this.paused(rec)}));
  }
  admissionReason(rec){
    return rec.closedGate ? admissionPaused : rec.autoUntil>this.now() ? admissionAutoPaused : "";
  }
  paused(rec){return !!this.admissionReason(rec);}
  checkAdmission(rec){
    const reason=this.admissionReason(rec);
    if(reason)fail(423,reason);
  }
  grant(rec,key,net){
    const token=issue(),now=this.now();
    const actor={key,net,last:now,until:now+life};
    rec.sessions.set(fingerprint(token),actor);
    rec.room.online.add(key);
    return {token,...this.view(rec,key)};
  }
  view(rec,key){
    const value=rec.room.snapshot(key);
    if(key===rec.room.reader)value.room.admission={pin:Boolean(rec.room.state.room.lock),paused:this.paused(rec),automatic:rec.autoUntil>this.now(),blocked:rec.blocked.size};
    return value;
  }
  async create(token,data,net){
    if(!this.owner(token))denied();
    guardData(data);
    this.quota.take("create",10,60_000);
    if(this.rooms.size+this.creating>=12)fail(409,"열려 있는 방을 먼저 종료해 주세요.");
    this.creating++;
    try{
      const room=new Room(await createRoom({name:label(data.name,48),nickname:label(data.nickname,22),password:data.password,capacity:data.capacity}));
      const rec={room,created:this.now(),last:this.now(),sessions:new Map(),blocked:new Map(),fails:[],autoUntil:0,
        closedGate:false,pending:Promise.resolve(),queued:0,recent:new Map()};
      this.rooms.set(room.id,rec);
      return this.grant(rec,room.reader,net);
    }finally{this.creating--;}
  }
  expireMember(rec,hash,user){
    rec.sessions.delete(hash);rec.room.online.delete(user.key);
    rec.room.typing.delete(user.key);
    if(user.key===rec.room.reader){this.destroy(rec);return;}
    // A temporary disconnect keeps the session. Only its final expiry frees the seat.
    rec.room.releaseSeat(user.key);
  }
  destroy(rec){
    this.rooms.delete(rec.room.id);rec.sessions.clear();rec.room.online.clear();rec.room.typing.clear();
    rec.recent.clear();rec.blocked.clear();rec.room.state.closed=true;rec.room.state.room=null;
  }
  sweep(){
    const now=this.now();this.quota.sweep();
    for(const m of [this.owners,this.claims])for(const [k,t] of m)if(t<=now)m.delete(k);
    for(const rec of this.rooms.values()){
      if(rec.queued)continue;
      if(now-rec.created>=life||now-rec.last>=idle){this.destroy(rec);continue;}
      for(const [k,u] of rec.sessions){
        if(now>=u.until||now-u.last>=idle)this.expireMember(rec,k,u);
        else if(now-u.last>40_000)rec.room.online.delete(u.key);
      }
      for(const [k,t] of rec.blocked)if(t<=now)rec.blocked.delete(k);
    }
  }
  clear(){for(const rec of this.rooms.values())this.destroy(rec);this.claims.clear();this.owners.clear();this.quota.entries.clear();}
  async run(id,op,token,d,net,checkInvite){
    if(!ops.has(op)||!idOK(id))gone();
    const rec=this.rooms.get(id);if(!rec)gone();
    if(!d||typeof d!=="object"||Array.isArray(d))fail(400,"잘못된 요청이에요.");
    guardData(d);
    if(op!=="view"&&op!=="history"&&!idOK(d.actionId))fail(400,"요청 번호를 확인해 주세요.");
    if(op!=="join"&&(!tokenOK(token)||!rec.sessions.has(fingerprint(token))))gone();
    if(rec.queued>=24)throttle();
    // Gate checks, joins and revocation run in one ordered queue, including asynchronous PIN checks.
    rec.queued++;
    const task=rec.pending.then(()=>{if(op==="join")checkInvite?.();return this.apply(rec,op,token,d,net);});
    rec.pending=task.catch(()=>{});
    try{return await task;}finally{rec.queued--;}
  }
  async apply(rec,op,token,d,net){
    const room=rec.room,now=this.now();
    if(!this.rooms.has(room.id))gone();
    if(now-rec.created>=life||now-rec.last>=idle){this.destroy(rec);gone();}
    if(op==="join"){
      this.checkAdmission(rec);
      if(rec.blocked.get(net)>now)fail(403,"잠시 입장이 제한된 네트워크예요.");
      this.quota.take("join/"+net+"/"+room.id,18,60_000);
      if(room.state.room.lock){
        if(this.quota.blocked("pin/"+net+"/"+room.id,6))throttle();
        this.quota.take("room-pin/"+room.id,40,60_000);
      }
      const key=randomUUID();
      try{
        await room.run(key,"join",{actionId:d.actionId,nickname:label(d.nickname,22),password:d.password});
      }catch(e){
        if(e.status===403&&room.state.room.lock){
          this.quota.take("pin/"+net+"/"+room.id,6,60_000);
          rec.fails=rec.fails.filter(t=>now-t<60000);rec.fails.push(now);
          if(rec.fails.length>=10){
            delete rec.localInvite;rec.autoUntil=now+60000;rec.fails=[];
            fail(e.status,admissionAutoPaused);
          }
        }
        throw e;
      }
      if(!this.rooms.has(room.id))gone();
      return this.grant(rec,key,net);
    }
    const sid=fingerprint(token),actor=rec.sessions.get(sid);
    if(!actor||!room.has(actor.key))gone();
    if(now>=actor.until||now-actor.last>=idle){this.expireMember(rec,sid,actor);gone();}
    const key=actor.key,reader=key===room.reader;
    if(readerOps.has(op)&&!reader)denied(op);
    this.quota.take("tick/"+sid,20,1000);this.quota.take("minute/"+sid,360,60_000);
    actor.last=now;room.online.add(key);if(reader)rec.last=now;
    if(op==="view"){
      const v=this.view(rec,key);
      if(d.revision===v.room.revision)return {same:true,typing:v.typing,offlineGuestIds:v.room.offlineGuestIds,admission:v.room.admission};
      return v;
    }
    if(op==="history"){
      this.quota.take("history/"+sid,10,3000);
      return room.history(key,d.before);
    }
    const uid=sid+d.actionId,stamp=fingerprint(op+JSON.stringify(d));
    if(rec.recent.has(uid)){
      if(rec.recent.get(uid)!==stamp)fail(409,"이미 사용한 요청 번호예요.");
      if(op==="chat"&&d.instant)return room.receipt(key,d.actionId);
      return this.view(rec,key);
    }
    if(op==="chat"){this.quota.take("chat/"+sid,10,3000);this.quota.take("chatM/"+sid,60,60000);}
    let result;
    if(op==="gate"){
      if(typeof d.paused!=="boolean")fail(400,"입장 설정을 확인해 주세요.");
      if(d.paused)delete rec.localInvite;
      rec.closedGate=d.paused;rec.autoUntil=0;rec.fails=[];
    }else{
      const target=op==="remove-guest"?room.state.room.members.find(m=>m.id===d.memberId):null;
      result=await room.run(key,op,d);
      if(op==="close"){this.destroy(rec);return {closed:true};}
      if(op==="leave"||target){
        const victim=target?.key??key;
        for(const [hash,u] of rec.sessions)if(u.key===victim){
          if(target)rec.blocked.set(u.net,now+120_000);
          rec.sessions.delete(hash);
        }
        room.online.delete(victim);room.typing.delete(victim);
        if(op==="leave")return {closed:true};
      }
      if(op==="typing")return result;
    }
    this.operations++;
    rec.recent.set(uid,stamp);
    if(rec.recent.size>512)rec.recent.delete(rec.recent.keys().next().value);
    if(op==="chat"&&d.instant)return result;
    return this.view(rec,key);
  }
}
