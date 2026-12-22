// Pilot ceiling in application units, not an invoice. A single SQLite DO per pilot.
export const CAP = Object.freeze({opens:5000,messages:600000,bytes:1073741824});
export const LIMITS = Object.freeze({rooms:3,guests:8,roomMs:12*3600000,inviteMs:30*60000,quietMs:45*60000,
  guestMsgs:150,hostMsgs:1400,guestBytes:1048576,hostBytes:48*1048576});
const block={opens:8,messages:128,bytes:1048576};
const zero=()=>({opens:0,messages:0,bytes:0});
const modes=['open','hold','drain','off'];
export function policy(used,mode="open"){
 const pct=Math.max(...Object.keys(CAP).map(k=>Math.floor(100*used[k]/CAP[k])));
 const level=pct>=100?'off':pct>=95?'drain':pct>=90?'hold':pct>=70?'warn':'open';
 const live=mode==='off'||level==='off'?'off':mode==='drain'||level==='drain'?'drain':mode==='hold'||level==='hold'?'hold':level;
 return {pct,level,live,canCreate:live==='open'||live==='warn',canJoin:!['off','drain'].includes(live),canSend:live!=='off'};
}
export class Meter{
 constructor(kv,clock=Date.now){this.kv=kv;this.clock=clock}
 load(){
  const day=Math.floor(this.clock()/86400000);
  if(day===this.day)return;
  const stored=this.kv.get("budget");
  this.day=day;this.mode=this.kv.get("mode")??'off';
  if(!modes.includes(this.mode))this.mode='off';
  if(stored&&stored.day>day)throw Error("clock");
  this.reserved=stored?.day===day?{...stored.units}:zero();
  if(!Object.keys(CAP).every(k=>Number.isSafeInteger(this.reserved[k])&&this.reserved[k]>=0&&this.reserved[k]<=CAP[k]))throw Error("budget");
  // On restart, unspent reservations count as spent. A crash never restores quota.
  this.used={...this.reserved};
 }
 change(mode){
  this.load();if(!modes.includes(mode))throw Error("mode");
  this.kv.put('mode',mode);this.mode=mode;
 }
 status(){
  this.load();
  return {reset:new Date((this.day+1)*86400000).toISOString(),mode:this.mode,...policy(this.used,this.mode),counted:{...this.used},reserved:{...this.reserved},cap:CAP};
 }
 // If a frame cannot fit, retire the small remainder and stop all relayed sockets.
 takeBody(bytes){
  if(!Number.isSafeInteger(bytes)||bytes<1)throw Error("input");
  this.load();
  const left=CAP.bytes-this.used.bytes;
  this.take({bytes:Math.min(bytes,left)});
  return bytes<left&&this.status().canSend;
 }
 take(cost){
  this.load();
  const spend={...this.used},reserve={...this.reserved};
  let write=false;
  for(const [k,n] of Object.entries(cost)){
   if(!Object.hasOwn(CAP,k)||!Number.isSafeInteger(n)||n<0)throw Error('input');
   if(spend[k]+n>CAP[k])return false;
   spend[k]+=n;
   if(spend[k]>reserve[k]){
    reserve[k]=Math.min(CAP[k],Math.ceil(spend[k]/block[k])*block[k]);write=true;
   }
  }
  if(write)this.kv.put("budget",{day:this.day,units:reserve});
  this.used=spend;this.reserved=reserve;return true;
 }
}
export function throttled(s,bytes,now){
 const minute=Math.floor(now/60000);
 if(s.minute!==minute){s.minute=minute;s.n=0;s.volume=0}
 s.n++;s.volume+=bytes;
 const host=s.role==="host";
 return s.n>(host?LIMITS.hostMsgs:LIMITS.guestMsgs)||s.volume>(host?LIMITS.hostBytes:LIMITS.guestBytes);
}
