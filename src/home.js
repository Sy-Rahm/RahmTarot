import './lobby-art.js';
import {selectedTabMark} from "./room-tab.js";
import {createRoom} from "./engine/room.js";
const rememberedNickname=()=>{try{return localStorage.getItem("tarot.nickname")||""}catch{return ""}};

import { openMacroSettings } from "./macros.js";

const byId = id => document.getElementById(id);
const dialog = byId("entry-dialog");
const nickname = byId("nickname");
const password = byId("room-password");
let selectedRoom=null;
let submitting = false;
let readerProfile="";
try {readerProfile=localStorage.getItem("rahmtarot.macroProfile")||""}catch{}
byId("lobby-macros").onclick=()=>openMacroSettings({
  nickname:readerProfile||rememberedNickname(),
  selectProfile(name){
    readerProfile=name;
    try {localStorage.setItem("rahmtarot.macroProfile",name)}catch{}
  }
});

function showEntry(room = null) {
  selectedRoom = room;
  const create = room === null;
  nickname.value = (create && readerProfile) || rememberedNickname();
  byId("entry-error").textContent = "";
  byId("room-name").value = "";
  byId("room-name").required = create;
  byId("room-name-row").hidden = !create;
  byId("lock-row").hidden = !create;
  const cap=byId("capacity-row");if(cap){cap.hidden=!create;try{byId("room-capacity").value=localStorage.getItem("rahm.capacity")||"8";}catch{byId("room-capacity").value="8";}}
  byId("set-lock").checked = false;
  const pin = create || room.passwordFormat === "pin4";
  password.value = "";
  password.setCustomValidity("");
  password.inputMode = pin ? "numeric" : "text";
  password.maxLength = pin ? 4 : 128;
  if (pin) password.pattern = "[0-9]{4}";
  else password.removeAttribute("pattern");
  byId("password-label").textContent = pin ? "방 비밀번호 (숫자 4자리)" : "방 비밀번호";
  password.required = Boolean(room?.locked);
  password.autocomplete = create ? "new-password" : "current-password";
  byId("password-row").hidden = !password.required;
  byId("dialog-title").textContent = create ? byId("create-tab").textContent : room.name;
  byId("submit-entry").textContent = create ? "방 만들기" : "방 입장";
  dialog.showModal();
  if (!nickname.value) nickname.focus();
  else if (create) byId("room-name").focus();
  else if (room.locked) password.focus();
  else byId("submit-entry").focus();
}

byId("create-tab").onclick = () => showEntry();
byId("dismiss-entry").onclick = () => {if (!submitting) dialog.close();};
dialog.addEventListener("cancel", event => {if (submitting) event.preventDefault();});
byId("set-lock").onchange = event => {
  password.setCustomValidity("");
  byId("entry-error").textContent = "";
  password.required = event.target.checked;
  byId("password-row").hidden = !password.required;
  if (password.required) password.focus();
  else password.value = "";
};

password.addEventListener("beforeinput", event => {
  if (password.inputMode === "numeric" && !event.isComposing && event.data && /[^0-9]/.test(event.data)) event.preventDefault();
});
password.addEventListener("paste", event => {
  if (password.inputMode !== "numeric") return;
  const text = event.clipboardData.getData("text");
  const remaining = password.maxLength - password.value.length + password.selectionEnd - password.selectionStart;
  if (/[^0-9]/.test(text) || text.length > remaining) {
    event.preventDefault();
    byId("entry-error").textContent = "방 비밀번호는 숫자 4자리로 입력해 주세요.";
  }
});
function passwordEdited() {
  if (password.inputMode === "numeric" && /[^0-9]/.test(password.value)) password.value = password.value.replace(/[^0-9]/g, "");
  password.setCustomValidity("");
  byId("entry-error").textContent = "";
}
password.addEventListener("input", event => { if (!event.isComposing) passwordEdited(); });
password.addEventListener("compositionend", passwordEdited);
password.addEventListener("invalid", () => {
  if (password.inputMode === "numeric") password.setCustomValidity("방 비밀번호는 숫자 4자리로 입력해 주세요.");
});


const message=byId("home-error"),mode=location.hash.slice(1);
if(location.hash)history.replaceState(null,"",location.pathname);
byId("entry-form").onsubmit=async e=>{
 e.preventDefault();if(submitting)return;submitting=true;
 const btn=byId("submit-entry"),err=byId("entry-error");btn.disabled=true;err.textContent="";
 try{
  if(!globalThis.isSecureContext||!globalThis.crypto?.subtle){err.textContent="보안 연결을 확인한 뒤 다시 열어 주세요.";return}
  const capacity=Number(byId("room-capacity").value);
  const payload=await createRoom({name:byId("room-name").value.trim(),nickname:nickname.value.trim(),capacity,password:password.required?password.value:undefined});
  const room=payload.room;
  // Transfer just the new room settings, never a clear PIN, owner credentials or reading.
  sessionStorage.setItem('rt.web.pending',JSON.stringify({name:room.name,nickname:room.members[0].nickname,capacity,lock:room.lock,expires:Date.now()+60000}));
  password.value="";
  try{localStorage.setItem("tarot.nickname",room.members[0].nickname);localStorage.setItem("rahmtarot.macroProfile",room.members[0].nickname);localStorage.setItem("rahm.capacity",String(capacity))}catch{}
  location.assign('/RahmTarot/reader.html');
 }catch(e){
  err.textContent=e.status?e.message:"브라우저에서 이 사이트의 저장 공간을 허용해 주세요.";
 }finally{btn.disabled=false;submitting=false}
};
const rooms=new Map(),list=byId("directory");
const emptyDirectory=byId("directory-status").textContent;
let channel;
function render(){
 list.replaceChildren();
 byId("room-count").textContent=rooms.size||"";
 byId("directory-status").textContent=rooms.size?"":emptyDirectory;
 for(const [id,r] of rooms){
  const li=document.createElement('li'),b=document.createElement('button'),title=document.createElement('strong'),detail=document.createElement('span'),act=document.createElement('span');
  title.textContent=r.name;detail.textContent=(r.reader?"리더":"게스트")+" ("+r.count+"/"+r.capacity+"명)";act.className="room-action";act.textContent="탭 찾기";b.type='button';
  if(r.reserved>0){
   const waiting=document.createElement("small");
   waiting.textContent="재접속 대기 "+r.reserved+"명";
   detail.append(document.createElement("br"),waiting);
  }
  b.onclick=()=>{channel.postMessage({focus:id});byId('directory-status').textContent=selectedTabMark+"이 표시된 탭을 확인해 주세요."};
  b.append(title,detail,act);li.append(b);list.append(li);
 }
}
function refresh(){rooms.clear();render();channel?.postMessage({list:true})}
try{
 channel=new BroadcastChannel("rahm.guests.open.v3");
 channel.onmessage=({data})=>{
  if(data?.remove)rooms.delete(data.remove);
  else if(data?.tab&&typeof data.tab.name==="string"&&typeof data.tab.uid==="string"&&rooms.size<30)rooms.set(data.tab.uid,data.tab);
  else return;
  render();
 };
}catch{}
byId("reload-rooms").onclick=refresh;
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
window.addEventListener("pageshow",e=>{if(e.persisted){dialog.close();refresh()}});
refresh();
if(mode==='create')showEntry();
if(mode==='macros')byId("lobby-macros").click();
if(mode==='closed')message.textContent="방이 종료됐어요. 새로 방을 만들어 주세요.";
