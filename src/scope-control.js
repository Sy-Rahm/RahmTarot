// The existing visibility handlers still confirm publication and check the
// current round. This component only chooses the target and displays its state.
export function syncScope(reader,hasTable,privateField,legacyPublic,busy){
 const $=id=>document.getElementById(id);
 const pane=$("field-visibility"),button=$("scope-toggle"),menu=$("scope-options");
 const editor=$("reader-settings");
 if(editor)editor.hidden=!reader;
 if(!pane||!button||!menu)return;
 if(!reader){if(menu.open)menu.close();return}
 const parent=hasTable?$("board").querySelector(".board-head"):$("ready-actions");
 if(parent&&pane.parentElement!==parent){
  if(menu.open)menu.close();
  parent.prepend(pane);
 }
 const value=privateField?"참여자만":legacyPublic?"카드만":"방 전체";
 $("scope-value").textContent=value;
 button.setAttribute("aria-label","카드와 메모 공개 범위 변경, 현재 "+value);
 button.disabled=busy;
 if(button.dataset.bound)return;
 button.dataset.bound="true";
 button.onclick=()=>{
  if(!button.disabled&&!menu.open){
   menu.showModal();
   menu.querySelector('[aria-pressed="true"]')?.focus();
  }
 };
 menu.addEventListener("click",e=>{
  if(e.target.closest("button"))menu.close();
  else if(e.target===menu){
   const r=menu.getBoundingClientRect();
   if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)menu.close();
  }
 },true);
}
