import { dispatch, siteRoot, tableRoot } from "./transport.js";
const identityKey = "p2p.tarot.nickname";
const recentKey = "p2p.tarot.recentRoom";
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
export const guestRequest=dispatch;
export const roomAddress = id => siteRoot+"?room="+encodeURIComponent(id);
export const boardAddress = id => tableRoot+encodeURIComponent(id);
export const roomApi = id => "room/"+encodeURIComponent(id);
export function inviteId(value) {
  let text=value.trim();
  if (!/^[a-f0-9-]{36}$/i.test(text)) {
    try { text = new URL(text, location.origin).searchParams.get("room") || ""; } catch { return ""; }
  }
  return /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(text) ? text.toLowerCase() : "";
}
