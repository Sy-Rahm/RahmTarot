import {visibleMessage} from "./engine/chat.js";
import {Authority} from './room/authority.mjs';
import {createBridge} from './room/bridge.mjs';
import {connections} from './links.js';
import {issuingInvite} from './admission-text.js';
import {updateGate} from './gate.js';
import {selectRoomTab} from './room-tab.js';
import {panel,dismiss} from './dialog.js';
import {siteRoot} from "./paths.js";
export {siteRoot, cardArt, tableRoot} from "./paths.js";
const auth=new Authority(),bridge=createBridge(auth),net=auth.network('leader'),hub=connections(auth,bridge,notice);
let user=null,last=null,alive=false,tick,busy=false,channel,dialogId=0;
let sharedInvite=false,needsInvite=false;
const $=id=>document.getElementById(id);
function notice(text){
 const el=$('joined-notice');if(!el)return;
 el.textContent=text;el.hidden=false;clearTimeout(el.fade);el.fade=setTimeout(()=>el.hidden=true,6000);
}
function closeRoom(){
 if(!alive)return;alive=false;clearInterval(tick);if(channel){channel.postMessage({remove:user.room.id});channel.close()}hub.close();bridge.clear();auth.clear();
}
function exitDialog(){dialogId++;dismiss()}
function showInvite(c){
 if(!c?.link)return;
 sharedInvite=true;
 needsInvite=false;
 updateGate(last?.admission,needsInvite);
 const d=panel('게스트 초대',exitDialog);
 const exp=new Date(c.until).toLocaleTimeString('ko-KR',{hour:'numeric',minute:'2-digit'});
 d.note('초대 링크 유효 시간은 '+exp+'까지입니다.');
 const box=d.field("초대 링크","area",512);box.readOnly=true;box.value=c.link;box.onclick=()=>box.select();
 d.action('초대 취소',()=>{sharedInvite=false;hub.cancel(c.id);exitDialog();notice("초대를 취소했습니다. 기존 게스트의 접속은 유지됩니다.")});
 const copy=d.action('링크 복사',async()=>{
  if(c!==hub.current(c.id)){exitDialog();notice('초대 링크가 만료되었습니다. 링크를 재발급해 주세요.');return}
  try{await navigator.clipboard.writeText(box.value);copy.textContent='복사 완료'}
  catch{box.focus();box.select();d.status.textContent='선택된 링크를 복사하세요.'}
 },true);
 if(c.tunnel.info.stage==='warn')d.note('일일 중계 사용량 70% 이상',true);
}
async function invite(){
 if(busy||!alive)return;
 const id=user.room.id;
 const existing=hub.current(id);if(existing){showInvite(existing);return}
 if(last?.admission?.paused){panel('게스트 초대',exitDialog).note('먼저 방 관리에서 신규 입장을 허용해 주세요.');return}
 const seq=++dialogId;
 const d=panel("게스트 초대",exitDialog);
 d.status.textContent=issuingInvite;busy=true;
 try{
  const c=await hub.invite(user.token,id);
  if(seq===dialogId&&alive)showInvite(c);else if(alive)hub.cancel(id);
 }catch(e){if(seq===dialogId){d.status.textContent=e.message||'초대 링크 발급에 실패했습니다.'; d.action('다시 시도',invite,true)}}
 finally{busy=false}
}
export async function startRoom(){
 let payload;
 try{
  payload=JSON.parse(sessionStorage.getItem('rt.web.pending')||'null');
  sessionStorage.removeItem('rt.web.pending');
  if(!payload||payload.expires<Date.now()||payload.expires>Date.now()+61000)return;
  const {name,nickname,capacity,lock}=payload;
  const owner=auth.claim(auth.mint());
  user=await auth.create(owner.token,{name,nickname,capacity,actionId:crypto.randomUUID()},net);
  const id=user.room.id;
  if(lock){
   if(lock.format!=='pin4'||!/^[\da-f]{64}$/.test(lock.hash)||!/^[\da-f-]{36}$/.test(lock.salt))throw Error();
   auth.rooms.get(id).room.state.room.lock={format:'pin4',salt:lock.salt,hash:lock.hash};
  }
  const readerId=user.room.me.id;
  auth.rooms.get(id).room.onMessage=message=>{
    if(!alive)return;
    hub.broadcast(id,message);
    const chat=visibleMessage(message,readerId);
    if(chat && message.senderId!==readerId)
      window.dispatchEvent(new CustomEvent("rahm-chat",{detail:{id,member:readerId,chat}}));
  };
  alive=true;
  const b=$('remote-invite');b.hidden=false;b.onclick=invite;
  let previousCount;
  function announce(force=false){
   if(!alive||!channel)return;
   const info=auth.rooms.get(id)?.room.info();
   if(!info)return;
   const count=info.guestCount,reserved=count-info.onlineGuestCount;
   const stamp=count+"/"+reserved+"/"+info.capacity;
   if(!force&&stamp===previousCount)return;
   previousCount=stamp;
   channel.postMessage({tab:{uid:id,reader:true,name:lock?"비밀방":name,capacity:info.capacity,count,reserved}});
  }
  tick=setInterval(()=>{auth.sweep();hub.sweep();bridge.prune();announce();},2000);
  window.addEventListener('pagehide',closeRoom);
  window.addEventListener('pageshow',e=>{if(e.persisted&&!alive)location.replace(siteRoot)});
  window.addEventListener('beforeunload',e=>{if(alive){e.preventDefault();e.returnValue=true}});
  if(typeof BroadcastChannel==='function'){
   try{channel=new BroadcastChannel("rahm.guests.open.v3");
    channel.onmessage=({data})=>{
     if(data?.list)announce(true);
     if(typeof data?.focus==="string")selectRoomTab(data.focus===id);
    };
   }catch{}
  }
  return id;
 }catch{closeRoom()}
}
export async function dispatch(path,data){
 const m=/^room\/([a-f0-9-]{36})(?:\/([a-z-]+))?$/.exec(path);
 if(!alive||!m||m[1]!==user.room.id)throw Object.assign(Error('방이 닫혔어요.'),{status:404});
 const op=m[2]||'view';
 try{
  let v=await auth.run(m[1],op,user.token,data??{revision:last?.revision},net);
  if(v.closed){closeRoom();return v}
  if(v.same&&last)v={room:{...last,offlineGuestIds:v.offlineGuestIds,admission:v.admission},typing:v.typing};
  if(v.room?.joined&&(!last||last.revision<=v.room.revision)){
   if(last&&v.room.guestCount>last.guestCount)notice("게스트가 입장했어요.");
   last=v.room;
   if(last.admission?.paused&&sharedInvite){sharedInvite=false;needsInvite=true}
   updateGate(last.admission,needsInvite);
  }
  if(!['view','chat','history','typing'].includes(op))hub.sweep();
  return v;
 }catch(e){if(e.status===404&&!auth.rooms.has(m[1]))closeRoom();throw e}
}
