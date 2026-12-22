import { dispatch } from "#transport";
import { actionId, roomApi } from "./profile.js";

// Short messages often finish before the typing indicator would appear.
// Suppress those round trips and let a successful send clear the indicator.
export function trackTyping(roomId, input, scope = () => ({})) {
  const url=roomApi(roomId)+"/typing",tabId=actionId();
  let sequence=0, last=-Infinity, idle, start, active=false;
  function signal(typing) {
    active=typing;
    last=performance.now();
    dispatch(url,{actionId:actionId(),tabId,sequence:++sequence,typing,...scope()}).catch(()=>{});
  }
  function cancel() {
    clearTimeout(idle);clearTimeout(start);
    start=undefined;active=false;
  }
  function stop() {
    if(active)signal(false);
    cancel();
  }
  function update() {
    if(!input.value.trim() || input.ownerDocument.hidden)return stop();
    if(start===undefined){
      start=setTimeout(()=>{
        start=undefined;
        if(input.value.trim()&&!input.ownerDocument.hidden)signal(true);
      },Math.max(360,last+2700-performance.now()));
    }
    clearTimeout(idle);idle=setTimeout(stop,2600);
  }
  const visibility=()=>{if(input.ownerDocument.hidden)stop()};
  const controller=new AbortController(),options={signal:controller.signal};
  input.addEventListener("input",update,options);
  input.addEventListener("blur",stop,options);
  document.addEventListener("visibilitychange",visibility,options);
  window.addEventListener("pagehide",stop,options);
  return {stop,cancel,dispose(){stop();controller.abort()}};
}

export function typingLabel(names) {
  if (!names.length) return "";
  const shorten = (name, limit) => {
    const letters = Array.from(name);
    return letters.length > limit ? letters.slice(0,limit).join("") + "…" : name;
  };
  const who = names.length > 2 ? shorten(names[0],5) + " 외 " + (names.length - 1) + "명"
    : names.map(name => shorten(name, names.length > 1 ? 4 : 8)).join(", ");
  return who + " 입력 중…";
}

export function showTyping(label, room, typing) {
  const members = new Map(room.members.map(m => [m.id, m.nickname]));
  const received = performance.now();
  function paint() {
    const elapsed = performance.now() - received;
    const active = typing.filter(t => t.id !== room.me.id && members.has(t.id) && t.remainingMs > elapsed);
    const names = active.map(t => members.get(t.id));
    const text = typingLabel(names);
    if (label.textContent !== text) label.textContent = text;
    label.title = names.length ? names.join(", ") + " 입력 중" : "";
    if (active.length) {
      const next = Math.min(...active.map(t => t.remainingMs)) - elapsed;
      timer = setTimeout(paint, Math.ceil(next) + 1);
    }
  }
  let timer;
  paint();
  return () => clearTimeout(timer);
}
