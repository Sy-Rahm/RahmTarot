import { apiFetch, apiOrigin } from "./transport.js";
import { actionId, roomApi } from "./guest.js";

// Create a new ID for each document, including duplicated tabs in the same profile.
export function startRoomPresence(roomId) {
  const url = roomApi(roomId) + "/presence";
  const tabId = actionId();
  let sequence = 0;
  let timer;

  function send(active) {
    const body = JSON.stringify({actionId:actionId(), tabId, sequence:++sequence, active});
    if (!active && !apiOrigin && navigator.sendBeacon) {
      try {
        if (navigator.sendBeacon(url, new Blob([body], {type:"application/json"}))) return;
      } catch { /* Fall back to keepalive when a browser disallows beacons. */ }
    }
    apiFetch(url, {
      method:"POST", headers:{"Content-Type":"application/json"}, body,
      credentials:"same-origin", keepalive:!active, signal:AbortSignal.timeout(9000)
    }).catch(() => {});
  }

  let lastBeat=0;
  function heartbeat() { lastBeat=Date.now();send(true); }
  window.addEventListener("room-window-active",()=>{
    if(document.hidden && timer!==undefined && Date.now()-lastBeat>=20000)heartbeat();
  });
  function resume() {
    if (timer !== undefined) return;
    heartbeat();
    timer = setInterval(heartbeat, 20000);
  }
  function pause() {
    if (timer === undefined) return;
    clearInterval(timer);
    timer = undefined;
    send(false);
  }
  function reconnect() {
    if (timer !== undefined) heartbeat();
  }
  function visibilityChanged() {
    if (!document.hidden) reconnect();
  }
  window.addEventListener("pagehide", pause);
  window.addEventListener("pageshow", resume);
  window.addEventListener("online", reconnect);
  document.addEventListener("visibilitychange", visibilityChanged);
  resume();
}
