// Only the authenticated local reader may open a transport for a guest.
// The remote peer never supplies a route, room, role, session key or channel id.
import {fingerprint,idOK,fail} from "./authority.mjs";
import {removeGuestDenied} from "../admission-text.js";
const actions=new Set(["join","view","typing","chat","history","queue","withdraw","board","download","leave"]);
export function createBridge(auth){
  const channels=new Map();
  function prune(){
    for(const [channel,item] of channels){
      const rec=auth.rooms.get(item.id);
      if(!rec?.sessions.has(item.reader)||(!item.busy&&!rec.sessions.has(fingerprint(item.token))))channels.delete(channel);
    }
  }
  async function run(readerToken,msg,verifiedNetwork=null){
    const {id,channel,op,data}=msg;
    if(!idOK(id)||!idOK(channel)||typeof readerToken!=="string")fail(403,"리더 인증이 필요해요.");
    auth.sweep();prune();
    const rec=auth.rooms.get(id),reader=fingerprint(readerToken),owner=rec?.sessions.get(reader);
    if(!owner||owner.key!==rec.room.reader||auth.now()>=owner.until)fail(404,"리더의 연결이 종료됐어요.");
    if(!actions.has(op))fail(403,op==="remove-guest" ? removeGuestDenied : "게스트에게 허용되지 않은 작업이에요.");
    let item=channels.get(channel);
    if(op==="join"){
      if(item||channels.size>=128)fail(409,"이미 사용한 연결이에요.");
      item={id,reader,token:"",busy:true};
      channels.set(channel,item);
    }else if(!item||item.id!==id||item.reader!==reader||item.busy||!item.token)fail(404,"게스트의 연결이 종료됐어요.");
    try{
      item.busy=true;
      const result=await auth.run(id,op,item.token,data,verifiedNetwork??auth.network("channel/"+channel));
      if(!rec.sessions.has(reader))fail(404,"리더의 연결이 종료됐어요.");
      if(op==="join"){
        const guest=result.token;
        if(!guest||!rec.sessions.has(fingerprint(guest))||result.room?.me?.isReader)fail(403,"입장할 수 없어요.");
        item.token=guest;
      }
      // Return only the guest's projection. Never pass the session token.
      if(op==="history")return {history:result.history};
      if(op==="chat"&&result.chat)return {chat:result.chat};
      const {room,closed,typing,offlineGuestIds,same}=result;
      if(room?.me?.isReader)fail(403,"게스트 권한을 확인해 주세요.");
      return {room,closed,typing,offlineGuestIds,same};
    }finally{
      item.busy=false;
      if(!item.token||!rec.sessions.has(fingerprint(item.token)))channels.delete(channel);
    }
  }
  function revoke(channel){
    const item=channels.get(channel);if(!item)return;
    const rec=auth.rooms.get(item.id),hash=fingerprint(item.token),actor=rec?.sessions.get(hash);
    if(actor&&actor.key!==rec.room.reader)auth.expireMember(rec,hash,actor);
    if(!item.busy)channels.delete(channel);
  }
  function offline(channel){
    const item=channels.get(channel);
    if(!item)return;
    const rec=auth.rooms.get(item.id),actor=rec?.sessions.get(fingerprint(item.token));
    if(actor && actor.key!==rec.room.reader){
      rec.room.online.delete(actor.key);
      rec.room.typing.delete(actor.key);
    }
  }
  function detach(token,{id,channel}){
    const c=channels.get(channel);
    if(!c||typeof token!=="string"||c.id!==id||c.reader!==fingerprint(token))fail(403,"연결을 확인해 주세요.");
    revoke(channel);
  }
  return {run,prune,revoke,offline,detach,clear:()=>channels.clear()};
}
