import {DurableObject} from 'cloudflare:workers';
import {Meter,LIMITS,throttled} from './policy.mjs';
const text=new TextEncoder();
// Each new connection receives a server-selected, unguessable room address.
const roomId=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const token=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x);
const same=(x,y)=>token(x)&&token(y)&&crypto.subtle.timingSafeEqual(text.encode(x),text.encode(y));
const fail=(n=403)=>new Response('Unavailable',{status:n,headers:{'cache-control':'no-store'}});
const ok=s=>s.readyState===1;
const send=(s,msg)=>{if(ok(s))s.send(JSON.stringify(msg))};
const end=(s,code=4000)=>{try{s.close(code,'closed')}catch{}};
const meta=s=>s.deserializeAttachment();
const maxPending=14;
const validData=x=>typeof x==='string'&&/^[A-Za-z0-9_.-]+$/.test(x);
const origin='https://sy-rahm.github.io';
export default {
 async fetch(request,env){
  const u=new URL(request.url),path=u.pathname;
  if(u.search||!token(env.HOST_SECRET)||!token(env.ADMIN_SECRET)||same(env.ADMIN_SECRET,env.HOST_SECRET))return fail(503);
  if(u.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(u.hostname))return fail();
  const headers=new Headers();
  if(path==="/ops"){
   if(request.method!=='POST'||request.headers.has("Origin")||!same(request.headers.get('Authorization')?.replace(/^Bearer /,''),env.ADMIN_SECRET))return fail();
   const cmd=request.headers.get('x-operation');
   if(!['status','open','hold','drain','off'].includes(cmd))return fail(400);
   headers.set('x-operation',cmd);
  }else{
   if(request.method!=='GET'||!['/room','/guest'].includes(path)||request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return fail(404);
   const supplied=request.headers.get("Origin");
   if(supplied!==origin)return fail();
   const source=request.headers.get('CF-Connecting-IP')||"dev";
   const secret=await crypto.subtle.importKey("raw",text.encode(env.HOST_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
   const binary=await crypto.subtle.sign("HMAC",secret,text.encode("peer/"+Math.floor(Date.now()/86400000)+"/"+source));
   headers.set('x-peer',Array.from(new Uint8Array(binary).slice(0,16),b=>b.toString(16).padStart(2,"0")).join(""));
  }
  const gate=env.GATE.getByName("pilot-1");
  // No request body, query, caller-provided identity, authorization header or raw address enters storage.
  if(path==="/ops")return gate.fetch("https://gate.internal/ops",{method:'POST',headers});
  const clean=new Request(request);
  clean.headers.set('x-peer',headers.get('x-peer'));
  clean.headers.delete('Authorization');clean.headers.delete("Cookie");
  return gate.fetch(clean);
 }
};
export class RahmGate extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.meter=new Meter(ctx.storage.kv)}
 sockets(){return this.ctx.getWebSockets().filter(ok)}
 dropAll(){for(const s of this.sockets())end(s,4008)}
 match(fn){return this.sockets().find(s=>fn(meta(s)))}
 async fetch(req){
  const path=new URL(req.url).pathname;
  if(path==='/ops'){
   const op=req.headers.get('x-operation');
   if(op!=='status')this.meter.change(op);
   if(!this.meter.status().canSend)this.dropAll();
   const roles=this.sockets().map(s=>meta(s).role);
   return Response.json({...this.meter.status(),version:'1.7.1',rooms:roles.filter(r=>r==='host').length,guests:roles.filter(r=>r==='guest').length},{headers:{'cache-control':'no-store'}});
  }
  if(path!=='/room'&&path!=='/guest')return fail(404);
  const host=path==='/room';
  if(!this.meter.take({opens:1}))return fail(429);
  const access=this.meter.status();
  if(!access.canSend){this.dropAll();return fail(429)}
  if(!host&&!access.canJoin)return fail(429);
  const all=this.sockets().map(meta), remote=req.headers.get("x-peer");
  if(all.filter(a=>a.role==='pending').length>=maxPending||all.filter(a=>a.role==='pending'&&a.net===remote).length>=4)return fail(429);
  const [client,server]=Object.values(new WebSocketPair());
  this.ctx.acceptWebSocket(server);
  const now=Date.now();
  server.serializeAttachment({role:"pending",host,net:remote,last:now,until:now+12000});
  if(!await this.ctx.storage.getAlarm())await this.ctx.storage.setAlarm(now+15000);
  return new Response(null,{status:101,webSocket:client});
 }
 async webSocketMessage(s,raw){
  try{await this.handle(s,raw)}catch{end(s,4003)}
 }
 async handle(s,raw){
  const p=meta(s),now=Date.now();
  if(!this.meter.take({messages:1})||!this.meter.status().canSend){this.dropAll();return}
  if(now>=p.until||now-p.last>LIMITS.quietMs||typeof raw!=='string'||raw.length>(p.role==='host'?4500000:p.role==='guest'?40000:512)||throttled(p,raw.length,now))return end(s,4009);
  p.last=now;
  const m=JSON.parse(raw);
  if(!m||typeof m!=='object')return end(s);
  const st=this.meter.status();
  if(p.role==='pending'){
   const all=this.sockets().map(meta);
   if(p.host){
    if(m.op!=='host'||Object.keys(m).length!==2||!Number.isInteger(m.seats)||m.seats<1||m.seats>LIMITS.guests)return end(s,4003);
    if(!st.canCreate)return end(s,4008);
    if(all.filter(a=>a.role==='host').length>=LIMITS.rooms)return end(s,4005);
    const id=roomId();
    if(all.some(a=>a.id===id))return end(s,4003);
    s.serializeAttachment({role:'host',ref:crypto.randomUUID(),id,seats:m.seats,admit:now+LIMITS.inviteMs,until:now+LIMITS.roomMs,last:now});
    send(s,{op:"ready",id,stage:st.live});return;
   }
   if(!token(m.id)||Object.keys(m).length!==1)return end(s,4003);
   if(!st.canJoin)return end(s,4008);
   const host=this.match(a=>a.role==='host'&&a.id===m.id&&a.admit>now&&a.until>now);
   if(!host)return end(s,4004);
   const h=meta(host);
   const members=all.filter(a=>a.role==='guest'&&a.ref===h.ref);
   if(members.length>=h.seats)return end(s,4005);
   const peer=crypto.randomUUID();
   s.serializeAttachment({role:'guest',ref:h.ref,peer,until:h.until,last:now});
   send(host,{op:'peer',peer,net:p.net});return;
  }
  s.serializeAttachment(p);
  const host=p.role==='host';
  if(host&&m.op==='lock'){p.admit=0;s.serializeAttachment(p);return}
  const other=host?this.match(a=>a.role==='guest'&&a.ref===p.ref&&a.peer===m.peer):this.match(a=>a.role==='host'&&a.ref===p.ref);
  if(!other){if(!host)end(s,4004);return}
  if(host&&m.op==='end'){end(other);return}
  if(m.op!=="data"||!validData(m.body))return end(s,4003);
  if(!this.meter.takeBody(m.body.length)){this.dropAll();return}
  send(other,host?{op:'data',body:m.body}:{op:'data',peer:p.peer,body:m.body});
 }
 webSocketClose(s){
  const p=meta(s);if(!p||p.role==="pending")return;
  for(const other of this.sockets()){
   const a=meta(other);if(a.ref!==p.ref)continue;
   if(p.role==='host'&&a.role==='guest')end(other,4004);
   if(p.role==='guest'&&a.role==='host')send(other,{op:"end",peer:p.peer});
  }
 }
 webSocketError(s){this.webSocketClose(s);end(s)}
 async alarm(){
  const now=Date.now(),socks=this.sockets();
  for(const s of socks){
   const a=meta(s);
   if(a.until<=now||now-a.last>LIMITS.quietMs||(a.role==='host'&&a.admit<=now&&!socks.some(x=>meta(x).role==='guest'&&meta(x).ref===a.ref)))end(s,4004);
  }
  if(this.sockets().length)await this.ctx.storage.setAlarm(now+30000);
 }
}
