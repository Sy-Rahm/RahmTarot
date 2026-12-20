import { rememberedNickname, recentRoom, remember, forgetRoom, actionId, guestRequest, prepareGuest, boardAddress, roomAddress, roomApi, inviteId } from "./guest.js";

import { openMacroSettings } from "./macros.js";

const byId = id => document.getElementById(id);
const dialog = byId("entry-dialog");
const nickname = byId("nickname");
const password = byId("room-password");
let session;
let selectedRoom = null;
let listBusy = false;
let refreshRequested = false;
let lastDirectory = null;
let lastPreviousRooms = null;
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

function ready() {
  return session ||= prepareGuest().catch(error => {session = null; throw error;});
}

function enter(room) {
  remember(room.me.nickname, room);
  if(room.me.isReader){
    try{localStorage.setItem("rahmtarot.macroProfile",room.me.nickname)}catch{}
  }
  location.replace(boardAddress(room.id));
}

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
    await ready();
    const data = {nickname:nickname.value.trim(), actionId:actionId()};
    if (password.required) data.password = password.value;
    if (!selectedRoom) data.name = byId("room-name").value.trim();
    const path = selectedRoom ? roomApi(selectedRoom.id)+"/join" : "/api/lobbies";
    const {room} = await guestRequest(path, data);
    enter(room);
  } catch(error) {
    byId("entry-error").textContent = error.message;
    if (error.status === 403 && password.required) {password.focus(); password.select();}
    if (error.status === 409 || error.status === 404) refresh();
  } finally {
    submitting = false;
    byId("submit-entry").disabled = false;
  }
};

async function choose(id) {
  try {
    await ready();
    const {room} = await guestRequest(roomApi(id));
    if (room.joined) { enter(room); return; }
    if (!(room.canJoin ?? room.guestCount < room.capacity)) throw Error("정원이 찬 방이에요.");
    showEntry(room);
  } catch(error) {
    byId("home-error").textContent = error.message;
    if (error.status === 404) {
      forgetRoom(id);
      if (!recentRoom()) byId("resume").hidden = true;
      refresh();
    }
  }
}

function displayRooms(rooms, memberships) {
  byId("room-count").textContent = rooms.length;
  byId("directory-status").classList.toggle("vacant", !rooms.length);
  byId("directory-status").textContent = rooms.length ? "" : "열려 있는 방이 없습니다.";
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
    details.textContent = (room.locked ? "비밀번호" : "공개") + " · " + guests;
    const action = document.createElement("span");
    action.className = "room-action";
    const canJoin = room.canJoin ?? room.guestCount < room.capacity;
    action.textContent = !canJoin && !memberships.has(room.id) ? "만석" : "입장";
    button.append(title,details,action);
    button.onclick = () => choose(room.id);
    item.append(button);
    return item;
  }));
  if (activeId) [...list.querySelectorAll("button")].find(b=>b.dataset.roomId===activeId)?.focus();
}

function displayMyRooms(myRooms, openIds) {
  const latest = recentRoom();
  const last = myRooms.find(room => room.id === latest?.id && openIds.has(room.id));
  const resume = byId("resume");
  resume.hidden = !last;
  if (last) {
    resume.textContent = last.name + " 다시 열기";
    resume.href = roomAddress(last.id);
  } else {
    resume.removeAttribute("href");
    resume.textContent = "";
  }

  const previous = myRooms.filter(room => !openIds.has(room.id));
  const state = JSON.stringify(previous);
  if (state === lastPreviousRooms) return;
  lastPreviousRooms = state;
  const group = byId("my-rooms");
  group.hidden = !previous.length;
  if (group.hidden) group.open = false;
  const list = byId("previous-rooms");
  const focused = list.contains(document.activeElement) && document.activeElement.dataset.roomId;
  list.replaceChildren(...previous.map(room => {
    const entry = document.createElement("li");
    const link = document.createElement("a");
    link.textContent = room.name;
    link.href = roomAddress(room.id);
    link.dataset.roomId = room.id;
    entry.append(link);
    return entry;
  }));
  if (focused) [...list.querySelectorAll("a")].find(link => link.dataset.roomId === focused)?.focus();
}

async function refresh() {
  if (listBusy) { refreshRequested = true; return; }
  listBusy = true;
  try {
    await ready();
    const {rooms,myRooms = []} = await guestRequest("/api/lobbies");
    const memberships = new Set(myRooms.map(room => room.id));
    const state = JSON.stringify([rooms, [...memberships]]);
    if (state !== lastDirectory) { displayRooms(rooms,memberships); lastDirectory = state; }
    displayMyRooms(myRooms,new Set(rooms.map(room => room.id)));
    byId("home-error").textContent = "";
  } catch(error) {
    if (lastDirectory === null) byId("directory-status").textContent = "";
    byId("home-error").textContent = error.message;
  }
  finally {
    listBusy = false;
    if (refreshRequested) { refreshRequested = false; refresh(); }
  }
}
byId("reload-rooms").onclick = async event => {
  const control = event.currentTarget;
  control.disabled = true;
  control.classList.add("working");
  try { await refresh(); } finally {
    setTimeout(() => { control.disabled = false; control.classList.remove("working"); }, 500);
  }
};
document.addEventListener("visibilitychange", () => {if (!document.hidden) refresh();});
window.addEventListener("pageshow", event => {if (event.persisted) refresh();});
window.addEventListener("storage", event => {if (!event.key || event.key === "tarot.recentRoom") refresh();});
setInterval(() => {if (!document.hidden && !dialog.open) refresh();}, 4000);

const query = new URL(location.href).searchParams;
if (location.hash.startsWith("#view=")) location.replace("/RahmTarot/table.html"+location.hash);
else {
  refresh();
  if (query.has("room")) {
    const id = inviteId(query.get("room"));
    if (id) choose(id);
    else byId("home-error").textContent = "방 주소를 확인해 주세요.";
  }
}
