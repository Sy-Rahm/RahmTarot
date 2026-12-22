// Use the visible child’s timer. A background opener may have its own timers suspended.
export function watchRoomWindow(win) {
  const doc=win.document;
  function request() {
    if (!doc.hidden && document.hidden) window.dispatchEvent(new Event("room-window-active"));
  }
  const tick=win.setInterval(request,750);
  doc.addEventListener("visibilitychange",request);
  win.addEventListener("focus",request);
  return () => {
    doc.removeEventListener("visibilitychange",request);
    try { win.removeEventListener("focus",request);win.clearInterval(tick); } catch { /* Child navigated away. */ }
  };
}
