import { watchRoomWindow } from "./room-windows.js";

// Move the live room chat rather than opening another room/session or copying drafts.
export function placeChat(root,active){
  const target=document.querySelector(active?".deck-side":".lobby-columns");
  if(root.parentElement===target)return;
  const before=active ? (target.children[0]??null) : null;
  const sameDoc=!root.ownerDocument||root.ownerDocument===document;
  const focus=sameDoc&&root.contains(document.activeElement)?document.activeElement:null;
  if(sameDoc&&root.isConnected!==false&&target.moveBefore)target.moveBefore(root,before);
  else{
    target.insertBefore(root,before);
    focus?.focus({preventScroll:true});
  }
}

export function createChatWindow(notify){
  const root=document.getElementById("room-chat"),controls=document.getElementById("chat-window-tools");
  const show=document.getElementById("chat-show"),attach=document.getElementById("chat-attach");
  const queue=document.getElementById("queue-toggle"),expand=document.getElementById("expand");
  let ref=null,active=false;
  function alive(child){
    try{return !child.win.closed&&child.win.document===child.doc}catch{return false}
  }
  function arrange(){
    const before=document.body.classList.contains("field-open")?expand:queue;
    if(controls.parentElement!==before.parentElement)before.before(controls);
  }
  new MutationObserver(arrange).observe(document.body,{attributes:true,attributeFilter:["class"]});
  function theme(){
    if(ref&&alive(ref))ref.doc.documentElement.dataset.theme=document.documentElement.dataset.theme||"light";
  }
  new MutationObserver(theme).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
  function snapshot(){
    root.querySelector(".chat-macro")?.closeMacros?.();
    const log=root.querySelector(".chat-log"),input=root.querySelector(".chat-draft");
    const top=log.scrollTop,follow=log.scrollHeight-log.clientHeight-top<28;
    const start=input.selectionStart,end=input.selectionEnd,direction=input.selectionDirection;
    return (focus=false)=>{
      log.scrollTop=follow?log.scrollHeight:top;
      if(focus){input.focus({preventScroll:true});input.setSelectionRange(start,end,direction);}
    };
  }
  function restore(child,close=true,focus=true){
    if(!child||child!==ref)return;
    clearInterval(child.timer);child.stopWatch?.();
    const reset=snapshot();
    ref=null;
    controls.hidden=true;
    document.body.classList.remove("chat-separated");
    placeChat(root,active);
    if(close&&alive(child))child.win.close();
    reset(focus);
  }
  function open(){
    if(ref&&alive(ref)){ref.win.focus();return}
    if(ref)restore(ref,false,false);
    let win;
    try{
      const width=Math.max(380,Math.min(560,screen.availWidth-70)),height=Math.max(440,Math.min(860,screen.availHeight-100));
      win=window.open("","_blank","popup=yes,resizable=yes,scrollbars=yes,width="+width+",height="+height);
      if(!win||win===window||win.closed)throw new Error("blocked");
      const doc=win.document,child={win,doc},reset=snapshot();
      doc.documentElement.lang="ko";doc.body.className="online-room chat-window";
      doc.title="채팅 | 람타로";
      const head=doc.createElement("header"),title=doc.createElement("strong"),back=doc.createElement("button");
      head.className="chat-window-header";title.textContent="방 채팅";
      back.type="button";back.textContent="다시 붙이기";back.className="outline";
      back.onclick=()=>restore(child);head.append(title,back);
      ref=child;child.stopWatch=watchRoomWindow(win);theme();
      const sheets=["/RahmTarot/style.css","/RahmTarot/theme.css",document.querySelector('link[href*="/room-chat.css"]')?.href||"/RahmTarot/room-chat.css","/RahmTarot/reading-tools.css","/RahmTarot/chat-window.css"];
      let pending=sheets.length;
      for(const path of sheets){
        const sheet=doc.createElement("link");
        sheet.rel="stylesheet";sheet.href=new URL(path,location.href).href;
        sheet.onload=()=>{if(--pending===0&&ref===child)reset(true)};
        sheet.onerror=()=>{
          if(ref!==child)return;
          restore(child);notify("채팅 창을 불러오지 못해 원래 화면에 붙였어요.");
        };
        doc.head.append(sheet);
      }
      win.addEventListener("pagehide",()=>restore(child,false,false),{once:true});
      child.timer=setInterval(()=>{if(!alive(child))restore(child,false,false)},650);
      doc.body.append(head,root);
      document.body.classList.add("chat-separated");
      arrange();controls.hidden=false;
      win.focus();
    }catch{
      if(ref)restore(ref);
      else if(win&&win!==window)try{win.close()}catch{}
      notify("채팅창을 열 수 없습니다. 브라우저에서 이 사이트의 팝업을 허용해 주세요.");
    }
  }
  show.onclick=open;
  attach.onclick=()=>restore(ref);
  window.addEventListener("pagehide",()=>restore(ref,true,false));
  return {
    root,open,
    update(isActive){
      active=!!isActive;
      if(ref&&!alive(ref))restore(ref,false,false);
      if(!ref)placeChat(root,active);
    },
    close:()=>restore(ref,true,false)
  };
}
