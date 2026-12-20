import {createRoom} from "./engine/room.js";
import {directoryName} from "./peer-session.js";
import {hostKey,joinKey} from "./direct-ui.js";
import {decodeSignal} from "./peer-wire.js";
import { rememberedNickname, remember, boardAddress } from "./guest.js";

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

byId("entry-form").onsubmit = async event => {
  event.preventDefault();
  if (submitting) return;
  submitting = true;
  byId("submit-entry").disabled = true;
  byId("entry-error").textContent = "";
  try {
    const data={nickname:nickname.value.trim()};
    if(password.required)data.password=password.value;
    let id=selectedRoom?.id;
    if(!selectedRoom){
      const state=await createRoom({...data,name:byId("room-name").value.trim()});
      id=state.id;sessionStorage.setItem(hostKey(id),JSON.stringify(state));
      try{localStorage.setItem("rahmtarot.macroProfile",data.nickname);}catch{}
    }else{
      sessionStorage.setItem(joinKey(id),JSON.stringify({...data,code:selectedRoom.code}));
    }
    remember(data.nickname,{id,name:selectedRoom?.name||byId("room-name").value.trim()});
    location.replace(boardAddress(id));
  } catch(error) {
    byId("entry-error").textContent = error.message;
    if (error.status === 403 && password.required) {password.focus(); password.select();}
    if (error.status === 409 || error.status === 404) refresh();
  } finally {
    submitting = false;
    byId("submit-entry").disabled = false;
  }
};

function displayRooms(rooms) {
  byId("room-count").textContent = rooms.length;
  byId("directory-status").classList.toggle("vacant", !rooms.length);
  byId("directory-status").textContent = rooms.length ? "" : "같은 브라우저의 다른 탭에서 연 방이 여기에 표시돼요.";
  const list = byId("directory");
  const activeId = list.contains(document.activeElement) && document.activeElement.dataset.roomId;
  list.replaceChildren(...rooms.map(room => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.roomId = room.id;
    const title = document.createElement("strong");
    title.textContent = room.name;
    const details = document.createElement("span");
    const guests = Number.isInteger(room.onlineGuestCount)
      ? "접속 중인 게스트 " + room.onlineGuestCount + "명" : "등록된 게스트 " + room.guestCount + "명";
    details.classList.toggle("locked", room.locked);
    details.textContent = (room.locked ? "비밀번호" : "같은 브라우저") + " · " + guests;
    const action = document.createElement("span");
    action.className = "room-action";
    const canJoin = room.canJoin ?? room.guestCount < room.capacity;
    action.textContent = !canJoin ? "만석" : "입장";
    button.append(title,details,action);
    button.onclick = () => showEntry(room);
    item.append(button);
    return item;
  }));
  if (activeId) [...list.querySelectorAll("button")].find(b=>b.dataset.roomId===activeId)?.focus();
}


const found=new Map();
const directory=globalThis.BroadcastChannel ? new BroadcastChannel(directoryName) : null;
function list(){
  for(const [id,item] of found)if(Date.now()-item.updated>12500)found.delete(id);
  displayRooms([...found.values()]);
}
if(directory)directory.onmessage=({data})=>{
  if(data?.listing?.id)found.set(data.listing.id,{...data.listing,updated:Date.now()});
  if(data?.remove)found.delete(data.remove);
  list();
};
function refresh(){directory?.postMessage({list:true});list();}
byId("reload-rooms").onclick=()=>{found.clear();refresh();};
window.addEventListener("pageshow",refresh);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});
setInterval(()=>{if(!document.hidden)refresh();},4000);
const join=byId("join-dialog");
const code=byId("join-code");
byId("join-invite").onclick=()=>{
  byId("join-error").textContent="";
  code.value="";join.showModal();code.focus();
};
byId("dismiss-join").onclick=()=>join.close();
async function openCode(text){
  try{
    const offer=await decodeSignal(text,"offer");
    if(dialog.open)dialog.close();
    join.close();
    showEntry({id:offer.id,name:offer.name,code:text.trim().split("#join=").at(-1),locked:offer.locked,passwordFormat:"pin4"});
  }catch(e){
    byId(join.open?"join-error":"home-error").textContent=e.message;
  }
}
byId("read-code").onclick=()=>openCode(code.value);
function useHash(){
  if(location.hash.startsWith("#join=")){
    const link=location.hash.slice(6);
    history.replaceState(null,"",location.pathname+location.search);
    void openCode(link);
  }
}
window.addEventListener("hashchange",useHash);
refresh();
useHash();
