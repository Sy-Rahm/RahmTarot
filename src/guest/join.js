import {inviteExpired} from "../admission-text.js";
import {limitViews} from "../relay/views.js";
import {trackRoom} from "./rooms.js";
import {bindRoom,siteRoot} from "./transport.js";
import {panel,dismiss} from "../dialog.js";
import {Visitor} from "../room/rpc.js";
import {parseLink} from "../guest-link.js";
import {resilient,recover} from "./reconnect.js";
import {connect} from "../guest-io.js";
export const getRoomId = () => crypto.randomUUID();
let fragment=location.hash.slice(1);
if(location.hash)history.replaceState(null,"",location.pathname);
let pending,session,restoring,joined=false,ended=false;
const restoreKey="rt.guest.recovery";
function takeSeat(){
 try{
  const value=sessionStorage.getItem(restoreKey);
  sessionStorage.removeItem(restoreKey);
  if(!value||fragment||!history.state?.guestTab)return;
  const saved=JSON.parse(value);
  if(saved.tab===history.state.guestTab&&saved.expires>Date.now()&&saved.proof&&saved.route?.relay?.id)return saved;
 }catch{} // A browser without session storage can still use a normal invite.
}
function remember(){
 // Leave nothing in storage while the tab is in use. No PIN, question,
 // nickname, cards or chat history is part of the short-lived checkpoint.
 const seat=session?.checkpoint()||restoring;
 if(!seat||!history.state?.guestTab)return;
 try{sessionStorage.setItem(restoreKey,JSON.stringify({...seat,tab:history.state.guestTab}))}catch{}
}
function disconnect(){ended=true;pending?.abort();fragment=""}
function exit(){disconnect();location.replace(siteRoot)}
function fail(reason){
 restoring=null;disconnect();
 const d=panel("게스트 입장",exit,"닫기");
 d.note(reason,true);d.action("로비로",exit,true);
}
window.addEventListener("pagehide",()=>{remember();disconnect()});
window.addEventListener("pageshow",e=>{if(e.persisted)exit()});
export async function joinTable(id){
 return new Promise(resolve=>{
  const saved=takeSeat();
  const status=document.createElement("div");
  status.setAttribute("role","status");status.className="reconnecting";status.hidden=true;document.body.append(status);
  const notify=text=>{status.textContent=text;status.hidden=!text};
  function attach(visitor,reply,route){
   if(ended){visitor.line.close();return}
   if(!reply.room?.joined||reply.room.me?.isReader||!reply.room.id)return fail("입장 권한을 확인하지 못했어요.");
   restoring=null;joined=true;visitor.roomId=reply.room.id;
   history.replaceState({guestTab:crypto.randomUUID()},"",location.pathname);
   session=resilient(visitor,reply,route,pending.signal,connect,fail,notify);
   session.onChat=chat=>{
    if(!ended)window.dispatchEvent(new CustomEvent("rahm-chat",{detail:{id:reply.room.id,member:reply.room.me.id,chat}}));
   };
   limitViews(session,reply.room);
   document.title=document.querySelector("title").dataset.joined;
   trackRoom(session,reply.room,route.locked);
   dismiss();bindRoom(id,session);notify("");resolve();
  }
  if(saved){
   restoring=saved;
   pending=new AbortController();
   recover(saved,pending.signal,connect,notify)
    .then(({visitor,reply})=>attach(visitor,reply,saved.route))
    .catch(e=>{if(!ended){notify("");fail(e.message)}});
   return;
  }
  if(!fragment){fail("리더가 보낸 초대 링크로 들어와 주세요.");return}
  let invite;
  try{invite=parseLink(fragment)}catch(e){fail(e.message);return}
  fragment="";
  const d=panel(invite.locked?"비밀방 입장":"공개방 입장",exit,"취소");
  if(invite.locked)d.body.closest("dialog").querySelector("h2").classList.add("lock-title");
  const nick=d.field("닉네임","text",22);
  try{nick.value=localStorage.getItem("tarot.nickname")||""}catch{}
  nick.placeholder="이 방에서 사용할 이름";
  const pin=invite.locked?d.field("비밀번호","password",4):null;
  if(pin){pin.inputMode="numeric";pin.placeholder="숫자 4자리"}
  d.note("입장 시 닉네임이 공개됩니다.");
  let busy=false,visitor;
  const submit=d.action("입장하기",async()=>{
    if(busy||ended)return;
    const nickname=nick.value.trim(),password=pin?.value;
    if(!nickname||nickname.length>22){nick.focus();throw Error("닉네임을 입력해 주세요.")}
    if(pin&&!/^\d{4}$/.test(password)){pin.focus();throw Error("비밀번호 네 자리를 입력해 주세요.")}
    if(Date.now()>=invite.until)return fail(inviteExpired);
    if(pin)pin.value="";
    busy=true;submit.textContent="연결 중…";nick.disabled=true;if(pin)pin.disabled=true;
    try{
     if(!visitor||visitor.closed){
      const current=pending=new AbortController();
      const line=await connect(invite,current.signal);
      if(ended||pending!==current){line.close();return}
      visitor=new Visitor(line);
     }
     const reply=await visitor.request("join",{nickname,password,rejoin:true,actionId:crypto.randomUUID()});
     if(ended)return;
     try{localStorage.setItem("tarot.nickname",nickname)}catch{}
     attach(visitor,reply,invite);
     invite=null;
    }catch(err){
     if(!ended){d.status.textContent=err.message||"연결하지 못했어요.";if(pin)pin.value=""}
    }finally{
     busy=false;submit.textContent="입장하기";nick.disabled=false;
     if(pin){pin.disabled=false;if(!joined&&!ended)pin.focus()}
    }
  },true);
  for(const input of [nick,pin].filter(Boolean))input.addEventListener("keydown",e=>{
   if(e.key!=="Enter"||e.isComposing||busy)return;e.preventDefault();
   if(input===nick&&pin&&!pin.value)pin.focus();else submit.click();
  });
  nick.focus();
 });
}
