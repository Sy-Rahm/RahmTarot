import {leaveMessage,showQuestionStatus} from "./question-status.js";
import {reissueInvite} from "./gate.js";
import {syncScope} from "./scope-control.js";

import {spreadLabel, participantDefaults} from "./spread-families.js";
import { setupMemoPanel } from "./memo-panel.js";
import { setupReadingExport } from "./reading-export-dialog.js";
import { setupSpreadPicker } from "./spread-picker.js";

import { setupReaderGuide } from "./reader-guide.js";
import { addSaveWarning, refreshSaveWarning } from "./download-history.js";
import { renderGuestList } from "./guest-list.js";
import { rememberSpread } from "./spread-preferences.js";
const $=id=>document.getElementById(id);
function el(tag,content){const node=document.createElement(tag);if(content!==undefined)node.textContent=content;return node;}
function button(label,style="outline"){const node=el("button",label);node.className=style;node.type="button";return node;}
let memoPanel=null, privateField=false;
let refreshFan=null;
let refreshSpreadPicker=null;
let refreshParticipants=null;
let refreshGuestPrompt=null;
let fanQueue=null;
let roomBusy=false;
let wasQuestioner=false;
let startGuest=null;
let promptedResult=null;
let queueStamp="", lastOwnQuestion;
let refreshExport=null;
function updateText(id,text){
  const target=$(id);
  if(target.textContent!==text)target.textContent=text;
}
function setQuestionExpanded(expanded){
  $("pinned").classList.toggle("question-expanded",expanded);
  $("question-toggle").setAttribute("aria-expanded",String(expanded));
  updateText("question-toggle",expanded?"질문 접기":"질문 전체 보기");
}
function fitQuestion(){
  const pinned=$("pinned");
  if(!pinned.clientWidth)return;
  const lineHeight=parseFloat(getComputedStyle(pinned).lineHeight);
  const needsToggle=pinned.scrollHeight>Math.ceil(2*lineHeight)+1;
  $("question-toggle").hidden=!needsToggle;
  if(!needsToggle&&pinned.classList.contains("question-expanded"))setQuestionExpanded(false);
}
function filledSlots(table){
  return new Set(table.cards.filter(card=>!card.parent&&Number.isInteger(card.slot)).map(card=>card.slot));
}
function setSpreadSelection(table, requested) {
  const selected=table.spreads.find(s=>s.id===requested);
  const caption=selected?spreadLabel(selected):"자유 배열";
  updateText("spread-active",caption);
  $("find-spread").title="스프레드 선택 ("+caption+")";
  $("position-numbers").hidden=!selected;
  $("position-numbers").setAttribute("aria-pressed",String(!!table.positionNumbers));
  $("position-numbers").title=table.positionNumbers?"자리 이름 다시 표시":"자리 이름 대신 번호만 표시";
}
export function nextOpenSlot(table){
  if(!table?.slots?.length)return -1;
  if(Number.isInteger(table.nextSlot))return table.slots[table.nextSlot] ? table.nextSlot : -1;
  const filled=filledSlots(table);
  return table.slots.findIndex((_,index)=>!filled.has(index));
}
export function showRoom(room,card,busy){
  if(!room?.joined)return;
  roomBusy=busy;
  refreshSaveWarning(room);
  refreshExport?.(room);
  fanQueue?.setBusy(busy);
  $("room-panel").hidden=false; const {me,active,queue,table}=room;
  const pendingSave=active?.pendingSave===true;
  if(pendingSave && !busy && promptedResult!==active.roundId){
    promptedResult=active.roundId;
    queueMicrotask(()=>{
      if(promptedResult===active.roundId && !roomBusy)$("finish-round").click();
    });
  }else if(!pendingSave)promptedResult=null;
  document.body.classList.toggle("waiting-room",!active);
  $("reading-tools").hidden=!table;
  $("spread-settings").hidden=!me.isReader;
  $("guest-spread").hidden=me.isReader;
  $("desk-menu").hidden=!table;
  memoPanel?.update(room,card);
  $("queue-toggle").hidden=!active;
  updateText("queue-toggle","대기 명단 "+queue.length);
  privateField=active ? !!active.privateField : !!room.nextPrivateField;
  const legacyPublic=!!active && !privateField && !active.memosPublic;
  const reversal=$("reversal-switch"),enabled=room.allowReversed!==false;
  reversal.hidden=!me.isReader || !table;
  reversal.disabled=!table || busy || !!table.locked;
  reversal.setAttribute("aria-checked",String(enabled));
  reversal.title=table?.locked?"필드 잠금 중":enabled?"새로 뽑는 카드에 역방향을 포함합니다.":"새로 뽑는 카드는 모두 정방향입니다.";
  const status=enabled?"켬":"끔";
  if(reversal.lastElementChild.textContent!==status)reversal.lastElementChild.textContent=status;
  $("direction-badge").hidden=me.isReader||!table;
  updateText("direction-badge",enabled?"역방향 켬":"정방향만");
  const privacy=$("field-visibility");
  privacy.hidden=!me.isReader||pendingSave;
  syncScope(me.isReader,!!table,privateField,legacyPublic,busy||pendingSave);
  $("visibility-label").querySelector("small").textContent=legacyPublic?"메모 제외":"카드와 메모";
  updateText("cards-public",legacyPublic?"메모까지 공개":"방 전체");
  $("cards-private").disabled=$("cards-public").disabled=busy||!me.isReader;
  $("cards-private").setAttribute("aria-pressed",String(privateField));
  $("cards-public").setAttribute("aria-pressed",String(!privateField&&!legacyPublic));
  const own=queue.find(entry=>entry.memberId===me.id);
  const pending=me.isReader?queue[0]:own;
  const guests=room.members.filter(member=>!member.isReader);
  const roles=["리더 "+room.reader.nickname+(me.isReader?" (나)":"")];
  renderGuestList(room);
  if(!me.isReader)roles.push(me.nickname+" (나)");
  updateText("title",room.name);
  $("invite-room").hidden = !me.isReader;
  updateText("lead",roles.join(", "));
  const oldQuestion=$("pinned").textContent;
  showQuestionStatus(room,own,updateText);
  if($("pinned").textContent!==oldQuestion)setQuestionExpanded(false);
  fitQuestion();
  const pinnedMember=(!active||active.readerOnly)?pending?.memberId:null;
  const canStart=me.isReader&&(!active||active.readerOnly);
  const key=JSON.stringify([queue,pinnedMember,canStart,busy]);
  if(key!==queueStamp){
    queueStamp=key;const list=$("wait-list");list.replaceChildren();
    queue.forEach((entry,i)=>{
      const li=el("li");
      li.append(el("span",String(i+1).padStart(2,"0")),el("strong",entry.nickname));
      if(entry.question&&entry.memberId!==pinnedMember)li.append(el("small",entry.question));
      if(canStart && queue.length>1){
        const start=button("이 질문 시작"); start.disabled=busy;
        start.onclick=()=>startGuest?.(entry.memberId);
        li.append(start);
      }
      list.append(li);
    });
  }
  updateText("queue-count",queue.length+"명");$("queue-empty").hidden=queue.length>0;
  $("reader-start").hidden=!me.isReader||Boolean(active);$("reader-start").disabled=busy;
  $("next-person").hidden=!me.isReader||Boolean(active&&!active.readerOnly)||!queue.length;$("next-person").disabled=busy||!queue.length;
  $("edit-question").hidden=!me.isReader||!active||active.readerOnly||pendingSave;
  $("edit-question").disabled=busy;
  $("finish-round").hidden=!me.isReader||!active;$("finish-round").disabled=busy;
  updateText("finish-round",active?.readerOnly?"사전 배치 마치기":"이번 질문 마치기");
  $("leave-room").hidden=me.isReader;$("leave-room").disabled=busy;
  $("remove-guest").hidden=!me.isReader||!guests.length;$("remove-guest").disabled=busy;
  $("close-room").disabled=busy;
  $("back-home").disabled=busy;
  $("back-home").title=me.isReader?"방을 닫고 메인 로비로 이동":"방에서 나가 메인 로비로 이동";
  $("ready-actions").hidden=(privacy.hidden || !!table) && $("visibility-badge").hidden && $("next-person").hidden && $("finish-round").hidden;
  const menu=$("room-management");
  const capacity=$("room-capacity");
  capacity.disabled=busy||!me.isReader;
  for(const option of capacity.options)option.disabled=Number(option.value)<room.members.length-1;
  if(!busy)capacity.value=String(room.capacity);
  menu.hidden=!me.isReader;
  if(menu.hidden)menu.open=false;
  $("new").hidden=!me.isReader||!table||pendingSave;
  const canQueue=!me.isReader&&(!active||active.readerOnly||me.id!==active.memberId);
  $("question-form").hidden=!canQueue;
  if(own?.question!==lastOwnQuestion){$("queue-question").value=own?.question || "";lastOwnQuestion=own?.question;}
  updateText("queue-submit",own?"질문 수정":room.nextQuestion?"다음 질문 등록":"질문 등록");$("withdraw").hidden=!own;
  $("queue-submit").disabled=$("withdraw").disabled=busy;
  if(wasQuestioner&&!active&&canQueue&&!$("room-chat")?.contains(document.activeElement))$("queue-question").focus();
  wasQuestioner=Boolean(active&&active.memberId===me.id);
  refreshSpreadPicker?.(room,busy);
  refreshParticipants?.(room);
  refreshGuestPrompt?.(room);
  const lock=$("field-lock");
  lock.hidden=!me.isReader||!table||pendingSave;
  lock.disabled=busy||pendingSave;
  lock.setAttribute("aria-pressed",String(!!table?.locked));
  updateText("field-lock",table?.locked?"잠금 해제":"필드 잠금");
  lock.title="카드 뽑기, 이동, 회전, 배열 변경과 필드 초기화를 잠급니다.";
  $("lock-badge").hidden=me.isReader||!table?.locked;
  $("board").classList.toggle("field-locked",!!table?.locked);
  if(!table)return;
  if(refreshFan && $("dialog").open)refreshFan(table);
  const preset=table.spreads.find(s=>s.id===table.spread);
  if(me.isReader){
    setSpreadSelection(table,table.spread);
    $("arrange").hidden=table.cards.length<2;
  }else{
    updateText("current-spread",preset ? spreadLabel(preset) : "자유 배열");
  }
  $("group-members").hidden=!me.isReader||!preset?.participantCount;
  $("group-members").disabled=busy||table.locked;
  $("add-slot").hidden=!me.isReader;
  $("add-slot").disabled=busy||table.locked||Boolean(table.holding);
  $("find-spread").disabled=$("position-numbers").disabled=$("arrange").disabled=!me.isReader||busy||table.locked||Boolean(table.holding);
  $("add-clarifier").hidden=!!table.locked;
  $("add-clarifier").disabled=!me.canEdit||table.locked||busy||!card||Boolean(card.parent)||table.holding||!table.remaining;
  $("export-reading").disabled=!table.cards.length&&!active.question&&!table.summary&&!table.slots.some(s=>s.note)&&!me.isReader;
}

