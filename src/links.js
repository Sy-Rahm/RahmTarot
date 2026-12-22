import {visibleMessage} from "./engine/chat.js";
import {admissionDenied, issuingInvite} from "./admission-text.js";
import {openTunnel} from "./tunnel.js";
import {fingerprint,idOK,issue,fail} from "./room/authority.mjs";
import {servePeer} from "./room/rpc.js";
import {seatGrace} from "./seat.js";

const lifetime=30*60_000;
const validKey=s=>typeof s==="string"&&/^[A-Za-z0-9_-]{43}$/.test(s);
const denied=()=>fail(404,admissionDenied);

// An invitation accepts new members for 30 minutes. The right to resume an
// existing seat belongs to a single-use ticket, not a nickname or invitation.
export function connections(auth,bridge,signal,dial=openTunnel){
 const hosts=new Map();
 const lookup=(token,id)=>{
  if(!idOK(id)||typeof token!=="string")return;
  const r=auth.rooms.get(id),a=r?.sessions.get(fingerprint(token));
  if(a&&a.key===r.room.reader&&a.until>auth.now())return r;
 };
 const fresh=(c,route)=>!c.dead&&c.published===route&&route.until>auth.now()&&!auth.paused(c.record);
 function disconnect(c,id,remote=true){
  const entry=c.peers.get(id);
  if(!entry)return;
  c.peers.delete(id);entry.closed=true;
  entry.line.ended?.();
  const ticket=c.tickets.get(entry.ticket);
  if(ticket&&ticket.owner===id&&!remote&&!c.dead){
   ticket.owner=null;ticket.until=auth.now()+seatGrace;
   bridge.offline(ticket.channel);
  }else{
   if(ticket)c.tickets.delete(entry.ticket);
   if(entry.channel)bridge.revoke(entry.channel);
  }
  if(remote&&!c.dead)entry.route.tunnel.send({op:"end",peer:id});
 }
 function purge(c){
  for(const [k,t] of c.tickets){
   if(t.owner!==null)continue;
   if(t.until>auth.now()&&c.record.room.state.room?.members.some(m=>m.id===t.member))continue;
   c.tickets.delete(k);
   bridge.revoke(t.channel);
  }
 }
 function close(c){
  if(!c||c.dead)return;
  c.dead=true;
  hosts.delete(c.id);
  for(const id of c.peers.keys())disconnect(c,id,false);
  for(const t of c.tickets.values())bridge.revoke(t.channel);
  c.tickets.clear();
  for(const route of c.routes)route.tunnel.close();
  c.routes.clear();
 }
 function revoke(c){
  if(!c?.published)return;
  const route=c.published;
  c.published=null;
  // Keep established guests and their reserved seats. Fresh joins on this
  // transport are refused even when the relay still has time left.
  for(const [id,g] of c.peers)if(g.route===route&&!g.peer.memberId&&!g.ticket)disconnect(c,id);
 }
 function sweep(){
  for(const c of hosts.values()){
   const r=lookup(c.token,c.id);
   if(!r){close(c);continue}
   purge(c);
   if(c.published&&!fresh(c,c.published))revoke(c);
   for(const [id,g] of c.peers){
    if(g.peer.memberId&&!r.room.state.room.members.some(m=>m.id===g.peer.memberId))disconnect(c,id);
   }
   if(!c.starting&&!c.published&&!c.tickets.size&&!c.peers.size){close(c);continue}
   for(const route of c.routes){
    if(route===c.published||route===c.latest||[...c.peers.values()].some(p=>p.route===route))continue;
    route.tunnel.close();
   }
   // The deployed relay closes admission on each transport after 30 min.
   // Pass a replacement privately to authenticated guests before then. Keep
   // their current socket alive if the relay is at its operating limit.
   if(!c.starting&&c.tickets.size&&c.latest&&c.latest.until-auth.now()<seatGrace&&
      auth.now()>=c.nextAttempt&&[...c.peers.values()].some(p=>p.ticket)){
    c.nextAttempt=auth.now()+30000;
    openRoute(c,false).catch(()=>{});
   }
  }
 }
 function event(c,m,route){
  if(c.dead)return;
  const id=m.peer;
  if(m.event!=="open"&&c.peers.get(id)?.route!==route)return;
  if(m.event==="end")return disconnect(c,id,false);
  if(m.event==="message")return c.peers.get(id)?.line.receive(m.data);
  if(m.event!=="open"||!c.routes.has(route)||!/^[a-f0-9]{32}$/.test(m.host)||
     c.peers.has(id)||c.peers.size>=16)return route.tunnel.send({op:"end",peer:id});
  const quota=auth.network("relay/"+c.id+"/"+m.host);
  const line={send:data=>route.tunnel.send({op:"send",peer:id,data}),close:()=>disconnect(c,id)};
  const item={channel:crypto.randomUUID(),line,route};
  item.peer=servePeer(line,async(op,data)=>{
   if(item.closed||!lookup(c.token,c.id))return denied();
   let out,renew=false;
   item.busy=true;
   try{
    if(op==="join"&&data.resume!==undefined){
     if(!validKey(data.resume))return denied();
     const k=fingerprint(data.resume),t=c.tickets.get(k);
     if(!t||t.until<=auth.now()||c.record.blocked.get(quota)>auth.now())return denied();
     if(t.owner!==null){
      const old=c.peers.get(t.owner);
      // A handover must use the new transport. A duplicate tab cannot evict
      // an active guest by reusing a copied session on the same transport.
      if(!old||old.busy||old.route===route||route!==c.latest)fail(409,"잠시 후 다시 연결해 주세요.");
      old.ticket=null;old.channel=null;disconnect(c,t.owner);
     }
     c.tickets.delete(k);
     item.channel=t.channel;
     try{
      out=await bridge.run(c.token,{channel:item.channel,id:c.id,op:"view",data:{}},quota);
      if(out.room?.me?.id!==t.member||out.room.me.isReader)return denied();
      // A scheduled tunnel handover still has a live owner and is silent.
      if(t.owner===null)await c.record.room.resumed(t.member);
     }catch(e){bridge.revoke(item.channel);throw e}
     renew=true;
    }else{
     if(op==="join"){
      purge(c);
      if(m.resumeOnly)return denied();
      auth.checkAdmission(c.record);
      if(!fresh(c,route))return denied();
      if(data.rejoin===true){renew=true;data={...data};delete data.rejoin}
     }
     out=await bridge.run(c.token,{channel:item.channel,id:c.id,op,data},quota);
     if(op==="join"&&!fresh(c,route)){bridge.revoke(item.channel);return denied()}
    }
   }finally{item.busy=false}
   if(item.closed||c.dead){
    if(op==="join")bridge.revoke(item.channel);
    return denied();
   }
   if(renew&&out.room?.joined&&!out.room.me?.isReader){
    const resume=issue();item.ticket=fingerprint(resume);
    c.tickets.set(item.ticket,{member:out.room.me.id,channel:item.channel,owner:id,until:Infinity});
    out={...out,resume};
   }
   if(item.ticket&&c.latest&&route!==c.latest&&!out.closed){
    out={...out,nextRoute:c.latest.access};
   }
   return out;
  });
  c.peers.set(id,item);
 }
 async function openRoute(c,publish){
  const route={until:auth.now()+lifetime},key=issue(),resumeKey=issue();
  c.starting=true;
  try{
   // Transport seats are fixed for the lifetime of an invite. The reader
   // enforces the adjustable room capacity, including disconnected seats.
   const tunnel=await dial(key,8,m=>event(c,m,route),()=>{
    c.routes.delete(route);
    if(c.dead)return;
    if(c.published===route)c.published=null;
    if(c.latest===route){
     c.latest=null;
     signal("중계 연결이 끊겼습니다. [게스트 초대]에서 링크를 재발급해 주세요.");
    }
   },resumeKey);
   if(tunnel.closed||c.dead||!lookup(c.token,c.id)||(publish&&auth.paused(c.record))){tunnel.close();denied()}
   route.tunnel=tunnel;
   const {id,pub}=tunnel.info,locked=!!c.record.room.state.room.lock;
   route.access={relay:{id,pub},key:resumeKey,until:route.until,locked};
   c.routes.add(route);c.latest=route;
   // Background tabs may have suspended polling. Send only over an existing
   // authenticated channel; retries can also pick this up from a view reply.
   for(const guest of c.peers.values()){
    if(guest.ticket&&guest.peer.memberId)guest.line.send({nextRoute:route.access});
   }
   if(publish){
    route.link='https://sy-rahm.github.io/RahmTarot/guest.html#W1.'+[id,pub,key,route.until,Number(locked)].join('.');
    route.id=c.id;
    c.published=route;
   }
   return route;
  }finally{c.starting=false}
 }
 // Use the existing authenticated line for each recipient. Apply the audience
 // check before handing any text to the transport, including on seat handover.
 function broadcast(id,message){
  const c=hosts.get(id);
  if(!c || c.dead || !lookup(c.token,id))return;
  for(const item of c.peers.values()){
   const member=item.peer.memberId;
   if(!member || item.closed || member===message.senderId ||
       !c.record.room.state.room.members.some(m=>m.id===member))continue;
   const chat=visibleMessage(message,member);
   if(chat)item.line.send({chat});
  }
 }
 function current(id){
  sweep();
  return hosts.get(id)?.published||null;
 }
 async function invite(token,id){
  const r=lookup(token,id);if(!r)denied();
  if(auth.paused(r))throw Error("먼저 신규 입장을 허용해 주세요.");
  const existing=current(id);if(existing)return existing;
  let c=hosts.get(id);
  if(!c){
   c={id,token,record:r,routes:new Set(),tickets:new Map(),peers:new Map(),nextAttempt:0};
   hosts.set(id,c);
  }
  if(c.starting)throw Error(issuingInvite);
  return openRoute(c,true);
 }
 return {invite,current,sweep,broadcast,cancel(id){revoke(hosts.get(id));sweep()},close(){for(const c of hosts.values())close(c)}};
}
