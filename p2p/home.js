import {createRoom} from "./engine/room.js";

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
try {readerProfile=localStorage.getItem("p2p.rahmtarot.macroProfile")||""}catch{}
byId("lobby-macros").onclick=()=>openMacroSettings({
  nickname:readerProfile||rememberedNickname(),
  selectProfile(name){
    readerProfile=name;
    try {localStorage.setItem("p2p.rahmtarot.macroProfile",name)}catch{}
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
  const cap=byId("capacity-row");if(cap){cap.hidden=!create;try{byId("room-capacity").value=localStorage.getItem("p2p.rahm.capacity")||"8";}catch{byId("room-capacity").value="8";}}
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
  else if (create) byId("room-name").select();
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
      const state=await createRoom({...data,capacity:Number(byId("room-capacity").value),name:byId("room-name").value.trim()});
      id=state.id;sessionStorage.setItem(hostKey(id),JSON.stringify(state));
      try{localStorage.setItem("p2p.rahmtarot.macroProfile",data.nickname);localStorage.setItem("p2p.rahm.capacity",byId("room-capacity").value);}catch{}
    }else{
      sessionStorage.setItem(joinKey(id),JSON.stringify({...data,code:selectedRoom.code}));
    }
    remember(data.nickname,{id,name:selectedRoom?.name||byId("room-name").value.trim()});
    location.replace(boardAddress(id));
  } catch(error) {
    byId("entry-error").textContent = error.message;
    if (error.status === 403 && password.required) {password.focus(); password.select();}

  } finally {
    submitting = false;
    byId("submit-entry").disabled = false;
  }
};

async function openCode(text){
  try{
    const offer=await decodeSignal(text,"offer");
    if(dialog.open)dialog.close();

    showEntry({id:offer.id,name:offer.name,code:text.trim().split("#join=").at(-1),locked:offer.locked,passwordFormat:"pin4"});
  }catch(e){
    byId("home-error").textContent=e.message;
  }
}

function useHash(){
  if(location.hash.startsWith("#join=")){
    const link=location.hash.slice(6);
    history.replaceState(null,"",location.pathname+location.search);
    void openCode(link);
  }
}
window.addEventListener("hashchange",useHash);
useHash();

// The public page cannot enumerate private readers. Owners reopen their own list through the signed-in local process.
function showTabList(){
 const count=document.getElementById("room-count"),list=document.getElementById("directory"),status=document.getElementById("directory-status");
 const tabs=new Map();
 let bus,timer,tip;
 try{bus=new BroadcastChannel("rahm.browser.open.v3")}catch{}
 const uuid=v=>typeof v==="string"&&/^[a-f0-9-]{36}$/.test(v);
 function draw(){
   const key=document.activeElement?.dataset?.tab;
   count.textContent=String(tabs.size);
   if(!tip)status.textContent=tabs.size?"":bus?"이 브라우저에서 참여 중인 방이 없어요.":"이 브라우저는 탭 간 방 목록을 지원하지 않아요.";
   status.classList.toggle("vacant",!tabs.size);
   list.replaceChildren(...[...tabs.values()].map(r=>{
     const row=document.createElement("li"),button=document.createElement("button"),title=document.createElement("strong"),meta=document.createElement("span"),action=document.createElement("span");
     button.type="button";button.dataset.tab=r.uid;
     title.textContent=r.locked?"비밀방":r.name;
     meta.classList.toggle("locked",r.locked);
     meta.textContent=(r.locked?"비밀방":"공개방")+" · "+r.count+" / "+r.capacity+"명";
     action.className="room-action";action.textContent="참여 중";
     button.append(title,meta,action);row.append(button);
     button.onclick=()=>{
       bus.postMessage({focus:r.uid});clearTimeout(tip);
       status.textContent="방이 열린 탭에 ● 표시를 붙였어요. 해당 탭으로 이동하세요.";
       tip=setTimeout(()=>{tip=null;draw()},4500);
     };
     return row;
   }));
   if(key)[...list.querySelectorAll("button")].find(b=>b.dataset.tab===key)?.focus({preventScroll:true});
 }
 if(bus)bus.onmessage=({data})=>{
   if(uuid(data?.remove)){tabs.delete(data.remove);draw();return}
   const t=data?.tab;
   if(!uuid(t?.uid)||typeof t.locked!=="boolean"||typeof t.name!=="string"||t.name.length>48||
    !Number.isInteger(t.count)||!Number.isInteger(t.capacity)||t.capacity>8||t.capacity<1||t.count<0||t.count>t.capacity||tabs.size>=64&&!tabs.has(t.uid))return;
   const prev=tabs.get(t.uid);tabs.set(t.uid,{...t,seen:Date.now()});
   if(!prev||prev.count!==t.count||prev.name!==t.name||prev.locked!==t.locked||prev.capacity!==t.capacity)draw();
 };
 function refresh(manual=false){
   const stamp=Date.now();if(manual){clearTimeout(tip);tip=null;status.textContent="방 목록을 확인하고 있어요."}
   bus?.postMessage({list:true});clearTimeout(timer);
   timer=setTimeout(()=>{
     let changed=false;
     for(const [key,val] of tabs)if(val.seen<stamp-(manual?0:10000)){tabs.delete(key);changed=true}
     if(manual||changed)draw();
   },manual?700:1200);
 }
 document.getElementById("reload-rooms").onclick=()=>refresh(true);
 draw();refresh();setInterval(()=>{if(!document.hidden)refresh()},4000);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh()});
 window.addEventListener("pageshow",()=>refresh());
}
showTabList();