function drawPhase(table,slot){
  if(slot<0)return "done";
  if(table.slots[slot]?.custom)return "custom";
  const size=table.spreads.find(spec=>spec.id===table.spread)?.count||0;
  return slot<size?"preset":"extra";
}
function createFanQueue(current,action,notify){
  const pending=new Map();
  let sending=false,busy=false,lastError=null;

  function refresh(){
    const live=current()?.table;
    if(live&&$("dialog").open)refreshFan?.(live);
  }
  async function drain(){
    if(sending||busy)return;
    sending=true;
    try{
      for(const [choice,request] of pending){
        if(busy)break;
        const room=current(),live=room?.table;
        const slot=nextOpenSlot(live), index=live?.deckChoices?.indexOf(choice)??-1;
        let message="";
        if(live?.id!==request.id||live.locked||!room?.me.canEdit||live.spread!==request.spread){
          message="리딩이나 배열이 바뀌어 이전에 고른 카드를 놓을 수 없어요.";
        }else if(index<0){
          message="덱이 바뀌어 선택한 카드가 사라졌어요. 다른 카드를 골라주세요.";
        }else if(live.holding||drawPhase(live,slot)!==request.phase){
          message="선택한 카드를 놓을 빈자리가 바뀌었어요. 필드를 확인해 주세요.";
        }else{
          // The server locates the chosen back even if the peer draws between this check and receipt.
          try{
            const ok=await action("draw-slot",{choice,index,slot,spread:live.spread,revision:live.revision});
            if(!ok)message=$("notice").textContent||"선택한 카드를 놓지 못했어요. 필드를 확인해 주세요.";
          }catch{message="카드 배치를 확인하지 못했어요. 필드를 확인해 주세요.";}
        }
        if(message){lastError={...request,message};notify(message);}
        pending.delete(choice);
        refresh();
      }
    }finally{sending=false;}
  }
  return {
    open(){if(!pending.size)lastError=null;},
    setBusy(value){
      busy=value;
      if(!busy&&!sending&&pending.size)queueMicrotask(drain);
    },
    has:choice=>pending.has(choice),
    count:live=>live.deckChoices.reduce((count,choice)=>count+Number(pending.has(choice)),0),
    error:live=>lastError?.id===live.id&&lastError.spread===live.spread?lastError.message:"",
    add(choice,live,phase){
      if(pending.has(choice))return;
      lastError=null;
      pending.set(choice,{id:live.id,spread:live.spread,phase});
      refresh();
      void drain();
    }
  };
}

