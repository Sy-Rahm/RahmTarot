import { apiFetch, siteRoot } from "./transport.js";
const identityKey = "tarot.nickname";
const recentKey = "tarot.recentRoom";
export function rememberedNickname() { try { return localStorage.getItem(identityKey) || ""; } catch { return ""; } }
export function recentRoom() { try { return JSON.parse(localStorage.getItem(recentKey)); } catch { return null; } }
export function remember(nickname, room) { try { localStorage.setItem(identityKey,nickname); localStorage.setItem(recentKey,JSON.stringify({id:room.id,name:room.name})); } catch {} }
export function forgetRoom(id) {
  try { if (recentRoom()?.id === id) localStorage.removeItem(recentKey); } catch {}
}
export function actionId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const a=crypto.getRandomValues(new Uint8Array(16)); a[6]=(a[6]&15)|64; a[8]=(a[8]&63)|128;
  const h=Array.from(a,b=>b.toString(16).padStart(2,"0")).join("");
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-");
}
export async function guestRequest(path, data, retry = true) {
  const options = data === undefined ? {} : { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(data) };
  let response, result;
  try {
    response = await apiFetch(path,{ ...options, keepalive:data?.type==="note"||data?.type==="download", cache:"no-store", credentials:"same-origin", signal:AbortSignal.timeout(9000) });
    result = await response.json();
  } catch {
    if (retry && (!response || response.ok || response.status >= 500)) return guestRequest(path,data,false);
    const error = new Error("서버 응답을 받지 못했어요. 잠시 후 다시 시도해 주세요.");
    if (response && !response.ok) error.status = response.status;
    throw error;
  }
  if (!response.ok) throw Object.assign(new Error(result.error || "요청을 완료하지 못했어요."), { status:response.status, room:result.room });
  return result;
}
export function prepareGuest() { return guestRequest("/api/session", {}); }
export const roomAddress = id => siteRoot+"?room="+encodeURIComponent(id);
export const boardAddress = id => siteRoot+"table.html?room="+encodeURIComponent(id);
export const roomApi = id => "/api/lobbies/"+encodeURIComponent(id);
export function inviteId(value) {
  let text=value.trim();
  if (!/^[a-f0-9-]{36}$/i.test(text)) {
    try { text = new URL(text, location.origin).searchParams.get("room") || ""; } catch { return ""; }
  }
  return /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(text) ? text.toLowerCase() : "";
}
