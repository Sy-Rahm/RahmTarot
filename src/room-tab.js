export const selectedTabMark = "[선택한 방]";

function clearMark() {
  const prefix = selectedTabMark + " ";
  if (document.title.startsWith(prefix)) document.title = document.title.slice(prefix.length);
  window.removeEventListener("focus", clearMark);
}

export function selectRoomTab(selected) {
  clearMark();
  if (!selected) return;
  window.focus();
  if (document.hasFocus()) return;
  document.title = selectedTabMark + " " + document.title;
  window.addEventListener("focus", clearMark, {once:true});
}
