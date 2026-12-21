

import {hostKey,joinKey} from "./direct-ui.js";
import {decodeSignal} from "./peer-wire.js";
import { rememberedNickname, remember, boardAddress } from "./guest.js";



const byId = id => document.getElementById(id);
const dialog = byId("entry-dialog");
const nickname = byId("nickname");
const password = byId("room-password");
let selectedRoom=null;
let submitting = false;
let readerProfile="";
try {readerProfile=localStorage.getItem("rahmtarot.macroProfile")||""}catch{}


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
    if(!selectedRoom)return;
    {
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
