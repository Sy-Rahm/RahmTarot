const blockingMenu = typeof GUEST_BUILD !== "undefined" && GUEST_BUILD ? ".chat-macro[aria-expanded=true]" : "#room-management[open],.chat-macro[aria-expanded=true]";
import { watchRoomWindow } from "./room-windows.js";
import { cardNoteContext } from "./atlas-data.js";
import { bindNoteEditor } from "./note-sync.js";
import { memoAlerts } from "./memo-alerts.js";
import { memoTarget } from "./reading-desk.js";

const $=id=>document.getElementById(id);
function node(tag,cls,text){
  const el=document.createElement(tag);
  el.className=cls;
  if(text)el.textContent=text;
  if(tag==="button")el.type="button";
  return el;
}
function setText(el,text){ if(el.textContent!==text)el.textContent=text; }

export function memoGroups(table) {
  const cards = [...table.cards].sort((a, b) => a.number - b.number);
  const numbers = new Set(cards.map(card => card.number));
  const bySlot = new Map();
  const children = new Map();
  const unassigned = [];
  for (const card of cards) {
    if (card.parent != null && numbers.has(card.parent)) {
      if (!children.has(card.parent)) children.set(card.parent, []);
      children.get(card.parent).push(card);
    } else if (Number.isInteger(card.slot) && table.slots[card.slot] && !bySlot.has(card.slot)) {
      bySlot.set(card.slot, card);
    } else {
      unassigned.push(card);
    }
  }

  const groups = [];
  function add(key, slot, card) {
    const notes = [];
    if (card?.note) notes.push({ key: 'card-' + card.number, label: '카드 메모', text: card.note });
    if (slot?.note) notes.push({ key: 'slot', label: '자리 메모', text: slot.note });
    for (const child of children.get(card?.number) || []) {
      if (child.note) notes.push({ key: 'card-' + child.number, label: '보조 카드 ' + child.name, text: child.note });
    }
    if (notes.length) groups.push({ key, title: [card ? (card.displayNumber??card.number)+'. '+card.name : null, slot?.name].filter(Boolean).join(' / '), notes });
  }
  table.slots.forEach((slot, index) => add('slot-' + index, slot, bySlot.get(index)));
  for (const card of unassigned) add('card-' + card.number, null, card);
  if(table.summary)groups.push({key:"summary",title:"종합 메모",notes:[{key:"summary",label:"이번 질문",text:table.summary}]});
  return groups;
}


export function canReadMemos(room){
  return Boolean(room?.joined && room.active && room.table &&
    (room.me?.isReader || room.readingChat?.members?.includes(room.me?.id) ||
      (!room.active.privateField && room.active.memosPublic === true)));
}

// Identify cards by image, and positions by spread and slot, even when the order changes.
export function notebookEntries(table,kind){
  if(kind==="summary")return [{title:"종합 메모",short:"전체",target:memoTarget(table,null,kind)}];
  const occupied=new Map(),children=new Map(),rest=[];
  for(const card of table.cards){
    if(card.parent!=null){
      if(!children.has(card.parent))children.set(card.parent,[]);
      children.get(card.parent).push(card);
    }else if(Number.isInteger(card.slot)&&table.slots[card.slot]&&!occupied.has(card.slot))occupied.set(card.slot,card);
    else rest.push(card);
  }
  const rows=[];
  function addCard(card,slot){
    const name=card.faceUp===false?"뒷면 카드":card.name;
    const position=slot?.name===(card.slot+1)+"번 자리" ? "" : slot?.name||"";
    const label=[card.parent!=null?"보조 카드":position,name,card.faceUp && card.reversed?"역방향":""].filter(Boolean).join(" / ");
    const title=(card.displayNumber??card.number)+". "+label;
    rows.push({title,short:card.parent!=null?"보조 "+name:[position,name].filter(Boolean).join(" / "),
      card,slot:card.slot,target:memoTarget(table,card,"card")});
    for(const child of children.get(card.number)||[])addCard(child,slot);
  }
  table.slots.forEach((slot,index)=>{
    const card=occupied.get(index);
    if(kind==="slot"){
      if(slot.extra&&!slot.custom&&!card&&!slot.note)return;
      const target=memoTarget(table,{slot:index},"slot");
      rows.push({title:slot.name||"자리 "+(index+1),short:slot.name||"자리 "+(index+1),slot:index,card,target});
    }else if(card)addCard(card,slot);
  });
  if(kind==="card")for(const card of rest)addCard(card);
  return rows;
}

