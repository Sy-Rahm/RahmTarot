import { apiFetch } from "./transport.js";
import { actionId, roomApi } from "./guest.js";

// Only send transitions and occasional renewals, never the draft or keystrokes.
export function trackTyping(roomId, input, scope = () => ({})) {
  const url = roomApi(roomId) + "/typing";
  const tabId = actionId();
  let sequence = 0, lastSent = 0, idleTimer;
  function signal(typing) {
    const body = JSON.stringify({ actionId:actionId(), tabId, sequence:++sequence, typing, ...scope() });
    apiFetch(url, {
      method:"POST", credentials:"same-origin", headers:{"Content-Type":"application/json"},
      body, keepalive:!typing, signal:AbortSignal.timeout(4000)
    }).catch(() => {}); // A lost stop is bounded by the server's five-second expiry.
  }
  function cancel() {
    clearTimeout(idleTimer);
    idleTimer = undefined;
  }
  function stop() {
    if (idleTimer === undefined) return;
    cancel();
    signal(false);
  }
  function update() {
    if (!input.value.trim() || (input.ownerDocument||document).hidden) return stop();
    const now = performance.now();
    if (idleTimer === undefined || now - lastSent >= 1800) {
      signal(true);
      lastSent = now;
    }
    clearTimeout(idleTimer);
    idleTimer = setTimeout(stop, 2600);
  }
  const visibility = () => { if ((input.ownerDocument||document).hidden) stop(); };
  const controller = new AbortController();
  const options = {signal:controller.signal};
  input.addEventListener("input", update, options);
  input.addEventListener("blur", stop, options);
  document.addEventListener("visibilitychange", visibility, options);
  window.addEventListener("pagehide", stop, options);
  return { stop, cancel, dispose() { stop(); controller.abort(); } };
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
