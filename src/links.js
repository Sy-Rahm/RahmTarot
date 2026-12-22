import {openTunnel} from "./tunnel.js";
import {fingerprint,idOK,issue,fail} from "./room/authority.mjs";
import {servePeer} from "./room/rpc.js";
const randomUUID=()=>crypto.randomUUID(),validKey=k=>typeof k==="string"&&/^[A-Za-z0-9_-]{43}$/.test(k);
const denied=()=>fail(404,"입장할 수 없는 방이에요.");
export function connections(auth,bridge,signal){
 const hosts=new Map();
 const lookup=(token,id)=>{
  if(!idOK(id)||typeof token!=="string")return;
  const r=auth.rooms.get(id),a=r?.sessions.get(fingerprint(token));
  if(a&&a.key===r.room.reader&&a.until>auth.now())return r;
 };
 function disconnect(c,id,remote=true){
  const entry=c.peers.get(id);
  if(!entry)return;
  c.peers.delete(id);entry.closed=true;
  entry.line.ended?.();
  const ticket=c.tickets.get(entry.ticket);
  if(ticket&&ticket.owner===id&&!remote&&permitted(c,ticket.key)){
   ticket.owner=null;ticket.until=Date.now()+90000;
  }else{
   if(ticket)c.tickets.delete(entry.ticket);
   if(entry.channel)bridge.revoke(entry.channel);
  }
  if(remote&&!c.dead)entry.transport?.send({op:"end",peer:id});
  if(entry.transport!==c.tunnel&&![...c.peers.values()].some(p=>p.transport===entry.transport))entry.transport?.close();
 }
 function purge(c,all=false){
  for(const [k,t] of c.tickets){
   if(!all&&(t.owner!==null||t.until>Date.now()))continue;
   c.tickets.delete(k);
   if(t.owner===null)bridge.revoke(t.channel);
  }
 }
 function close(c){
  if(!c||c.dead)return;
  c.dead=true;c.key="";purge(c,true);
  if(hosts.get(c.id)===c)hosts.delete(c.id);
  for(const id of c.peers.keys())disconnect(c,id,false);
  for(const t of c.tunnels)t.close();
  c.token=null;
 }
 function revoke(c){
  if(!c||!c.key)return;
  c.key="";c.until=0;purge(c,true);
  const t=c.tunnel;c.tunnel=null;t?.send({op:"rotate",key:""});
  for(const [id,g] of c.peers)if(!g.peer.memberId)disconnect(c,id);
  if(t&&![...c.peers.values()].some(p=>p.transport===t))t.close();
  if(!c.peers.size)close(c);
 }
 function permitted(c,k){
  const r=lookup(c.token,c.id);
  return !c.dead&&c.lease&&k&&c.key===k&&c.until>Date.now()&&r&&!auth.paused(r);
 }
 function sweep(){
  for(const c of hosts.values()){
   const r=lookup(c.token,c.id);if(!r){close(c);continue}
   purge(c);
   if(c.key&&(Date.now()>=c.until||auth.paused(r)))revoke(c);
   for(const [id,g] of c.peers)if(g.peer.memberId&&!r.room.state.room.members.some(m=>m.id===g.peer.memberId))disconnect(c,id);
   if(!c.peers.size&&!c.key)close(c);
  }
 }
 function event(c,m,transport){
  if(c.dead)return;
  const id=m.peer;

  if(m.event!=="open"&&c.peers.get(id)?.transport!==transport)return;
  if(m.event==="end")return disconnect(c,id,false);
  if(m.event==="message")return c.peers.get(id)?.line.receive(m.data);
  if(m.event!=="open"||(!c.tunnels.has(transport)||!/^[a-f0-9]{32}$/.test(m.host))||!permitted(c,m.key)||c.peers.has(id)||c.peers.size>=16)return transport.send({op:"end",peer:id});
  const quota=auth.network("relay/"+c.id+"/"+m.host);
  const channel=randomUUID(),key=m.key;
  const line={send:data=>transport.send({op:"send",peer:id,data}),close:()=>disconnect(c,id)};
  const item={channel,line,transport};
  item.peer=servePeer(line,async(op,data)=>{
   if(item.closed||!lookup(c.token,c.id))return denied();
   if(op==="join"&&!permitted(c,key))return denied();
   let out,renew=false;
   if(op==="join"&&data.resume!==undefined){
    if(!validKey(data.resume))return denied();
    const k=fingerprint(data.resume),t=c.tickets.get(k);
    const r=lookup(c.token,c.id);
    if(!t||t.key!==key||t.until<=Date.now()||!r||r.blocked.get(quota)>auth.now())return denied();
    // Only possession of the guest-specific credential allows moving this channel.
    if(t.owner!==null){
     const old=c.peers.get(t.owner);
     if(!old||old.busy)fail(409,"잠시 후 다시 연결해 주세요.");
     old.ticket=null;old.channel=null;disconnect(c,t.owner);
    }
    c.tickets.delete(k);
    item.channel=t.channel;
    try{out=await bridge.run(c.token,{channel:item.channel,id:c.id,op:"view",data:{}},quota)}
    catch{bridge.revoke(item.channel);return denied()}
    renew=true;
   }else{
    if(op==="join"&&data.rejoin===true){renew=true;data={...data};delete data.rejoin}
    item.busy=true;
    try{out=await bridge.run(c.token,{channel:item.channel,id:c.id,op,data},quota)}
    finally{item.busy=false}
   }
   if(item.closed||c.dead||(op==="join"&&!permitted(c,key))){
    if(op==="join")bridge.revoke(item.channel);
    return denied()
   }
   if(renew&&out.room?.joined&&!out.room.me?.isReader){
    const resume=issue();item.ticket=fingerprint(resume);
    c.tickets.set(item.ticket,{key,channel:item.channel,owner:id,until:c.until});
    return {...out,resume};
   }
   return out;
  });
  c.peers.set(id,item);
 }
 function current(id){
  sweep();
  const c=hosts.get(id);
  return c&&c.key&&c.tunnel&&!c.tunnel.closed&&c.until>Date.now()?c:null
 }
 async function invite(token,id){
  const r=lookup(token,id);if(!r)denied();
  if(auth.paused(r))throw Error("먼저 새 입장을 허용해 주세요.");
  let c=current(id);if(c)return c;
  c=hosts.get(id);
  if(!c){
   c={id,token,tunnels:new Set(),tickets:new Map(),peers:new Map(),key:"",until:0,lease:true};
   hosts.set(id,c);
  }
  if(c.starting)throw Error("초대 링크를 만드는 중이에요.");
  c.starting=true;c.key=issue();const key=c.key;c.until=Date.now()+1800000;
  let conn;
  try{
   conn=await openTunnel(key,r.room.state.room.capacity||8,m=>event(c,m,conn),()=>{
    c.tunnels.delete(conn);
    if(c.tunnel===conn&&!c.dead){c.tunnel=null;revoke(c);signal("중계 연결이 끊겼어요. 게스트 초대에서 새 링크를 만들어 주세요.")}
   });
   if(conn.closed||!permitted(c,key)){conn.close();denied()}
   c.tunnels.add(conn);c.tunnel=conn;
   c.link='https://sy-rahm.github.io/RahmTarot/guest.html#W1.'+[conn.info.id,conn.info.pub,key,c.until,Number(Boolean(r.room.state.room.lock))].join('.');
   return c;
  }catch(e){if(c.key===key)revoke(c);throw e}
  finally{c.starting=false}
 }
 return {invite,current,sweep,cancel(id){revoke(hosts.get(id))},close(){for(const c of hosts.values())close(c)}};
}