export function floatingBounds(width,height,top,rect,expanded=false){
  const pad=width<500?4:10;
  const y0=Math.min(top+pad,Math.max(pad,height-220));
  const available=Math.max(1,height-y0-pad),wide=Math.max(1,width-pad*2);
  const w=expanded?wide:Math.min(wide,Math.max(328,rect?.w||Math.min(492,Math.max(368,width*.405))));
  const h=expanded?available:Math.min(available,Math.max(246,rect?.h||Math.min(710,available)));
  return {w,h,x:expanded?pad:Math.min(width-pad-w,Math.max(pad,rect?.x??width-pad-w)),
    y:expanded?y0:Math.min(height-pad-h,Math.max(y0,rect?.y??y0))};
}

function makeRow(entry,editor,notes,select){
  const row=node("section","memo-row"),jump=node("button","note-jump"),heading=node("div","memo-row-heading");
  const name=node("button","memo-label"), indicator=node("span","memo-saved"),body=node(editor?"textarea":"p","memo-text");
  const status=node("p","memo-warning"),reload=node("button","memo-action","저장된 메모 불러오기"),retry=node("button","memo-action","다시 시도");
  const item={row,jump,body,entry};
  indicator.setAttribute("role","status");status.setAttribute("role","status");
  heading.append(name,indicator);row.append(heading,body,status,reload,retry);
  indicator.hidden=status.hidden=reload.hidden=retry.hidden=true;
  const display=editor?bindNoteEditor(notes,{area:body,reload,retry,status,indicator}):null;
  if(editor){
    body.maxLength=1800;body.rows=2;body.placeholder="메모 입력";
    body.addEventListener("focus",()=>select(item));
    body.addEventListener("input",()=>fitArea(body,true));
  }else{
    body.tabIndex=0;body.addEventListener("focus",()=>select(item));
  }
  jump.onclick=name.onclick=()=>{
    body.focus({preventScroll:true});select(item);
    row.scrollIntoView({block:"nearest",inline:"nearest"});
  };
  item.update=next=>{
    item.entry=next;
    setText(name,next.title);setText(jump,next.short);
    if(next.card)name.title=cardNoteContext(next.card);
    else name.removeAttribute("title");
    if(editor){
      body.setAttribute("aria-label",next.title+(next.target.key==="summary"?" 내용":" 메모 내용"));
      const old=body.value;
      display(next.target,true);
      if(old!==body.value)fitArea(body);
    }else {
      const value=next.target.entry.note;
      setText(body,value||"작성된 메모가 없습니다.");
      body.classList.toggle("blank",!value);
    }
  };
  return item;
}

function fitArea(area,typing=false){
  if(area.tagName!=="TEXTAREA" || !area.clientWidth)return;
  const container=area.closest(".memo-panel-scroll"),y=container.scrollTop;
  area.style.height="auto";
  area.style.height=(area.scrollHeight+2)+"px";
  container.scrollTop=y;
  if(typing && area.selectionStart===area.value.length){
    const delta=area.getBoundingClientRect().bottom+5-container.getBoundingClientRect().bottom;
    if(delta>0)container.scrollTop+=Math.ceil(delta);
  }
}

