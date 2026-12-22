import {familyName} from "../spread-families.js";
import { setupMemoPanel } from "../memo-panel.js";
import { exportReading } from "../export-reading.js";
import { roomApi, guestRequest, actionId } from "../profile.js";
import { addSaveWarning, markDownload, refreshSaveWarning } from "../download-history.js";
import { renderGuestList } from "../guest-list.js";
const $=id=>document.getElementById(id);
function el(tag,content){const node=document.createElement(tag);if(content!==undefined)node.textContent=content;return node;}
function button(label,style="outline"){const node=el("button",label);node.className=style;node.type="button";return node;}
let memoPanel=null, privateField=false;
let refreshFan=null;
let fanQueue=null;
let roomBusy=false;
let wasQuestioner=false;
let queueStamp="", lastOwnQuestion, spreadStamp="", exportURLs=[];
function clearExports(){ exportURLs.forEach(value=>URL.revokeObjectURL(value));exportURLs=[]; }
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
function spreadLabel(spec) {
  return (spec.participantCount ? spec.participantCount+"인 " : "") + spec.count + "장 " + familyName(spec) + (spec.majorOnly?" / 메이저 전용":"");
}
export function nextOpenSlot(table){
  if(!table?.slots?.length)return -1;
  if(Number.isInteger(table.nextSlot))return table.slots[table.nextSlot] ? table.nextSlot : -1;
  const filled=filledSlots(table);
  return table.slots.findIndex((_,index)=>!filled.has(index));
}
export function showRoom(room,card,busy){
  if(!room?.joined||room.me?.isReader)return;
  roomBusy=busy;
  refreshSaveWarning(room);
  fanQueue?.setBusy(busy);
  $("room-panel").hidden=false; const {me,active,queue,table}=room;
  document.body.classList.toggle("waiting-room",!active);
  $("reading-tools").hidden=!table;
  $("guest-spread").hidden=false;
  $("desk-menu").hidden=!table;
  memoPanel?.update(room,card);
  $("queue-toggle").hidden=!active;
  updateText("queue-toggle","대기 명단 "+queue.length);
  privateField=active ? !!active.privateField : !!room.nextPrivateField;
  const legacyPublic=!!active && !privateField && !active.memosPublic;
  const enabled=room.allowReversed!==false;
  $("direction-badge").hidden=!table;
  updateText("direction-badge",enabled?"역방향 켬":"정방향만");
  $("visibility-badge").hidden=!active;
  updateText("visibility-badge",privateField?"필드 공개 (참여자만)":legacyPublic?"방 전체에 카드만 공개":"방 전체에 카드와 메모 공개");
  const own=queue.find(entry=>entry.memberId===me.id);
  const pending=own;
  const roles=["리더 "+room.reader.nickname];
  renderGuestList(room);
  roles.push(me.nickname+" (나)");
  updateText("title",room.name);
  updateText("lead",roles.join(", "));
  const oldQuestion=$("pinned").textContent;
  if(room.privateReading){
    updateText("round-caption","대기실");
    updateText("pinned","비공개 리딩 중");
    updateText("role-line",own?"내 질문이 등록됐어요.":"질문을 등록하고 대기실에서 대화할 수 있어요.");
  }else if(active&&!active.readerOnly){
    updateText("round-caption",active.nickname+"의 질문");
    updateText("pinned",active.question || (active.memosPublic?"카드와 메모 공개 중":"카드만 공개 중"));
    const status=table?.locked?"필드 잠금 중 (카드 선택 및 확대 가능)":me.canEdit?"카드를 함께 뽑고 옮길 수 있어요.":
      own?"내 질문은 등록됐어요. 현재 리딩이 끝나면 리더가 부를 수 있어요.":"리딩을 보고 있어요.";
    updateText("role-line",status);
  }else if(pending){
    updateText("round-caption",active?.readerOnly?"질문 접수 (리더 준비 중)":"질문 접수");
    updateText("pinned",pending.question);
    updateText("role-line","질문이 등록됐어요. 리더가 리딩을 시작할 때까지 수정할 수 있어요.");
  }else if(active?.readerOnly){
    const group = table?.participants || [];
    updateText("pinned",group.length ? "다인 리딩" : "리더가 먼저 카드를 펼치고 있어요");
    updateText("round-caption",group.length ? "참여자 "+group.length+"명" : "리딩 준비");
    updateText("role-line",group.length ? group[0].nickname+(group.length>1?" 외 "+(group.length-1)+"명":"") :
      "질문을 등록하면 대기 명단에 올라가요.");
  }else if(room.nextQuestion){
    updateText("round-caption","리딩 대기");
    updateText("pinned","다음 질문 등록");
    updateText("role-line","");
  }else{
    updateText("round-caption","리딩 대기");
    updateText("pinned","이번 리딩에서 무엇을 묻고 싶나요?");
    updateText("role-line","");
  }
  if($("pinned").textContent!==oldQuestion)setQuestionExpanded(false);
  fitQuestion();
  const pinnedMember=(!active||active.readerOnly)?pending?.memberId:null;
  const key=JSON.stringify([queue,pinnedMember,busy]);
  if(key!==queueStamp){
    queueStamp=key;const list=$("wait-list");list.replaceChildren();
    queue.forEach((entry,i)=>{
      const li=el("li");
      li.append(el("span",String(i+1).padStart(2,"0")),el("strong",entry.nickname));
      if(entry.question&&entry.memberId!==pinnedMember)li.append(el("small",entry.question));
      list.append(li);
    });
  }
  updateText("queue-count",queue.length+"명");$("queue-empty").hidden=queue.length>0;
  $("leave-room").hidden=false;$("leave-room").disabled=busy;
  $("back-home").disabled=busy;
  $("back-home").title="방에서 나가 메인 로비로 이동";
  $("ready-actions").hidden=$("visibility-badge").hidden;
  const canQueue=(!active||active.readerOnly||me.id!==active.memberId);
  $("question-form").hidden=!canQueue;
  if(own?.question!==lastOwnQuestion){$("queue-question").value=own?.question || "";lastOwnQuestion=own?.question;}
  updateText("queue-submit",own?"질문 수정":room.nextQuestion?"다음 질문 등록":"질문 등록");$("withdraw").hidden=!own;
  $("queue-submit").disabled=$("withdraw").disabled=busy;
  if(wasQuestioner&&!active&&canQueue&&!$("room-chat")?.contains(document.activeElement))$("queue-question").focus();
  wasQuestioner=Boolean(active&&active.memberId===me.id);
  $("lock-badge").hidden=!table?.locked;
  $("board").classList.toggle("field-locked",!!table?.locked);
  if(!table)return;
  if(refreshFan && $("dialog").open)refreshFan(table);
  const preset=table.spreads.find(s=>s.id===table.spread);
    updateText("current-spread",preset ? spreadLabel(preset) : "자유 배열");
  $("add-clarifier").hidden=!!table.locked;
  $("add-clarifier").disabled=!me.canEdit||table.locked||busy||!card||Boolean(card.parent)||table.holding||!table.remaining;
  $("export-reading").disabled=!table.cards.length&&!active.question&&!table.summary&&!table.slots.some(s=>s.note);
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
  $("question-toggle").onclick=()=>setQuestionExpanded(!$("pinned").classList.contains("question-expanded"));
  new ResizeObserver(fitQuestion).observe($("pinned"));
  const close=()=>$("dialog").close();
  notes.setRefresh(()=>memoPanel.update(current(),selectedCard()));
  $("dialog").addEventListener("close",()=>{if(!$("dialog").open){clearExports();refreshFan=null;}});
  $("question-form").onsubmit=async e=>{e.preventDefault();if(await command("queue",{question:$("queue-question").value}))notify("대기 명단에 질문을 저장했어요.");};
  $("withdraw").onclick=()=>command("withdraw");
  async function confirmDeparture(){
    const room=current(),member=room.me;
    if(!member)return;
    const active=room.active?.memberId===member.id;
    const data={memberId:member.id,roundId:active?room.active.roundId:null,revision:active?room.table.revision:undefined};
    const yes=button("방 나가기","primary"),stay=button("취소");
    const row=el("div");row.className="modal-actions";row.append(stay,yes);
    stay.onclick=close;
    yes.onclick=async()=>{
      yes.disabled=true;
      await command("leave",data);
      if(row.isConnected&&$("dialog").open)close();
    };
    const message=active&&!room.table.spread?.startsWith("group-")?"함께 보던 카드와 메모가 닫힙니다.":"다른 게스트가 이 자리에 입장할 수 있어요.";
    modal("방을 나갈까요?",el("p",message),row);
  }
  $("leave-room").onclick=()=>confirmDeparture();
  $("back-home").onclick=()=>{
    const room=current();
    if(!room?.joined||roomBusy)return;
    return confirmDeparture();
  };
  $("add-clarifier").onclick=()=>action("clarifier",{number:selectedCard()?.number});
  $("wide-fan").onclick=()=>openFan({current,queue:fanQueue,modal,notify,action});
  $("export-reading").onclick=async()=>{
    const room=current(), loading=el("p","저장할 파일을 준비하고 있어요.");
    loading.setAttribute("role","status");
    clearExports();
    modal("리딩 저장",loading);
    const stillOpen=()=>loading.isConnected&&$("dialog").open&&current()?.active?.roundId===room.active.roundId;
    try {
      if(!await notes.flushAll()){
        if(stillOpen())loading.textContent="저장되지 않은 메모가 있어요. 확인 후 다시 시도해 주세요.";
        return;
      }
      if(!stillOpen())return;
      const latest=current();
      if(!latest.table || latest.table.fieldId!==room.table.fieldId){
        loading.textContent="필드가 바뀌었어요. 확인 후 다시 시도해 주세요.";
        return;
      }
      const files=await exportReading(latest,latest.table,geometry);
      if(!stillOpen())return;
      const row=el("div");row.className="modal-actions";
      for(const f of files){
        const url=URL.createObjectURL(f.blob);exportURLs.push(url);
        const a=el("a",f.label);a.href=url;a.download=f.filename;a.className="outline";
        a.onclick=()=>{
          const kind=f.filename.endsWith(".png")?"png":"txt";
          markDownload(latest,kind);
          if(!latest.readingChat?.members.includes(latest.me.id))return;
          const payload={actionId:actionId(),type:"download",kind,roundId:latest.active.roundId,
            fieldId:latest.table.fieldId,revision:latest.table.revision};
          if(kind==="txt")payload.question=latest.active.question||"";
          guestRequest(roomApi(latest.id)+"/download",payload).then(({room})=>acceptRoom(room)).catch(error=>{
            if(error.room)acceptRoom(error.room);
            if(current()?.active?.roundId===payload.roundId)notify(error.status===409?error.message:"다운로드 상태를 공유하지 못했어요. 파일을 다시 선택해 주세요.");
          });
        };
        row.append(a);
      }
      modal("리딩 저장",el("p",files.length===1?"질문과 메모를 텍스트로 저장할 수 있어요.":"두 파일에 같은 순간의 필드를 담았어요. 보관할 파일을 선택하세요."),row);
    }catch{if(stillOpen())loading.textContent="파일을 준비하지 못했어요. 창을 닫고 다시 시도해 주세요.";}
  };
  return memoPanel;
}