function openFan({current,queue,modal,notify,action}){
  const board=current().table, dialog=$("dialog");
  queue.open();
  const deck=el("div"),track=el("div"),hint=el("p"),bar=el("div"),remaining=el("span");
  const previous=button("‹","fan-scroll"),next=button("›","fan-scroll"),done=button("필드 보기","outline");
  deck.className="fan";track.className="fan-track";bar.className="fan-bar";
  deck.setAttribute("role","group");deck.setAttribute("aria-label","가로로 펼친 덱");
  hint.className="fan-status";hint.setAttribute("role","status");
  previous.setAttribute("aria-label","이전 카드들 보기");next.setAttribute("aria-label","다음 카드들 보기");
  const shuffle=button("남은 덱 섞기","outline");
  shuffle.onclick=async()=>{
    const live=current().table;
    if(!live || roomBusy || live.locked || queue.count(live) || live.fieldId!==board.fieldId)return;
    if(await action("shuffle"))notify("남은 덱을 섞었어요.");
  };
  deck.append(track);bar.append(remaining,shuffle,previous,next,done);
  const preset=board.spreads.find(s=>s.id===board.spread)?.count||0;
  const phase=drawPhase(board,nextOpenSlot(board));
  const fillingPreset=phase==="preset";
  let cards=[];
  function finish(message){
    dialog.close();
    const field=$("surface");
    field.focus({preventScroll:true});
    const rect=field.getBoundingClientRect();
    if(rect.bottom<=0||rect.top>=innerHeight)field.scrollIntoView({block:"nearest"});
    if(message)notify([queue.error(board),message].filter(Boolean).join(" "));
  }
  done.onclick=()=>finish();
  function setArrows(){
    previous.disabled=deck.scrollLeft<1;
    next.disabled=deck.scrollLeft+deck.clientWidth>=deck.scrollWidth-1;
  }
  function page(direction){
    deck.scrollBy({left:direction*Math.max(120,Math.round(deck.clientWidth*.75)),
      behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
  }
  previous.onclick=()=>page(-1);next.onclick=()=>page(1);
  deck.addEventListener("scroll",setArrows,{passive:true});
  const sizeObserver=new ResizeObserver(setArrows);
  sizeObserver.observe(deck);sizeObserver.observe(track);
  dialog.addEventListener("close",()=>sizeObserver.disconnect(),{once:true});
  deck.addEventListener("wheel",event=>{
    if(event.ctrlKey||event.shiftKey||Math.abs(event.deltaY)<=Math.abs(event.deltaX))return;
    const unit=event.deltaMode===1?16:event.deltaMode===2?deck.clientWidth:1;
    const offset=deck.scrollLeft;
    deck.scrollLeft+=event.deltaY*unit;
    if(deck.scrollLeft!==offset)event.preventDefault();
  },{passive:false});
  let pan=null, suppressClick=false;
  deck.addEventListener("pointerdown",event=>{
    suppressClick=false;
    if(event.pointerType==="mouse"&&event.isPrimary&&event.button===0)
      pan={id:event.pointerId,x:event.clientX,left:deck.scrollLeft};
  });
  deck.addEventListener("pointermove",event=>{
    if(!pan||event.pointerId!==pan.id)return;
    if(!(event.buttons&1)){pan=null;return;}
    const distance=event.clientX-pan.x;
    if(!suppressClick&&Math.abs(distance)<6)return;
    if(!suppressClick){
      suppressClick=true;deck.setPointerCapture(event.pointerId);deck.classList.add("panning");
    }
    deck.scrollLeft=pan.left-distance;
  });
  function endPan(){pan=null;deck.classList.remove("panning");}
  deck.addEventListener("pointerup",endPan);
  deck.addEventListener("pointercancel",endPan);
  deck.addEventListener("lostpointercapture",endPan);
  function selectFocus(card){
    const last=track.querySelector('[tabindex="0"]');
    if(last!==card){if(last)last.tabIndex=-1;card.tabIndex=0;}
  }
  function focusAt(index){
    const card=cards[Math.min(cards.length-1,Math.max(0,index))];
    if(!card)return;
    selectFocus(card);
    card.focus({preventScroll:true});
    card.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  function labelOf(live,slot){
    const s=live.slots[slot];
    if(!s)return preset?"추가 카드 "+(slot+1-preset):(slot+1)+"번 자리";
    if(live.spread==="priestess" && slot===8)return "9번 비밀(앞의 여덟 장을 읽은 뒤 메이저만 해석)";
    return !live.spread||s.extra||live.positionNumbers?s.name:(slot+1)+"번 "+s.name;
  }
  function liftCard(card){
    if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const back=el("span");
    back.className="fan-picked";
    back.setAttribute("aria-hidden","true");
    back.style.left=card.offsetLeft+"px";back.style.top=card.offsetTop+"px";
    track.prepend(back);
    const lift=back.animate([{transform:"translateY(-8px)",opacity:1},{transform:"translateY(-36px)",opacity:0}],
      {duration:200,easing:"ease-out"});
    lift.finished.then(()=>back.remove(),()=>back.remove());
  }
  function projectedSlot(live){
    const occupied=filledSlots(live);
    let pending=queue.count(live);
    for(let i=0;i<live.slots.length;i++){
      if(!live.slots[i].custom||occupied.has(i))continue;
      if(pending===0)return i;
      occupied.add(i);pending--;
    }
    let index=0;
    while(occupied.has(index)||pending>0){
      if(!occupied.has(index))pending--;
      index++;
    }
    return index;
  }
  function update(live){
    if(!deck.isConnected||!dialog.open)return;
    if(live.locked){finish("리더가 필드를 잠갔어요.");return;}
    if(live.id!==board.id||live.spread!==board.spread){finish("리딩 배열이 바뀌었어요. 새 필드를 확인해 주세요.");return;}
    if(!Array.isArray(live.deckChoices)){finish("덱 정보를 불러올 수 없어요. 연결 상태를 확인해 주세요.");return;}
    const slot=nextOpenSlot(live);
    if(drawPhase(live,slot)!==phase){
      const done=fillingPreset&&live.slots.slice(0,preset).every((_,i)=>filledSlots(live).has(i));
      finish(done?"전체 "+preset+"자리를 채웠어요.":"다음 자리를 필드에서 확인해 주세요.");return;
    }
    if(live.holding||!live.remaining||slot<0){
      finish(live.holding?"손에 든 카드를 먼저 놓아주세요.":!live.remaining?"남은 카드가 없어요.":"필드에 빈자리가 없어요.");return;
    }
    if(!live.deckChoices.length && live.spread==="marseille-cross" && fillingPreset){
      finish("덱에 메이저 카드가 남아 있지 않아요. 필드의 메이저 카드를 덱에 돌려놓으면 이어서 뽑을 수 있어요.");return;
    }
    const pending=queue.count(live),target=projectedSlot(live);
    shuffle.disabled=roomBusy||pending>0||live.remaining<2;
    const placedInPreset = fillingPreset ? live.cards.filter(card =>
      !card.parent && Number.isInteger(card.slot) && card.slot < preset).length : 0;
    const prefix=pending?"[선택한 "+pending+"장 배치 중] ":fillingPreset? "["+placedInPreset+"/"+preset+"자리 배치] ":"";
    const prompt=drawPhase(live,target)!==phase||pending===live.remaining?"선택한 카드가 차례로 놓입니다.":"다음 "+labelOf(live,target)+"에 놓을 카드를 고르세요.";
    const status=[queue.error(live),prefix+prompt].filter(Boolean).join(" ");
    if(hint.textContent!==status)hint.textContent=status;
    remaining.textContent=live.spread==='marseille-cross' && fillingPreset
      ? '선택할 메이저 카드 '+live.deckChoices.length+'장' : '남은 카드 '+live.remaining+'장';
    const choices=live.deckChoices;
    if(cards.length!==choices.length||cards.some((card,i)=>card.dataset.choice!==choices[i])){
      const focusIndex=cards.indexOf(document.activeElement);
      const focusCard=cards[focusIndex];
      const existing=new Map(cards.map(card=>[card.dataset.choice,card]));
      cards=choices.map((choice,i)=>{
        let card=existing.get(choice);
        if(card)existing.delete(choice);
        else{
          card=button("","fan-card");card.tabIndex=-1;card.dataset.choice=choice;
        }
        card.dataset.index=String(i);
        card.setAttribute("aria-label",(i+1)+"번째 뒷면 선택");
        return card;
      });
      for(const card of existing.values()){
        if(queue.has(card.dataset.choice))liftCard(card);
        card.remove();
      }
      let sibling=track.querySelector(".fan-card");
      for(const card of cards){
        if(card!==sibling)track.insertBefore(card,sibling);
        sibling=card.nextElementSibling;
      }
      if(!track.querySelector('[tabindex="0"]'))selectFocus(cards[0]);
      if(focusCard&&!focusCard.isConnected)focusAt(focusIndex);
      setArrows();
    }
    for(const card of cards){
      const reserved=queue.has(card.dataset.choice);
      card.classList.toggle("picking",reserved);
      if(reserved||drawPhase(live,target)!==phase)card.setAttribute("aria-disabled","true");
      else card.removeAttribute("aria-disabled");
    }
  }
  track.addEventListener("focusin",event=>{
    if(event.target.matches(".fan-card"))selectFocus(event.target);
  });
  track.addEventListener("keydown",event=>{
    if(!event.target.matches(".fan-card"))return;
    const i=Number(event.target.dataset.index);
    const target={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:cards.length-1}[event.key];
    if(target===undefined)return;
    event.preventDefault();focusAt(target);
  });
  track.addEventListener("click",event=>{
    const card=event.target.closest(".fan-card");
    if(!card||(suppressClick&&event.detail>0))return;
    const live=current().table;
    if(!live||live.id!==board.id||live.spread!==board.spread)return;
    const choice=card.dataset.choice;
    if(!live.deckChoices.includes(choice)||queue.has(choice)||drawPhase(live,projectedSlot(live))!==phase)return;
    queue.add(choice,live,phase);
  });
  modal("덱에서 한 장 고르기",hint,deck,bar);
  refreshFan=update;
  update(board);
  if(dialog.open)focusAt(0);
}

export function setupRoomPanel({ current, selectedCard, choose, command, action, modal, notify, geometry, notes, acceptRoom }) {
  fanQueue=createFanQueue(current,action,notify);
  memoPanel=setupMemoPanel({current,selectedCard,choose,notes,notify});
  const invite = $("invite-room");

  invite.onclick=async()=>{
    const paused=invite.dataset.locked!=="true";
    if(!await command("gate",{paused}))return;
    const status=paused?"신규 입장을 제한했습니다.":"신규 입장을 허용했습니다.";
    const detail=paused?" 기존 초대 링크가 만료되었습니다.":"\n"+reissueInvite;
    notify(status+(invite.dataset.needsInvite==="true"?detail:""));
  };
  const management=$("room-management");
  const capacity=$("room-capacity");
  for(let n=1;n<=8;n++)capacity.add(new Option(n+"명",String(n)));
  capacity.onchange=async()=>{
    const n=Number(capacity.value);
    await command("capacity",{capacity:n});
    if(current()?.joined)capacity.value=String(current().capacity);
  };
  $("remove-guest").before($("new"));
  management.addEventListener("click",event=>{
    if(event.target.closest("#room-menu-items button")){
      management.open=false;
      $("room-menu-toggle").focus({preventScroll:true});
    }
  },{capture:true});
  document.addEventListener("click",event=>{
    if(management.open&&!management.contains(event.target))management.open=false;
  });
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&!event.defaultPrevented&&!$("dialog").open&&management.open){
      management.open=false;
      $("room-menu-toggle").focus({preventScroll:true});
      event.preventDefault();
    }
  });
  $("question-toggle").onclick=()=>setQuestionExpanded(!$("pinned").classList.contains("question-expanded"));
  new ResizeObserver(fitQuestion).observe($("pinned"));
  const close=()=>$("dialog").close();
  notes.setRefresh(()=>memoPanel.update(current(),selectedCard()));
  setupReaderGuide({current,selectedCard,modal,notify,acceptRoom});
  $("reversal-switch").onclick=async()=>{
    const before=current();
    if(!before?.me.isReader||!before.table||roomBusy||before.table.locked)return;
    if(notes.hasPending()&&!await notes.flushAll())return notify("저장되지 않은 메모를 확인해 주세요.");
    const {active,table,allowReversed,me}=current();
    if(!me.isReader||!active||!table||before.table.fieldId!==table.fieldId||before.allowReversed!==allowReversed||table?.locked)return;
    const enabled=allowReversed===false;
    const ok=await command("reversals",{roundId:active.roundId,fieldId:table.fieldId,revision:table.revision,enabled});
    if(ok)notify(enabled?"이후 뽑는 카드에 역방향이 포함됩니다.":"이후 뽑는 카드에만 정방향이 적용됩니다.");
  };
  $("field-lock").onclick=async()=>{
    const before=current()?.table;
    if(!before||roomBusy)return;
    if(notes.hasPending() && !await notes.flushAll())return notify("저장되지 않은 메모를 확인해 주세요.");
    const {active,table,me}=current();
    if(!me.isReader||table?.fieldId!==before.fieldId||before.locked!==table.locked)return;
    await command("lock",{roundId:active.roundId,fieldId:table.fieldId,revision:table.revision,locked:!table.locked});
  };
  $("cards-private").onclick=()=>changeVisibility(true);
  $("cards-public").onclick=()=>changeVisibility(false);
  async function changeVisibility(next){
    // A saved public field from an earlier release can opt in without hiding the cards.
    const room=current();
    if (!room?.me.isReader || roomBusy) return;
    const active=room.active;
    if(next===privateField && !(active && !next && !active.memosPublic))return;
    const change=()=>command("visibility",{roundId:active?.roundId??null,privateField:next,shareMemos:!next});
    if(!active){
      if(await change())notify(next?"다음 리딩은 참여자만 볼 수 있습니다. 종료 후 [방 전체]로 돌아갑니다.":"다음 리딩은 카드와 메모가 방 전체에 공개됩니다.");
      return;
    }
    if(next)return change();
    const row=el("div");row.className="modal-actions";
    const cancel=button("취소"),publish=button("방 전체에 공개","primary");
    cancel.onclick=close;
    publish.onclick=async()=>{publish.disabled=true;if(await change())close();else publish.disabled=false;};
    row.append(cancel,publish);
    modal("카드와 메모를 방 전체에 공개할까요?",
      el("p","대기자와 새로 입장한 게스트도 카드와 메모를 보고 저장할 수 있습니다. 이후 작성한 메모도 공개됩니다."),
      el("p","질문, 리딩 채팅, 직접 입력한 자리 이름은 참여자만 볼 수 있습니다."),row);
  }
  $("dialog").addEventListener("close",()=>{if(!$("dialog").open){refreshFan=null;}});
  function guestPrompt(title,room,memberId,message,row){
    const detail=el("p",message(room));
    modal(title,detail,row);
    refreshGuestPrompt=live=>{
      if(!detail.isConnected||!$("dialog").open){refreshGuestPrompt=null;return;}
      if(live.active?.roundId!==room.active?.roundId||!live.members.some(m=>m.id===memberId)){
        refreshGuestPrompt=null;close();return;
      }
      const text=message(live);
      if(detail.textContent!==text)detail.textContent=text;
    };
  }
  startGuest=memberId=>{
    const room=current(),active=room.active;
    const start=()=>command("next",{memberId,privateField,shareMemos:!privateField});
    if(!active?.readerOnly||!room.table?.cards.length&&!room.table?.summary&&!room.table?.slots.some(s=>s.note)||room.readingChat?.members.includes(memberId))return start();
    const guest=room.members.find(m=>m.id===memberId);
    const row=el("div");row.className="modal-actions";
    const cancel=button("취소"),apply=button("함께 시작","primary");
    cancel.onclick=close;
    apply.onclick=async()=>{
      if(current().active?.roundId!==active.roundId){close();return;}
      apply.disabled=true;if(await start())close();else apply.disabled=false;
    };
    row.append(cancel,apply);
    const name=guest?.nickname||"질문자";
    guestPrompt(name+"님의 리딩을 시작할까요?",room,memberId,live=>{
      const lines=[live.active.privateField ? "시작하면 "+name+"님도 현재 카드와 메모를 볼 수 있습니다."
        : live.active.memosPublic ? "현재 카드와 메모는 이미 방 전체에 공개돼 있습니다."
        : "카드는 이미 방 전체에 공개돼 있습니다. 시작하면 "+name+"님도 메모를 볼 수 있습니다."];
      if(live.readingChat?.members.some(id=>id!==live.me.id&&id!==memberId))lines.push("지정한 게스트도 질문을 볼 수 있습니다.");
      if(live.readingChat?.messages.length&&!live.readingChat.members.includes(memberId))lines.push("이전 리딩 채팅은 사라집니다.");
      return lines.join(" ");
    },row);
  };
  $("question-form").onsubmit=e=>{e.preventDefault();return command("queue",{question:$("queue-question").value});};
  $("withdraw").onclick=()=>command("withdraw");
  async function confirmDeparture(remove,guest){
    if(remove && notes.hasPending() && !await notes.flushAll())return notify("저장되지 않은 메모를 확인해 주세요.");
    const room=current(),member=remove?guest:room.me;
    if(!member)return;
    const active=room.active?.memberId===member.id;
    const data={memberId:member.id,roundId:active?room.active.roundId:null,revision:active?room.table.revision:undefined};
    const yes=button(remove?"내보내기":"방 나가기","primary"),stay=button("취소");
    const row=el("div");row.className="modal-actions";row.append(stay,yes);
    stay.onclick=close;
    yes.onclick=async()=>{
      yes.disabled=true;
      const ok=await command(remove?"remove-guest":"leave",data);
      if(row.isConnected&&$("dialog").open)close();
      if(ok&&remove)notify(member.nickname+" 님이 방에서 나갔어요.");
    };
    const endsReading=remove&&active&&!room.table.spread?.startsWith("group-");
    if(endsReading)addSaveWarning(room,false,row,yes);
    guestPrompt(remove?member.nickname+" 님을 내보낼까요?":"방을 나갈까요?",room,member.id,live=>{
      if(!remove)return leaveMessage(live);
      if(live.active?.memberId===member.id&&!live.table.spread?.startsWith("group-"))
        return "질문자를 내보내면 리딩이 종료됩니다. 카드와 메모는 다시 열 수 없습니다.";
      const participating=live.readingChat?.members.includes(member.id);
      const lines=[participating?"이 게스트를 내보내도 리딩은 계속됩니다.":"이 게스트의 연결이 종료됩니다."];
      if(participating&&live.readingChat.messages.length)lines.push("참여자가 바뀌면 이전 리딩 채팅은 사라집니다.");
      if(live.queue.some(entry=>entry.memberId===member.id))lines.push("대기 명단에서 이 게스트의 질문이 삭제됩니다.");
      return lines.join(" ");
    },row);
  }
  $("leave-room").onclick=()=>confirmDeparture(false);
  $("remove-guest").onclick=()=>{
    const guests=current().members.filter(member=>!member.isReader);
    if(guests.length===1)return confirmDeparture(true,guests[0]);
    const list=el("div");list.className="guest-picker";
    for(const guest of guests){
      const target=button(guest.nickname);
      target.onclick=()=>confirmDeparture(true,guest); list.append(target);
    }
    modal("내보낼 게스트 선택",list);
  };
  // The lobby action shares the same download checks and server acknowledgement as room management.
  $("back-home").onclick=()=>{
    const room=current();
    if(!room?.joined||roomBusy)return;
    if(room.me.isReader)return confirmClosure(true);
    return confirmDeparture(false);
  };
  $("close-room").onclick=()=>confirmClosure(false);
  async function confirmClosure(toLobby){
    if(notes.hasPending() && !await notes.flushAll())return notify("저장되지 않은 메모를 확인해 주세요.");
    const room=current(),data={roundId:room.active?.roundId??null,revision:room.table?.revision,baseQuestion:room.active?.question};
    const row=el("div");row.className="modal-actions";
    const cancel=button("취소"), end=button(toLobby?"방 닫고 나가기":"방 닫기","primary");
    row.append(cancel,end);cancel.onclick=close;
    addSaveWarning(room,false,row,end);
    end.onclick=async()=>{end.disabled=true;if(!await command("close",data))close();};
    modal(toLobby?"방을 닫고 메인 로비로 이동할까요?":"방을 닫을까요?",
      el("p","방을 닫으면 모든 게스트가 퇴장합니다. 종료된 방은 다시 열 수 없습니다."),row);
  }
  $("reader-start").onclick=()=>command("start-reader",{privateField,shareMemos:!privateField});
  $("next-person").onclick=()=>startGuest(current().queue[0]?.memberId);
  $("edit-question").onclick=()=>{
    const {roundId,question}=current().active;
    let baseQuestion=question;
    const form=el("form"), field=el("textarea"), heading=el("label","현재 질문");
    form.className="question-editor";
    field.id="edit-question-text"; field.maxLength=400; field.required=true; field.value=question;
    heading.htmlFor=field.id;
    const feedback=el("p"); feedback.className="question-feedback"; feedback.setAttribute("role","status");
    const row=el("div"), cancel=button("취소"), save=button("저장","primary");
    row.className="modal-actions"; save.type="submit"; row.append(cancel,save);
    cancel.onclick=close;
    form.append(heading,field,feedback,row);
    form.onsubmit=async event=>{
      event.preventDefault();
      const value=field.value.trim();
      if(!value){feedback.textContent="질문을 입력해 주세요.";field.focus();return;}
      if(save.disabled)return;
      save.disabled=true;
      const ok=await command("edit-question",{roundId,baseQuestion,question:value});
      if(!form.isConnected||!$("dialog").open)return;
      if(ok){close();notify("질문을 수정했어요.");return;}
      const active=current().active;
      if(active?.roundId!==roundId){feedback.textContent="이 리딩이 끝났어요.";return;}
      if(active.question!==baseQuestion){
        baseQuestion=active.question;
        feedback.textContent="다른 창에서 저장한 질문: "+baseQuestion+"\n입력한 내용을 확인한 뒤 다시 저장해 주세요.";
      }else{
        feedback.textContent="질문을 저장하지 못했어요. 연결 상태를 확인한 뒤 다시 시도해 주세요.";
      }
      save.disabled=false;
    };
    modal("질문 수정",form);
    field.focus();
  };
  $("finish-round").onclick=async()=>{
    const round=current()?.active?.roundId;
    if(notes.hasPending() && !await notes.flushAll())return notify("저장되지 않은 메모를 확인해 주세요.");
    if(!round || current()?.active?.roundId!==round)return;
    const room=current(), {roundId,memberId,readerOnly,pendingSave}=room.active;
    let revision=room.table.revision, baseQuestion=room.active.question;
    const label=pendingSave?"종료":readerOnly?"사전 배치 마치기":"이번 질문 마치기";
    const feedback=el("p");
    feedback.className="question-feedback";feedback.setAttribute("role","alert");
    const yes=button(label,"primary");yes.onclick=async()=>{
      yes.disabled=true;
      const ok=await command("finish",{roundId,revision,baseQuestion});
      if(!yes.isConnected||!$("dialog").open)return;
      if(ok){close();return;}
      const latest=current();
      if(latest.active?.roundId!==roundId || latest.active.memberId!==memberId){
        feedback.textContent="리딩이 바뀌었어요. 현재 질문을 다시 확인해 주세요.";
        return;
      }
      if(latest.table.revision!==revision || latest.active.question!==baseQuestion){
        feedback.textContent="확인하는 동안 필드나 질문이 변경되어 종료하지 않았어요. 변경된 상태로 마치려면 다시 눌러 주세요.";
        revision=latest.table.revision;
        baseQuestion=latest.active.question;
      row.replaceChildren(stay,yes);yes.className="primary";yes.textContent=label;
      addSaveWarning(latest,false,row,yes);
      yes.disabled=false;return;
      }else{
        feedback.textContent="종료하지 못했어요. 연결 상태를 확인한 뒤 다시 시도해 주세요.";
      }
      yes.textContent="다시 마치기";
      yes.disabled=false;
    };
    const stay=button(pendingSave?"결과 확인":"계속 리딩");stay.onclick=close;
    const row=el("div");row.className="modal-actions";row.append(stay,yes);
    addSaveWarning(room,false,row,yes);
    if(pendingSave){
      modal("질문자가 퇴장했습니다.",el("p","종료 전까지 리더만 카드와 메모를 저장할 수 있습니다."),feedback,row);
    }else{
      modal(readerOnly?"사전 배치를 마칠까요?":"이번 질문을 마칠까요?",el("p",readerOnly
        ?"사전 배치를 마치면 지금 펼친 카드와 메모를 다시 열 수 없습니다."
        :"이번 질문을 마치면 카드와 메모를 다시 열 수 없습니다. 방은 유지됩니다."),feedback,row);
    }
  };
  const chooseSpread=$("find-spread");
  function applied(id){
    rememberSpread(id);
    refreshSpreadPicker?.(current(),roomBusy);
    if(current()?.table)setSpreadSelection(current().table,id);
  }
  async function arrange(spread,{reposition=false,keepGroup=false,confirmed=false,template}={}){
    const room=current(),table=room?.table;
    if(!room?.me.isReader||!table||table.locked||roomBusy)return;
    const spec=template || table.spreads.find(s=>s.id===spread);
    const restore=()=>{const t=current()?.table;if(t)setSpreadSelection(t,t.spread);};
    if(spread!=="order" && (!spec || (spec.archived&&table.spread!==spread))){restore();return;}
    if(!reposition && (table.spread||"order")===spread){restore();return;}
    const people=table.participants||[];
    const sameGroup=keepGroup && people.length===spec?.participantCount &&
      people.every(m=>room.members.some(g=>g.id===m.id));
    if(spec?.participantCount && !reposition && !sameGroup){restore();selectParticipants(spec);return;}
    if(people.length && !spec?.participantCount && !confirmed){
      restore();
      const row=el("div");row.className="modal-actions";
      const cancel=button("취소"),yes=button("개인 배열로 전환","primary");
      cancel.onclick=close;
      yes.onclick=()=>{
        close();
        const live=current();
        if(live?.table?.fieldId!==table.fieldId || live.active?.roundId!==room.active.roundId)
          return notify("참여자나 리딩이 바뀌었어요. 다시 선택해 주세요.");
        void arrange(spread,{confirmed:true,template});
      };
      row.append(cancel,yes);
      modal("다인 지정을 해제할까요?",el("p","참여자 지정을 해제하면 질문자 외의 게스트는 리딩에서 빠져요. 대화 상대가 달라지면 리딩 채팅이 새로 시작되고 이전 대화는 돌아오지 않아요."),row);
      cancel.focus();
      return;
    }
    const data={spread,reposition,...(template?{template}:{})};
    if(spec?.majorOnly && !reposition){
      const minors=table.cards.filter(c=>c.family==="마이너 아르카나");
      if(minors.length){
        const row=el("div");row.className="modal-actions";
        const cancel=button("취소"),yes=button("돌려놓고 적용","primary");
        cancel.onclick=close;
        yes.onclick=async()=>{
          const live=current()?.table;
          if(!live||live.fieldId!==table.fieldId||live.revision!==table.revision||live.locked||live.holding){
            close();notify("필드가 바뀌었어요. 배열을 다시 골라 주세요.");return;
          }
          yes.disabled=true;cancel.disabled=true;
          close();
          if(await action("arrange",{...data,fieldId:table.fieldId,returnMinors:minors.map(c=>c.number)})){
            applied(spread);notify("배열 적용 완료");
          }else restore();
        };
        row.append(cancel,yes);
        modal("마이너 "+minors.length+"장을 덱에 돌려놓을까요?",
          el("p","메이저 카드만 필드에 남습니다."),
          el("p","마이너 카드는 메모와 함께 덱으로 돌아갑니다."),row);
        cancel.focus();return;
      }
    }
    if(spec?.participantCount)data.memberIds=table.participants.map(p=>p.id);
    if(await action("arrange",data)){
      if(current()?.active?.roundId!==room.active.roundId)return;
      applied(spread);
      notify(reposition?"뽑은 순서로 정렬 완료":spec?"배열 적용 완료":"자유 배열 적용 완료");
    }else restore();
  }
  $("position-numbers").onclick=()=>{
    const table=current()?.table;
    if(table?.spread)action("position-numbers",{enabled:!table.positionNumbers,spread:table.spread,fieldId:table.fieldId});
  };
  refreshSpreadPicker=setupSpreadPicker({current,modal,onFavorite(stored){
    if(current()?.table)setSpreadSelection(current().table,current().table.spread);
    if(!stored)notify("브라우저 저장 공간을 사용할 수 없어요.");
  },onChoose(spec,fromRow){
    void arrange(spec.id,{keepGroup:fromRow,template:spec.template});
    if(!$("dialog").open)chooseSpread.focus({preventScroll:true});
  }});
  function selectParticipants(spec){
    const room=current();
    if(!room?.me.isReader||!room.table)return;
    let guests=room.members.filter(member=>!member.isReader);
    if(guests.length<spec.participantCount){
      notify("이 배열에는 게스트 "+spec.participantCount+"명이 필요합니다.");return;
    }
    const form=el("form");form.className="participant-form";
    const summary=el("p",spec.name+" ("+spec.count+"장)");
    const inputs=[];
    const previous=room.table.participants||[];
    const defaults=participantDefaults(previous,guests,spec.participantCount);
    const viewers=el("p");viewers.className="participant-audience";viewers.setAttribute("aria-live","polite");
    const audienceNote=el("p");
    audienceNote.setAttribute("aria-live","polite");
    form.append(summary,audienceNote);
    for(let i=0;i<spec.participantCount;i++){
      const label=el("label","참여자 "+String.fromCharCode(65+i)),select=el("select");
      select.required=true;select.append(new Option("게스트 선택",""));
      for(const guest of guests)select.append(new Option(guest.nickname,guest.id));
      select.value=defaults[i];
      label.append(select);form.append(label);inputs.push(select);
    }
    form.append(viewers);
    const feedback=el("p");feedback.setAttribute("role","status");
    const row=el("div");row.className="modal-actions";
    const cancel=button("취소"),apply=button("참여자와 배열 적용","primary");apply.type="submit";
    let submitting=false;
    row.append(cancel,apply);form.append(feedback,row);
    cancel.onclick=close;
    let hasMessages=false;
    const refresh=()=>{
      const live=current();
      const picked=inputs.map(select=>select.value);
      const asker=live.active.memberId;
      const audience=guests.filter(g=>g.id===asker||picked.includes(g.id));
      const names=audience.map(g=>g.nickname+(g.id===asker?"(질문자)":""));
      const before=new Set(live.readingChat?.members||[live.me.id]);
      const added=audience.some(g=>!before.has(g.id));
      const changed=added||before.size!==audience.length+1;
      hasMessages=!!live.readingChat?.messages.length;
      const lines=[];
      if(added)lines.push(live.active.readerOnly?"새 참여자도 현재 카드와 메모를 볼 수 있습니다.":"새 참여자도 현재 질문과 카드, 메모를 볼 수 있습니다.");
      lines.push("지정한 자리를 확인해 주세요.");
      if(changed&&hasMessages&&picked.every(Boolean))lines.push("대화 상대가 바뀌면 이전 리딩 채팅은 사라집니다.");
      audienceNote.textContent=lines.join(" ");
      viewers.textContent="[질문과 리딩 채팅] 리더"+(names.length?", "+names.join(", "):"")+
        (asker&&!picked.includes(asker)&&guests.some(g=>g.id===asker)?"\n질문자는 리딩 채팅에 계속 참여합니다. 카드는 리더와 지정한 게스트만 조작할 수 있습니다.":"")+
        (live.active.memosPublic?"\n카드와 메모는 방 전체에 공개돼 있습니다.":"");
      for(const select of inputs){
        for(const option of select.options)option.disabled=Boolean(option.value&&option.value!==select.value&&picked.includes(option.value));
      }
      apply.disabled=submitting||picked.some(id=>!id)||new Set(picked).size!==picked.length;
    };
    form.addEventListener("change",refresh);refresh();
    refreshParticipants=live=>{
      if(!form.isConnected||!$("dialog").open){refreshParticipants=null;return;}
      if(submitting)return;
      if(!live.me.isReader||live.active?.roundId!==room.active.roundId||
          live.table?.fieldId!==room.table.fieldId||live.table.locked||
          live.active.memberId!==room.active.memberId||live.active.privateField!==room.active.privateField||
          live.active.memosPublic!==room.active.memosPublic){
        close();notify("필드나 공개 범위가 바뀌었어요. 다시 확인해 주세요.");return;
      }
      const present=live.members.filter(member=>!member.isReader);
      if(present.length===guests.length&&present.every((g,i)=>g.id===guests[i].id&&g.nickname===guests[i].nickname)){
        if(hasMessages!==!!live.readingChat?.messages.length)refresh();
        return;
      }
      guests=present;
      for(const select of inputs){
        const id=select.value;
        select.replaceChildren(new Option("게스트 선택",""),...guests.map(g=>new Option(g.nickname,g.id)));
        select.value=guests.some(g=>g.id===id)?id:"";
      }
      feedback.textContent=guests.length<spec.participantCount?"이 배열에는 게스트 "+spec.participantCount+"명이 필요합니다.":"";
      refresh();
    };
    form.onsubmit=async event=>{
      event.preventDefault();
      if(apply.disabled)return;
      const live=current();
      if(!live?.me.isReader||live.table?.fieldId!==room.table.fieldId||live.active?.memberId!==room.active.memberId||live.active?.memosPublic!==room.active.memosPublic||live.active?.privateField!==room.active.privateField){close();notify("필드나 공개 범위가 바뀌었어요. 다시 확인해 주세요.");return;}
      submitting=apply.disabled=true;
      const ok=await action("arrange",{spread:spec.id,memberIds:inputs.map(select=>select.value)});
      submitting=false;
      if(!form.isConnected||!$("dialog").open)return;
      if(ok){applied(spec.id);close();notify("참여자 및 배열 적용 완료");}
      else{feedback.textContent=$("notice").textContent;refreshParticipants?.(current());refresh();}
    };
    $("dialog").addEventListener("close",()=>{if(current()?.table)setSpreadSelection(current().table,current().table.spread);},{once:true});
    modal("다인 리딩 참여자",form);
  }
  $("group-members").onclick=()=>{
    const table=current().table,spec=table.spreads.find(s=>s.id===table.spread);
    if(spec?.participantCount)selectParticipants(spec);
  };
  $("arrange").onclick=()=>arrange(current()?.table?.spread||"order",{reposition:true});
  $("add-clarifier").onclick=()=>action("clarifier",{number:selectedCard()?.number});
  $("wide-fan").onclick=()=>openFan({current,queue:fanQueue,modal,notify,action});
  refreshExport=setupReadingExport({current,modal,notify,geometry,notes,acceptRoom});
  return memoPanel;
}