export function setupMemoPanel({current,selectedCard,choose,notes,notify}){
  const root=$("desk-note"),board=$("board"),toggle=$("memo-toggle"),reattach=$("memo-attach");
  const move=$("memo-drag"),detach=$("memo-detach"),attach=$("memo-return"),close=$("memo-close"),expand=$("memo-enlarge");
  const tabs={card:$("note-card"),slot:$("note-slot"),summary:$("note-summary")};
  const caption=root.querySelector(".notebook-caption"),hint=$("note-hint"),empty=$("desk-note-empty");
  const scroller=$("memo-panel"),list=root.querySelector(".note-rows"),jumps=root.querySelector(".note-jumps");
  const items=new Map();
  const recovery=node("div","note-recovery");
  recovery.hidden=true;
  scroller.prepend(recovery);
  const showRecovery=node("button","recovery-link");
  showRecovery.hidden=true;
  hint.after(showRecovery);
  showRecovery.onclick=()=>{
    scroller.scrollTop=0;
    recovery.querySelector("textarea")?.focus({preventScroll:true});
  };
  const drafts=new Map();
  function showDrafts(reader) {
    const copies=reader?notes.recovered():[];
    hint.hidden=!!copies.length;
    showRecovery.hidden=recovery.hidden=!copies.length;
    setText(showRecovery,"저장되지 않은 이전 초안 "+copies.length+"개 보기");
    for(const [item,ui] of drafts)if(!copies.includes(item)){
      ui.row.remove();drafts.delete(item);
    }
    for(const item of copies){
      if(!drafts.has(item)){
        const row=node("section","recovery-row");
        const label=node("strong","","[이전 초안] "+item.label);
        const area=node("textarea","recovery-text");
        area.readOnly=true;area.value=item.text;area.rows=3;
        area.setAttribute("aria-label",label.textContent);
        const restore=node("button","outline","원래 메모에 복원");
        const dismiss=node("button","quiet","초안 삭제");
        const info=node("p","recovery-help");
        restore.onclick=()=>{if(!notes.recover(item))notify("원래 배열과 참여자, 메모 내용을 확인해 주세요.");};
        dismiss.onclick=()=>{
          if(row.ownerDocument.defaultView.confirm("이 탭에 남긴 초안을 삭제할까요?"))notes.dismiss(item);
        };
        row.append(label,area,info,restore,dismiss);recovery.append(row);
        drafts.set(item,{row,restore,info});
      }
      const {restore,info}=drafts.get(item);
      restore.disabled=!notes.canRecover(item);
      setText(info,"이 탭에서 이번 질문이 끝날 때까지만 보관해요."+
        (restore.disabled?" 원래 배열과 참여자, 메모가 일치할 때 복원할 수 있어요.":" 복원하면 메모에 저장돼요."));
    }
  }
  let kind="card",scope="",contentScope="",activeKey=null,lastCard=null,choosing=false;
  let external=null,rect=null,expanded=false,drag=null,visible=false;
  const alerts=memoAlerts();
  function markCount(button,count){
    if(count){
      button.dataset.unread=String(count);
      button.setAttribute("aria-label",button.textContent+", 읽지 않은 메모 "+count+"개");
    }else if(button.hasAttribute("data-unread")){
      delete button.dataset.unread;
      button.removeAttribute("aria-label");
    }
  }
  function refreshCounts(){
    if(visible&&!root.ownerDocument.hidden)alerts.read(kind);
    markCount(toggle,alerts.count());
    for(const [type,button] of Object.entries(tabs))markCount(button,alerts.count(type));
  }
  document.addEventListener("visibilitychange",refreshCounts);

  function layout(){
    if(!visible||external)return;
    const box=floatingBounds(board.clientWidth,board.clientHeight,board.querySelector(".board-head").offsetHeight,rect,expanded);
    Object.assign(root.style,{left:box.x+"px",top:box.y+"px",width:box.w+"px",height:box.h+"px"});
  }
  // A phone's field can extend past the viewport. Only reveal the notebook
  // on open or resize, never on every room update or while dragging.
  function revealNotebook(){
    if(!visible||external||drag)return;
    layout();
    const bounds=root.getBoundingClientRect();
    if(bounds.top<0||bounds.bottom>window.innerHeight)
      root.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  window.addEventListener("resize",()=>{
    if(visible&&!external&&!document.activeElement?.closest("#room-chat"))revealNotebook();
  });
  const boardObserver=new ResizeObserver(layout);
  boardObserver.observe(board);boardObserver.observe(board.querySelector(".board-head"));
  function fitRows(){for(const item of items.values())fitArea(item.body)}
  const listObserver=new ResizeObserver(fitRows);
  listObserver.observe(scroller);

  function controls(){
    toggle.textContent=external?"메모 창 보기":"메모";
    toggle.setAttribute("aria-expanded",String(visible));
    toggle.title=external?"분리한 메모 창 보기":visible?"메모 닫기":"메모 열기";
    reattach.hidden=attach.hidden=!external;
    detach.hidden=expand.hidden=close.hidden=!!external;
    move.disabled=!!external||expanded;
    move.title=move.disabled?"":"드래그 또는 방향키로 이동";
    root.classList.toggle("maximized",expanded);
    root.classList.toggle("separate",!!external);
    expand.title=expanded?"이전 크기":"메모 확대";
    expand.setAttribute("aria-label",expand.title);
    root.hidden=!visible;
    refreshCounts();
    revealNotebook();
  }

  function clearRows(){
    items.clear();list.replaceChildren();jumps.replaceChildren();scroller.scrollTop=0;activeKey=null;
  }
  function mark(key,scroll=false){
    activeKey=key;
    for(const [id,{row,jump}] of items){
      const on=id===key;
      row.classList.toggle("is-active",on);
      jump.setAttribute("aria-current",String(on));
    }
    const active=items.get(key);
    if(!active||!scroll)return;
    const y=active.row.offsetTop;
    if(y<scroller.scrollTop||y+active.row.offsetHeight>scroller.scrollTop+scroller.clientHeight)
      scroller.scrollTop=Math.max(0,y-Math.max(0,(scroller.clientHeight-active.row.offsetHeight)/2));
    if(active.jump.offsetWidth)active.jump.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  function fromRow(item){
    if(!visible||!canReadMemos(current())||items.get(item.entry.target.key)!==item)return;
    const card=item.entry.card;
    if(kind!=="summary" && (card?.number??null)!==(selectedCard()?.number??null)){
      choosing=true;
      try{choose(card?.number??null)}finally{choosing=false}
    }
    mark(item.entry.target.key);
  }
  function render(room,card,force=false){
    if(!visible||!canReadMemos(room))return;
    refreshCounts();
    const {table,me}=room;
    const stamp=JSON.stringify([scope,table.id,table.fieldId,kind,kind==="slot"?table.spread:null]);
    const changed=stamp!==contentScope;
    if(changed){contentScope=stamp;clearRows()}
    const preset=table.spreads?.find(s=>s.id===table.spread);
    const subtitle=(preset?.name||"자유 배열")+" ("+table.cards.length+"장)";
    setText(caption,subtitle);
    if(external&&live(external)){
      const title="리딩 메모 | "+subtitle+" | 람타로";
      if(external.doc.title!==title)external.doc.title=title;
    }
    for(const [type,btn] of Object.entries(tabs))btn.setAttribute("aria-pressed",String(type===kind));
    root.classList.toggle("summary",kind==="summary");
    setText(hint,me.isReader?"리딩 중 자동 저장 / 항목당 1,800자\n종료 후에도 보려면 TXT로 내려받아 주세요.":"리더가 작성한 메모 (읽기 전용)");
    const rows=notebookEntries(table,kind);
    empty.hidden=!!rows.length;
    setText(empty,kind==="slot"?"스프레드 또는 자유 자리를 선택하세요.":
      me.isReader?"카드를 뽑은 후 메모를 작성할 수 있습니다.":"아직 펼친 카드가 없습니다.");
    const keys=new Set(rows.map(r=>r.target.key));
    for(const [key,item] of items){
      if(keys.has(key))continue;
      items.delete(key);item.row.remove();item.jump.remove();
    }
    rows.forEach((entry,i)=>{
      const key=entry.target.key;
      let item=items.get(key);
      if(!item){item=makeRow(entry,me.isReader,notes,fromRow);items.set(key,item)}
      if(list.children[i]!==item.row)list.insertBefore(item.row,list.children[i]||null);
      if(jumps.children[i]!==item.jump)jumps.insertBefore(item.jump,jumps.children[i]||null);
      item.update(entry);
    });
    const target=memoTarget(table,card,kind);
    const selected=card?.image??null;
    const follow=changed||force||lastCard!==selected;
    lastCard=selected;
    if(follow||!items.has(activeKey)||(!choosing&&target&&activeKey!==target.key)){
      mark(target?.key??null,follow&&!choosing);
    }
  }

  function update(room,card){
    const allowed=canReadMemos(room);
    showDrafts(allowed && room.me.isReader);
    const next=allowed?JSON.stringify([room.id,room.active.roundId,room.me.id,room.me.isReader]):"";
    toggle.hidden=!allowed;
    if(next!==scope){
      scope=next;lastCard=null;kind="card";contentScope="";
      if(visible)hide(false);
      clearRows();caption.textContent="";
    }
    alerts.observe(allowed&&!room.me.isReader?room:null);
    if(allowed&&visible)render(room,card);else refreshCounts();
  }
  function follow(card){
    if(choosing||!card||!visible||!canReadMemos(current()))return;
    if(kind==="summary"||!memoTarget(current().table,card,kind))kind="card";
    render(current(),card,true);
  }
  function open(target){
    const room=current();
    if(!canReadMemos(room))return;
    let key;
    if(target){
      const [type,n]=target.split("-");
      const index=Number(n);
      const card=type==="card"?room.table.cards.find(c=>c.number===index):
        room.table.cards.find(c=>c.slot===index&&c.parent==null);
      if(type==="card"&&!card)return;
      kind=type;
      key=memoTarget(room.table,type==="slot"?{slot:index}:card,type)?.key;
      if(!key)return;
      if(card)choose(card.number);
    }
    if(!visible){rect=null;expanded=false;visible=true;controls()}
    render(room,selectedCard(),true);
    if(external&&live(external))external.win.focus();
    if(key){mark(key,true);items.get(key)?.body.focus({preventScroll:true})}
  }
  function hide(save=true){
    if(!visible)return;
    visible=false;drag=null;
    if(external)returnHome(external,false,true);
    controls();
    clearRows();
    if(save&&notes.hasPending())void notes.flushAll();
  }
  function live(ref){
    try{return !ref.win.closed&&ref.win.document===ref.doc}catch{return false}
  }
  function returnHome(ref,show,closeWindow){
    if(!ref||external!==ref)return;
    clearInterval(ref.timer);ref.stopWatch?.();external=null;drag=null;expanded=false;rect=null;
    listObserver.disconnect();
    board.append(root);
    listObserver.observe(scroller);
    visible=show&&canReadMemos(current());
    controls();
    if(closeWindow&&live(ref))ref.win.close();
    if(visible){
      fitRows();render(current(),selectedCard(),true);
      window.focus();
    }else clearRows();
    if(notes.hasPending())void notes.flushAll();
  }
  function syncTheme(){
    if(external&&live(external))external.doc.documentElement.dataset.theme=document.documentElement.dataset.theme||"light";
  }
  new MutationObserver(syncTheme).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
  function separate(){
    if(!visible||external||!canReadMemos(current()))return;
    let win;
    try{
      const width=Math.max(450,Math.min(980,screen.availWidth-70)),height=Math.max(460,Math.min(920,screen.availHeight-110));
      win=window.open("","_blank","popup=yes,resizable=yes,scrollbars=yes,width="+width+",height="+height);
      if(!win||win===window||win.closed)throw new Error("popup");
      const doc=win.document;
      doc.documentElement.lang="ko";
      doc.addEventListener("visibilitychange",refreshCounts);
      doc.body.className="memo-window";
      doc.title="리딩 메모 | 람타로";
      const ref={win,doc};
      for(const path of ["/RahmTarot/style.css","/RahmTarot/theme.css","/RahmTarot/memo-panel.css"]){
        const sheet=doc.createElement("link");
        sheet.rel="stylesheet";sheet.href=new URL(path,location.href).href;
        sheet.onload=()=>{if(ref===external){fitRows();mark(activeKey,true)}};
        sheet.onerror=()=>{if(ref===external){returnHome(ref,true,true);notify("메모 창을 불러오지 못해 필드로 돌아왔어요.")}};
        doc.head.append(sheet);
      }
      external=ref;ref.stopWatch=watchRoomWindow(win);expanded=false;drag=null;syncTheme();
      win.addEventListener("pagehide",()=>returnHome(ref,false,false),{once:true});
      win.addEventListener("resize",()=>{if(ref===external)fitRows()});
      ref.timer=setInterval(()=>{if(!live(ref))returnHome(ref,false,false)},600);
      doc.body.append(root);
      controls();render(current(),selectedCard(),true);
      win.focus();
    }catch{
      if(external)returnHome(external,true,true);
      else if(win&&win!==window)try{win.close()}catch{}
      notify("메모창을 열 수 없습니다. 브라우저에서 이 사이트의 팝업을 허용해 주세요.");
    }
  }
  window.addEventListener("pagehide",()=>hide());
  for(const [type,btn] of Object.entries(tabs))btn.onclick=()=>{
    if(kind===type)return;
    kind=type;render(current(),selectedCard(),true);
  };
  detach.onclick=separate;
  reattach.onclick=attach.onclick=()=>returnHome(external,true,true);
  toggle.onclick=()=>{
    if(external&&live(external)){external.win.focus();return}
    if(external)returnHome(external,false,false);
    if(visible)hide();else open(alerts.first());
  };
  close.onclick=()=>{hide();toggle.focus({preventScroll:true})};
  expand.onclick=()=>{expanded=!expanded;controls();fitRows();mark(activeKey,true)};
  document.addEventListener("keydown",event=>{
    if(event.key!=="Escape"||event.isComposing||!visible||external||$("dialog").open||
       document.querySelector("#guest-toggle[aria-expanded=true],#desk-menu[aria-expanded=true],#queue-toggle[aria-expanded=true]")||
       document.querySelector(blockingMenu)||event.defaultPrevented)return;
    event.preventDefault();event.stopImmediatePropagation();close.click();
  });

  function changeRect(start,edge,dx,dy){
    const box={...start};
    if(edge==="move"){box.x+=dx;box.y+=dy}
    else{
      const right=box.x+box.w;
      if(edge==="west"){
        box.x=Math.max(10,Math.min(right-328,box.x+dx));
        box.w=right-box.x;
      }else box.w=Math.min(board.clientWidth-10-box.x,box.w+dx);
      box.h=Math.min(board.clientHeight-10-box.y,box.h+dy);
    }
    rect=floatingBounds(board.clientWidth,board.clientHeight,board.querySelector(".board-head").offsetHeight,box);
    layout();
  }
  const box=()=>({x:root.offsetLeft,y:root.offsetTop,w:root.offsetWidth,h:root.offsetHeight});
  for(const handle of [move,...root.querySelectorAll(".note-resize")]){
    const edge=handle===move?"move":handle.classList.contains("west")?"west":"east";
    handle.addEventListener("pointerdown",e=>{
      if(external||expanded||e.button!==0)return;
      e.preventDefault();handle.setPointerCapture(e.pointerId);
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:box()};
    });
    handle.addEventListener("pointermove",e=>{
      if(drag?.id===e.pointerId)changeRect(drag.start,edge,e.clientX-drag.x,e.clientY-drag.y);
    });
    handle.addEventListener("lostpointercapture",()=>{drag=null});
    handle.addEventListener("keydown",e=>{
      if(external||expanded||!e.key.startsWith("Arrow"))return;
      e.preventDefault();e.stopPropagation();
      changeRect(box(),edge,e.key==="ArrowLeft"?-16:e.key==="ArrowRight"?16:0,e.key==="ArrowUp"?-16:e.key==="ArrowDown"?16:0);
    });
  }
  return {update,open,follow,visible:()=>visible};
}
