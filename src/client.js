import { fieldAxis, fieldBounds } from "./field-space.js";
import { siteRoot, cardArt } from "#transport";
import { guestRequest, roomApi, roomAddress, inviteId, recentRoom, forgetRoom } from "./profile.js";
import { createNoteSync } from "./note-sync.js";
import { setupHighlight } from "./pointing.js";
import { addSaveWarning,clearDownloadHistory } from "./download-history.js";
import { nextOpenSlot, setupRoomPanel, showRoom } from "#panel";
import { setupFieldMemos } from "./field-memos.js";
import { setupCardContext } from "./card-context.js";
import { setupFieldZoom } from "./field-zoom.js";
import { renderRoomChat, refreshTyping, prepareRoomChat } from "./room-chat.js";
import { setupReadingDesk } from "./reading-desk.js";
import { renderGuestList } from "./guest-list.js";

import { cardAngle, sideways, crossedPair, paintOrder, weekFit, fittingWidth, mainRow, mapRow, clearDrop, placedWidth } from "./card-layout.js";

import {getRoomId, joinTable} from "#entry";
const roomQuery=getRoomId();

const roomId=inviteId(roomQuery || "");
let room=null;
const $ = id => document.getElementById(id);
const field = $("surface");
const showCardContext = setupCardContext(field);
const pieces = $("pieces");
let viewer = true;
const elements = new Map();
const ruler = document.createElement("div");
ruler.className = "card-ruler";
ruler.style.cssText = "width:var(--cw);height:var(--ch);position:absolute;visibility:hidden;pointer-events:none";
field.append(ruler);
let table = null;

let selected = null;
let slotPlacement = null;
let dropFrame = null;
let busy = false;
let drag = null;
let suppressClick = false;

let pendingDrop = null;
let pendingDraw = null;

const fieldZoom = setupFieldZoom(field, () => table,
  () => !drag && (viewer || !(slotPlacement || table?.holding || pendingDrop)), () => selected);
const fieldViewport = fieldZoom.viewport;
const preview = new Image();
preview.className = "placement-preview";
preview.alt = "";
preview.draggable = false;
preview.hidden = true;
field.append(preview);
let toastTimer;
let chipsSignature = "";
let markedTable;
let initialized = false;
let reading = false;
let detailCard = null;
let returnPrompt = null;
let showRoomNotes, notes, shareHighlight;
const fieldMemos = setupFieldMemos({
  field, current: () => room,
  edit: target => showRoomNotes.open(target),
  blocked: () => Boolean(showRoomNotes?.visible() || drag?.active || table?.holding || pendingDrop),
});

function element(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}
function notify(message) {
  clearTimeout(toastTimer);
  $("notice").textContent = message;
  $("notice").classList.add("visible");
  toastTimer = setTimeout(() => $("notice").classList.remove("visible"), 2600);
}
function connection(message = "") {
  $("connection").hidden = !message;
  $("connection").querySelector("span").textContent = message;
}
function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
  const h = [...bytes].map(n => n.toString(16).padStart(2, "0")).join("");
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-");
}
function acceptRoom(next) {
  if(!next?.joined){
    showRoomNotes?.update(null);
    renderRoomChat(null,acceptRoom,chatMemberColor);
    if(room?.joined || recentRoom()?.id===roomId){forgetRoom(roomId);location.replace(siteRoot);}
    else location.replace(roomAddress(roomId)+"&confirm=1");
    return;
  }
  if(room && next.revision<=room.revision)return;
  if(!next.offlineGuestIds)next.offlineGuestIds=room?.offlineGuestIds || [];

  // Chat pushes are independent of dragging and card edits. A periodic
  // snapshot can reconcile missed lines without laying out the field again.
  if(room && next.id===room.id && next.me.id===room.me.id && next.screenRevision!=null &&
      next.screenRevision===room.screenRevision){
    const presence=String(room.offlineGuestIds)!==String(next.offlineGuestIds);
    room={...room,revision:next.revision,messages:next.messages,older:next.older,offlineGuestIds:next.offlineGuestIds};
    if(presence)renderGuestList(room);
    renderRoomChat(room,acceptRoom,chatMemberColor);
    return;
  }
  const roundChanged=room?.active?.roundId!==next.active?.roundId;
  const guestLeft = !GUEST_BUILD && next.me.isReader && next.active?.pendingSave && !room?.active?.pendingSave;
  if(roundChanged)clearDownloadHistory();
  if (room?.table && !next.table) {
    pieces.replaceChildren();
    elements.clear();
    $("slot-marks").replaceChildren();
    delete $("slot-marks").dataset.stamp;
    $("laid-list").replaceChildren();
    $("synthesis-card").hidden = true;
    $("selected-name").textContent = "";
    markedTable = null;
  }
  if (room?.table?.spread !== next.table?.spread || room?.table?.fieldId!==next.table?.fieldId) { slotPlacement=null; }
  if(roundChanged || room?.table?.fieldId!==next.table?.fieldId){
    if (roundChanged || !next.table?.freeFrame) fieldZoom.reset();
    if((roundChanged || detailCard) && $("dialog").open)$("dialog").close();
    if(roundChanged && $("board").classList.contains("expanded"))toggleField(false);
    cancelDrag();
    selected=null;  chipsSignature="";
  }
  if(next.table?.locked && !room?.table?.locked){
    cancelDrag(); slotPlacement=null;
    if(returnPrompt && $("dialog").open)$("dialog").close();
  }
  if(guestLeft){
    slotPlacement=null;
    if($("board").classList.contains("expanded"))toggleField(false);
    if($("scope-options").open)$("scope-options").close();
    if($("dialog").open)$("dialog").close();
  }
  room=next;table=next.table;viewer=!next.me.canEdit;initialized=true;
  notes?.observe();
  document.body.classList.toggle("viewer",viewer);
  render();
}
function canRetryCardEdit(edit, original, updated) {
  const latest=updated?.table;
  if (!updated?.me?.canEdit || !original?.fieldId || !latest || latest.locked || updated.active?.roundId!==edit.roundId ||
      latest.fieldId!==original.fieldId || latest.spread!==original.spread || latest.revision<=edit.revision) return false;
  if (!["move","rotate","rotate-90"].includes(edit.type)) return false;
  const before=original.cards.find(card=>card.number===edit.number);
  const after=latest.cards.find(card=>card.number===edit.number);
  if (!before?.drawChoice || before.drawChoice!==after?.drawChoice) return false;
  if (edit.type==="rotate-90") return before.turn===after.turn;
  if (edit.type==="rotate") return before.reversed===after.reversed;
  return !Object.hasOwn(edit,"slot") && before.slot===after.slot && before.parent===after.parent &&
    before.x===after.x && before.y===after.y;
}
// Only advance a pending card action across changes limited to notes.
function boardLayout(board) {
  return JSON.stringify(board,(key,value)=>key==="note" || key==="summary" || key==="revision" ? undefined : value);
}
async function roomCommand(operation, data={}) {
  if(!room || busy)return false;
  const original=room.table;
  const request={...data,actionId:uuid()};
  const send=()=>guestRequest(roomApi(roomId)+"/"+operation,request);
  busy=true;render();
  try{
    if((operation==="board" || operation==="close") && notes?.hasPending()){
      const saved=await notes.flushAll();
      if(!saved && (operation==="close" || ["arrange","return-card","reset"].includes(request.type))){
        notify("저장되지 않은 메모를 먼저 확인해 주세요.");return false;
      }
      if(operation==="board" && original && request.revision===original.revision &&
         room.active?.roundId===request.roundId && table && boardLayout(original)===boardLayout(table)){
        request.revision=table.revision;
      }
    }
    let result;
    try { result=await send(); }
    catch(error){
      if(error.status!==409 || operation!=="board" || !canRetryCardEdit(request,original,error.room))throw error;
      acceptRoom(error.room);
      request.revision=error.room.table.revision;
      result=await send();
    }
    if(result.closed){forgetRoom(roomId);location.replace(siteRoot);return true;}
    acceptRoom(result.room);connection();return true;
  }catch(error){if(error.room)acceptRoom(error.room);notify(error.message);return false;}
  finally{busy=false;render();}
}
function acceptSnapshot(result) {
  acceptRoom(result.room);
  // Presence and typing can change without a new board revision.
  if (result.room?.joined && result.room.revision === room?.revision) {
    const offline=result.room.offlineGuestIds || [];
    if(String(room.offlineGuestIds)!==String(offline)){
      room.offlineGuestIds=offline;
      renderGuestList(room);
      renderRoomChat(room,acceptRoom,chatMemberColor);
    }
    refreshTyping(result.room, result.typing || []);
  }
}
async function roomInit(){
  if(busy)return;
  if(!roomId){connection("방 주소를 확인하거나 메인 로비에서 방을 다시 선택해 주세요.");return;}
  busy=true;
  try{await joinTable(roomId);const result=await guestRequest(roomApi(roomId));acceptSnapshot(result);connection();}
  catch(error){if(error.status===404){forgetRoom(roomId);location.replace(siteRoot);}else connection(error.message);}
  finally{busy=false;render();}
}
async function init(){if (!roomId) { location.replace(siteRoot);return; } await roomInit();}
async function refresh(force = false) {

  if(!room||busy||reading||drag||(document.hidden&&!force))return;
  reading=true;
  try{const result=await guestRequest(roomApi(roomId));if(!busy&&!drag)acceptSnapshot(result);connection();}
  catch(error){if(error.status===404){acceptRoom(null);}else connection(error.message);}
  finally{reading=false;}

}
function action(type, extra = {}) {
  if (!table || viewer || busy || table.locked) return Promise.resolve(false);
  let point = null;
  if (type === "draw-slot" || (type === "move" && Number.isInteger(extra.slot))) point = table.slots?.[extra.slot];
  else if (["move", "place", "draw-place"].includes(type)) point = extra;
  if (point) {
    pendingDrop = { tableId:table.id, revision:table.revision, number:extra.number, point };
    renderPreview();
  }
  const request = sendAction(type, extra);
  if (type === "draw") pendingDraw = request;
  return request.finally(() => {
    if (pendingDraw === request) pendingDraw = null;
    if (point) { pendingDrop = null; render(); }
    else if (type === "draw") renderPreview();
  });
}
async function sendAction(type, extra) {
  if (!table || viewer || busy || table.locked) return false;

  const before=new Set(table.cards.map(c=>c.number));
  const roundId=room.active.roundId;
  const ok=await roomCommand("board",{roundId,revision:table.revision,type,...extra});
  if(ok && table && room.active?.roundId===roundId){
    if(["place","draw-place","draw-slot","clarifier"].includes(type)){
      const placed=extra.choice
        ? table.cards.find(card=>card.drawChoice===extra.choice)
        : table.cards.find(card=>!before.has(card.number));
      if(placed)selected=placed.number;
    }
    if(type==="draw"||type==="reset")selected=null;
    render();
  }
  return ok;

}
// Reserve a caption below each card and below the last row (20px text + 5px gap).
const slotCaptionSpace = 25;
// Retain the saved preset coordinates while grouping three cards on large fields.
// The two outer bands still reach the field edges for free placement.
const threeCardEdge = .18;
function displayEdge(width) {
  if (!["timeline", "relation"].includes(table?.freeFrame?.spread || table?.spread)) return threeCardEdge;
  const spacing = Math.min(340, Math.max(260, width * .17 + 36));
  return Math.max(threeCardEdge, .5 - spacing / Math.max(width, 1));
}
function mapFieldX(x, from, to) {
  if (from === to || x < 0 || x > 1) return x;
  if (x < from) return x * to / from;
  if (x > 1 - from) return 1 - (1 - x) * to / from;
  return .5 + (x - .5) * (.5 - to) / (.5 - from);
}
let fittedTable, fittedWidth, fittedHeight;
function fitSlotCards(box, edge,from,fit,wideEdges,row,layout) {
  if (!table || (table === fittedTable && box.width === fittedWidth && box.height === fittedHeight)) return;
  fittedTable = table; fittedWidth = box.width; fittedHeight = box.height;
  if(fit)$("board").style.setProperty("--cw",fit.width+"px");
  else $("board").style.removeProperty("--cw");
  const occupied = new Set(layout?.cards.map(card => card.slot));
  const wideSlots=new Set(layout.cards.filter(card=>!card.parent && sideways(layout,card)).map(card=>card.slot));
  const slots = layout.slots?.map((slot,index)=>wideSlots.has(index)?{...slot,turn:90}:slot)
    .filter((slot, index) => !slot.custom && (!slot.extra || slot.note || occupied.has(index)));
  if (slots && layout.synthesis) slots.push(layout.synthesis);
  for(const c of layout.cards)if(c.autoPlaced)slots.push({x:c.x,y:c.y,turn:sideways(layout,c)?90:0});
  const xs = slots?.map(slot => mapFieldX(slot.x, from, edge));
  // Slot centres share the card-width padding in geometry(). Size cards so adjacent
  // slots retain a gap on at least one axis, including free and overflow positions.
  const fitSlots=fittingWidth(slots.map(s=>({...s,y:mapRow(s.y,.5,row)})), xs, box, slotCaptionSpace,wideEdges);
  const fitCards=layout.spread ? placedWidth(layout,box,x=>mapFieldX(x,from,edge),row,wideEdges,slotCaptionSpace) : Infinity;
  const limit=Math.min(fitSlots,Math.max(18,fitCards));
  if (Number.isFinite(limit)) {
    const width = Math.max(1, Math.floor(limit));
    field.style.setProperty("--slot-fit", width+"px");
    field.style.setProperty("--slot-fit-height", (width * 1.72)+"px");
  } else {
    field.style.removeProperty("--slot-fit");
    field.style.removeProperty("--slot-fit-height");
  }
}
function geometry() {
  // Layout and exports use unscaled field pixels. Only pointer input uses screen pixels.
  const margin=table?.fieldMargin || 0, factor=1+2*margin;
  const box = {width:field.clientWidth/factor, height:field.clientHeight/factor};
  const layout=table?.freeFrame || table;
  const fit=weekFit(layout,box);
  const from=fit?.from ?? threeCardEdge, edge=fit?.to ?? displayEdge(box.width);
  const wideEdges=Boolean(layout?.cards.some(c=>sideways(layout,c)) || layout?.slots?.some(s=>s.turn));
  const row=table?mainRow(layout):.5;
  fitSlotCards(box,edge,from,fit,wideEdges,row,layout);
  const size = getComputedStyle(ruler);
  const cardWidth = parseFloat(size.width), cardHeight = parseFloat(size.height);
  const padX = (wideEdges?cardHeight:cardWidth)/2 + 4, padY = cardHeight/2 + 4;
  const captionSpace = table?.slots?.length ? slotCaptionSpace : 0;
  const x=fieldAxis(box.width,margin,padX,padX,
    v=>mapFieldX(v,from,edge),v=>mapFieldX(v,edge,from));
  const y=fieldAxis(box.height,margin,padY,padY+captionSpace,
    v=>mapRow(v,.5,row),v=>mapRow(v,row,.5));
  const bounds=fieldBounds(table,box.width,box.height);
  return { box:bounds, padX, padY, cardWidth, cardHeight,
    w:Math.max(1,field.clientWidth-2*padX),h:Math.max(1,field.clientHeight-2*padY-captionSpace),
    row,xAt:x.at,xFromLeft:x.from,yAt:y.at,yFromTop:y.from };
}
const clamp = n => Math.max(-(table?.fieldMargin || 0), Math.min(1+(table?.fieldMargin || 0),n));
function normalized(px,py,geo=geometry()) {
  const box = field.getBoundingClientRect();
  return {x:geo.xFromLeft((px-box.left)/fieldZoom.scale),y:geo.yFromTop((py-box.top)/fieldZoom.scale)};
}
function overField(x,y) {
  return [fieldViewport,field].every(node => {
    const r=node.getBoundingClientRect(); return x>=r.left && x<=r.right && y>=r.top && y<=r.bottom;
  });
}
function positionNode(node,card,geo) {
  node.style.left = geo.xAt(card.x) + "px";
  node.style.top = geo.yAt(card.y) + "px";
}
// Centre a caption when possible. Near an edge, use the free space on the
// opposite side without crossing the midpoint between neighbouring captions.
function fitCaption(label, slot, neighbours, geo, group) {
  const x = geo.xAt(slot.x);
  const bottom = geo.yAt(slot.y) + geo.cardHeight / 2;
  const top = bottom + 5, end = top + 20;
  let left = x - geo.box.left - 2, right = geo.box.left + geo.box.width - x - 2;
  for (const other of neighbours) {
    if (other === slot) continue;
    const otherBottom = geo.yAt(other.y) + geo.cardHeight / 2;
    const dx = geo.xAt(other.x) - x;
    let limit = Infinity;
    if (Math.abs(bottom - otherBottom) < 21) limit = Math.abs(dx) / 2 - 2;
    if (top < otherBottom + 1 && end > otherBottom - geo.cardHeight - 1) {
      limit = Math.min(limit, Math.abs(dx) - geo.cardWidth / 2 - 3);
    }
    limit = Math.max(geo.cardWidth / 2, limit);
    if (dx <= 0) left = Math.min(left, limit);
    if (dx >= 0) right = Math.min(right, limit);
  }
  if (group) {
    // Ellipsize nicknames symmetrically, keeping each name attached to its card.
    label.style.maxWidth = Math.floor(2 * Math.min(left, right)) + "px";
    return;
  }
  const width = Math.floor(left + right);
  label.style.maxWidth = width + "px";
  label.style.transform = "translateX(clamp(" + (-left) + "px, -50%, calc(" + right + "px - 100%)))";
  if (width < 82) label.classList.add("tight-caption");
}
function cardName(card) { return card.faceUp ? card.name : "뒷면 카드"; }
function noteSummary(card) {
  const slotNote = table.slots?.[card.slot]?.note;
  if (card.note && slotNote) return "카드 메모와 자리 메모 있음";
  return card.note ? "카드 메모 있음" : slotNote ? "자리 메모 있음" : "";
}
function slotLabel(slot, index) {
  const position = (index + 1) + "번 자리";
  return slot.name === position ? position : (index + 1) + "번 " + slot.name;
}
function cardLabel(card) { return (card.displayNumber ?? card.number) + "번 " + cardName(card) + (card.faceUp ? (card.reversed ? " (역방향)" : " (정방향)") : ""); }
function cardPosition(card) {
  if (card.parent != null) {
    const parent = table.cards.find(other => other.number === card.parent);
    const parentSlot = table.slots?.[parent?.slot];
    return (parentSlot?.name || (parent?.displayNumber ?? card.parent) + "번 카드") + " 보조";
  }
  const label=table.slots?.[card.slot]?.name;
  return label===(card.slot+1)+"번 자리" ? "" : label || "";
}
function participantColor(memberId) {
  const member=table?.participants?.find(p=>p.id===memberId);
  return member ? colorOf(member) : "";
}
function chatMemberColor(memberId) {
  return colorOf(room?.members.find(m=>m.id===memberId)) || participantColor(memberId);
}
function colorOf(member) {
  return Number.isInteger(member?.colorIndex) && member.colorIndex>=0 && member.colorIndex<8
    ? "var(--participant-"+member.colorIndex+")" : "";
}
function drawColor(card) {
  return participantColor(card.drawnBy?.id);
}
function positionedCardLabel(card) {
  const name = [cardPosition(card),cardLabel(card),card.turn && ("배치 "+card.turn+"°")].filter(Boolean);
  if(card.drawnBy?.nickname)name.push("뽑은 사람 "+card.drawnBy.nickname);
  return name.join(", ");
}
function selectedCard() { return table?.cards.find(card => card.number === selected); }
function localDrop() {
  return pendingDrop && table?.id === pendingDrop.tableId && table.revision === pendingDrop.revision ? pendingDrop : null;
}
function canUseSlots(card) {
  return (table?.spread || table?.slots?.some(s=>s.custom)) && card && card.parent == null;
}
function slotAt(card, px, py) {
  if (!canUseSlots(card)) return null;
  const frames = [...Array.from($("slot-marks").children).entries()];
  if(crossedPair(table)) [frames[0],frames[1]]=[frames[1],frames[0]];
  for (const [index, frame] of frames) {
    if (frame.classList.contains("vacant-overflow")) continue;
    const slot=table.slots[index];
    if(card.slot===index && card.x===slot.x && card.y===slot.y)continue;
    const box = frame.getBoundingClientRect();
    if (px >= box.left && px <= box.right && py >= box.top && py <= box.bottom) return index;
    if (py > box.bottom && (table.slots[index]?.turn || py <= box.bottom + slotCaptionSpace * fieldZoom.scale)) {
      const label = frame.firstElementChild.getBoundingClientRect();
      if (px >= label.left && px <= label.right && py >= label.top && py <= label.bottom) return index;
    }
  }
  return null;
}
function otherCardAt(card, index) {
  return table.cards.find(other => other.number !== card.number && other.parent == null && other.slot === index);
}
function markDestination(card, index) {
  const frame = index == null ? null : $("slot-marks").children[index];
  if (dropFrame !== frame) {
    dropFrame?.classList.remove("drop-target");
    if (dropFrame) delete dropFrame.dataset.dropHint;
    dropFrame = frame;
  }
  if (!frame) return;
  const hint = table.slots[index].name + (otherCardAt(card,index) ? " 자리 교환" : "에 놓기");
  if (frame.dataset.dropHint !== hint) frame.dataset.dropHint = hint;
  frame.classList.add("drop-target");
}
function moveCard(card, point, slot) {
  if (!card) return Promise.resolve(false);
  if (slot == null) {
    const target=table.spread ? clearDrop(table,card,point,geometry()) : point;
    if(!target){render();return Promise.resolve(false)}
    return action("move", {number:card.number, ...target}).then(ok=>{
      if (ok && !drag) fieldZoom.reveal(elements.get(card.number));
      return ok;
    });
  }
  return action("move", {number:card.number, slot, fromSlot:card.slot, occupant:otherCardAt(card,slot)?.number ?? null,
    fieldId:table.fieldId, spread:table.spread});
}
function renderPreview(geo) {
  const drop = localDrop();
  if (!drag?.active) markDestination(null,null);
  let point = slotPlacement || drag?.targetPoint;
  if (drop && drop.number === undefined) point = drop.point;

  preview.hidden = !point;
  preview.classList.toggle("new-slot-preview",Boolean(slotPlacement));
  if (!point) return;
  if (preview.getAttribute("src") !== "/RahmTarot/art/card-back.webp") preview.src = "/RahmTarot/art/card-back.webp";
  preview.classList.toggle("crossing",Boolean(point.turn));
  positionNode(preview, point, geo || geometry());
}
function placeCardTools() {
  if (!table) return;
  const card = selectedCard();
  const inGesture = table.holding || drag?.active || pendingDrop;
  const canClarify = !table.locked && room?.me.canEdit && card?.parent == null && table.remaining > 0;
  showCardContext(inGesture ? null : elements.get(card?.number), card, canClarify, busy, fieldZoom.scale);
}
fieldViewport.addEventListener("scroll",placeCardTools);
function renderCards() {
  const preset = table.spreads?.find(spread => spread.id === table.spread);
  const dimensions=table.freeFrame || preset;
  const presetSize = preset?.count || 0;
  const detailed = presetSize >= 5 && !preset.participantCount && !preset.straight;

  $("board").classList.toggle("many-cards",((table.freeFrame || table).slots?.length || table.cards.length)>=7);
  $("board").classList.toggle("detailed-spread", dimensions?.count>=5 && !dimensions.participantCount && !dimensions.straight);
  fieldViewport.classList.toggle("spread-viewport", dimensions?.count >= 7 && !dimensions?.straight);
  fieldViewport.classList.toggle("line-viewport", Boolean(dimensions?.straight && dimensions?.count >= 6));
  fieldViewport.classList.toggle("dense-field", (table.freeFrame || table).slots?.length > 20);
  $("board").dataset.spread = table.freeFrame?.spread || table.spread || "";
  fieldZoom.sizeField();

  const geo = geometry();

  const summary = $('synthesis-card');
  summary.hidden = !table.synthesis;
  if (table.synthesis) {
    const { image, name, formula } = table.synthesis;
    const art = summary.querySelector('img');
    $("inspect-synthesis").hidden = !image;
    art.hidden = !image;
    if (image && art.getAttribute("src") !== cardArt(image)) art.src = cardArt(image);
    if (!image) art.removeAttribute('src');
    summary.lastElementChild.textContent = name ? '종합 카드 ' + name : '종합';
    summary.title = formula || '메이저 카드 네 장의 번호를 더해 종합 카드를 구해요.';
    summary.style.width = geo.cardWidth+'px'; summary.style.height = geo.cardHeight+'px';
    positionNode(summary, table.synthesis, geo);
  }
  const layer=$("slot-marks");
  const slotStamp=[table.spread,table.positionNumbers,geo.box.width,geo.box.left,geo.w,geo.h,geo.row,geo.cardWidth,geo.cardHeight,JSON.stringify(table.slots?.map(s=>[s.name,s.x,s.y,s.custom,s.turn]))].join("-");
  const framesChanged = layer.dataset.stamp !== slotStamp;
  if(framesChanged){
    layer.dataset.stamp=slotStamp;layer.replaceChildren();
    layer.style.setProperty("--slot-width", geo.cardWidth+"px");
    layer.style.setProperty("--slot-height", geo.cardHeight+"px");
    const compact = (geo.box.width < 520 || geo.cardWidth < 52) && table.slots?.length > 6;
    const presetSlots = detailed || preset?.participantCount ? table.slots.slice(0, presetSize) : [];
    for(const [i,s] of (table.slots||[]).entries()){
      const mark=element("div",undefined,"slot-mark");mark.dataset.slot=String(i);
      let caption = s.name;
      const crossing = i<2 && crossedPair(table);
      if(crossing) {
        mark.classList.add(i===0?"under-slot":"across-slot");
        caption=(i===0?"① ":"② ")+caption;
      }
      if (!crossing && s.turn===90) mark.classList.add("across-slot","single-turn");
      if (table.positionNumbers && !s.extra && !s.custom) caption=String(i+1);
      else if (compact && s.extra && !s.custom) caption = "+" + (i + 1 - presetSize);
      else if (compact && !table.spread && !s.custom) caption = String(i+1);
      else if (compact && s.name === "두 사람의 관계") caption = "관계";
      // Keep named positions readable. A generic slot only needs a number while it is empty.
      if(!table.positionNumbers && !s.custom && !crossing && s.name===(i+1)+"번 자리"){
        mark.classList.add("numbered-slot");
        caption=String(i+1);
      }
      const label = element("span",caption,"slot-caption");
      if (!crossing && !table.positionNumbers && i < presetSlots.length) {
        fitCaption(label, s, presetSlots, geo, preset.participantCount);
        if (preset.participantCount) {
          // Shorten only the name when possible. Keep the full label for selection, focus and export.
          label.classList.add("group-caption");
          const person = table.participants?.filter(p => caption.startsWith(p.nickname))
            .sort((a,b) => b.nickname.length - a.nickname.length)[0];
          if (person) label.replaceChildren(element("bdi",person.nickname),caption.slice(person.nickname.length));
        }
      }
      label.title = s.name;
      label.dataset.slot=String(i);label.tabIndex=0;
      label.setAttribute("aria-label",slotLabel(s,i));
      mark.append(label);positionNode(mark,s,geo);layer.append(mark);
    }
  }
  if (framesChanged || markedTable !== table) {
    markedTable = table;
    const occupied = new Set(table.cards.map(card => card.slot));
    for (const [index, slot] of table.slots.entries()) {
      const emptyExtra = slot.extra && !slot.custom && !occupied.has(index) && !slot.note;
      const frame = layer.children[index];
      frame.classList.toggle("vacant-overflow", Boolean(emptyExtra));
      frame.classList.toggle("has-card",occupied.has(index));
      frame.classList.toggle("turned-in-place",table.cards.some(c=>c.slot===index&&!c.parent&&c.turn%180===90&&c.x===slot.x&&c.y===slot.y));
      frame.firstElementChild.toggleAttribute("data-has-note", Boolean(slot.note));
    }
  }

  const current = new Set(), drop = localDrop();
  for (const [z,card] of paintOrder(table,table.cards).entries()) {
    let node = elements.get(card.number);
    if (!node) {
      node = element("button",undefined,"piece");
      node.type = "button"; node.dataset.number = card.number;
      const art = new Image(); art.draggable = false; art.alt = ""; node.append(art);
      const badge = element("span",undefined,"piece-note");
      badge.setAttribute("aria-hidden","true");
      node.append(badge);
      const zoom = element("span",undefined,"card-zoom-hit");
      zoom.setAttribute("aria-hidden","true");
      zoom.title = "크게 보기";
      zoom.append(element("i",undefined,"ico i-expand"));
      node.append(zoom);
      pieces.append(node); elements.set(card.number,node);
    }
    current.add(card.number);
    const art = node.firstChild;
    const src = card.faceUp ? cardArt(card.image) : "/RahmTarot/art/card-back.webp";
    if (art.getAttribute("src") !== src) art.src = src;
    art.className = (card.faceUp ? "front" : "") + (card.reversed ? " rev" : "");
    node.classList.toggle("selected",selected === card.number);
    const angle=cardAngle(table,card);
    node.style.setProperty("--card-angle",angle+"deg");
    node.classList.toggle("turned",angle!==0);
    node.classList.toggle("small-piece",geo.cardWidth<66);
    node.classList.toggle("crossing",angle%180===90);
    node.classList.toggle("reader-highlight",room?.highlight===card.number);
    node.classList.toggle("under-card",Boolean(crossedPair(table) && card.slot===0 && !card.parent));
    node.style.setProperty("--drawer-color",drawColor(card)||"transparent");
    node.classList.toggle("named-drawer",Boolean(drawColor(card)));
    const notes = noteSummary(card);
    node.classList.toggle("has-card-note",Boolean(card.note));
    const label = positionedCardLabel(card) + (room?.highlight===card.number ? " (리더 선택)" : "") + (notes ? ", " + notes : "");
    node.lastElementChild.hidden = !card.faceUp;
    node.setAttribute("aria-label",label+(card.keywords?", "+card.keywords:"")+(card.faceUp?", Enter로 크게 보기":""));
    if (room?.me.isReader) node.title=label+(card.keywords?"\n"+card.keywords:"");
    else node.removeAttribute("title");
    node.setAttribute("aria-pressed",String(selected === card.number));
    node.style.zIndex = z + 1;
    positionNode(node,drop?.number === card.number ? drop.point : card,geo);
  }
  for (const [number,node] of elements) if (!current.has(number)) { node.remove(); elements.delete(number); }
  placeCardTools();
  const stamp = table.cards.map(c => [c.number,c.displayNumber,c.name,c.faceUp,c.reversed,cardAngle(table,c),cardPosition(c),noteSummary(c),c.drawnBy?.nickname,drawColor(c)].join("/")).join("|") + ":" + selected;
  if (stamp === chipsSignature) return;
  chipsSignature = stamp;
  const list = $("laid-list");
  const focused = list.contains(document.activeElement) ? document.activeElement.dataset.number : null;
  list.replaceChildren();
  if (!table.cards.length) list.append(element("p","카드를 놓으면 자리 순서대로 표시됩니다."));
  for (const card of [...table.cards].sort((a,b)=>String(a.displayNumber??a.number).localeCompare(String(b.displayNumber??b.number),"en",{numeric:true}))) {
    const chip = element("button",undefined,"laid-chip");
    chip.dataset.number = card.number;
    const notes = noteSummary(card);
    chip.setAttribute("aria-label",positionedCardLabel(card) + (notes ? ", " + notes : "") + " 선택");
    chip.setAttribute("aria-pressed",String(selected === card.number));
    const img = new Image(); img.alt = ""; img.src = card.faceUp ? cardArt(card.image) : "/RahmTarot/art/card-back.webp";
    const angle=cardAngle(table,card);
    if (angle || card.reversed) img.style.transform = "rotate("+(angle+(card.reversed?180:0))+"deg)"+(angle%180?" scale(.58)":"");
    const copy=element("span",undefined,"chip-copy");
    copy.append(element("span",cardName(card)));
    const details=[cardPosition(card),card.faceUp ? (card.reversed?"역방향":"정방향") : "",card.turn && card.turn+"°"].filter(Boolean).join(", ");
    if(details)copy.append(element("small",details));
    chip.append(img,element("span",String(card.displayNumber ?? card.number).padStart(2,"0"),"chip-no"),copy);
    if(card.drawnBy?.nickname){
      const by=element("small",card.drawnBy.nickname,"chip-drawer");by.title="뽑은 사람 "+card.drawnBy.nickname;
      if(drawColor(card))by.style.setProperty("--drawer-color",drawColor(card));
      chip.append(by);
    }
    if (notes) {
      const icon = element("i",undefined,"ico i-book chip-note");
      icon.setAttribute("aria-hidden","true");
      chip.title = notes;
      chip.append(icon);
    }
    list.append(chip);
  }
  if (focused) list.querySelector('[data-number="'+focused+'"]')?.focus({preventScroll:true});
}
function automaticSlot() {
  if (!table || (!table.remaining && !table.holding)) return -1;
  return nextOpenSlot(table);
}
function renderActions() {
  fieldZoom.refresh();
  const ready = Boolean(table) && initialized && !busy && !viewer && !table.locked;
  const holding = Boolean(table?.holding);
  const slot = automaticSlot();
  const nextSlot = table?.slots?.[slot];
  let drawLabel = "한 장 뽑기";
  if (nextSlot?.custom) drawLabel = nextSlot.name+"에 "+(holding?"놓기":"뽑기");
  else if (nextSlot?.extra) drawLabel = holding ? "추가 자리에 놓기" : "추가 카드 뽑기";
  else if (slot >= 0) drawLabel = (slot+1)+(holding ? "번 자리에 놓기" : "번 자리에 뽑기");
  else if (holding) drawLabel = "뽑기 취소";
  const canDraw = ready && table.remaining > 0 && !holding && (slot >= 0);
  $("deck").disabled = !canDraw;
  $("draw").disabled = !(canDraw || (holding && ready));
  $("draw-label").textContent = drawLabel;
  $("deck").setAttribute("aria-label","카드 덱 펼치기");
  $("draw").querySelector("i").className = "ico " + (holding ? "i-close" : "i-cards");
  $("shuffle").disabled = !ready || holding || table.remaining < 2;
  if (!GUEST_BUILD) $("new").disabled = !ready;
  $("reader").disabled = !table;
  if (!table) { $("card-context").hidden = true; return; }
  $("deck").classList.toggle("empty-deck",!table.remaining);
  $("remain").textContent = table.remaining;
  const majorOnly = table.spreads?.some(s => s.id === table.spread && s.majorOnly);
  $("deck-total").textContent = majorOnly ? "/ 22장" : "/ 78장";
  $("count").textContent = table.cards.length + "장";
  $("laid-count").textContent = table.cards.length;
  $("empty").hidden = Boolean(table.cards.length || table.slots?.length);
  $("empty-text").textContent = "첫 카드를 기다리는 중";
  const sel = selectedCard();

  field.classList.toggle("placing",Boolean(slotPlacement));
  field.classList.toggle("adding-slot",Boolean(slotPlacement));
if (!GUEST_BUILD) {
    $("add-slot").setAttribute("aria-pressed",String(Boolean(slotPlacement)));
    $("add-slot").textContent=slotPlacement?"자리 추가 취소":"자유 자리 추가";
}

  const showTools = sel && !slotPlacement && (!viewer || sel.faceUp);
  $("card-tools").hidden = !showTools;
  $("rotate-90").hidden = viewer || table.locked;
  const uprightOnly=room?.allowReversed===false;
  $("rotate").hidden = viewer || table.locked || (uprightOnly && !sel?.reversed);
  $("rotate").title=uprightOnly?"180° 돌려 정방향으로 되돌리기":"180° 돌려 정방향과 역방향 전환";
  $("inspect").hidden = !sel?.faceUp;
  $("inspect").querySelector("span").textContent = "크게 보기";
  const returnButton = $("return-card");
  returnButton.hidden = viewer || table.locked || !sel;
  returnButton.disabled = !ready || !sel;
  returnButton.title = sel ? cardName(sel) + " 한 장을 덱에 넣기" : "";
  returnButton.setAttribute("aria-label", returnButton.title || "덱에 넣기");
  for (const id of ["rotate-90","rotate"]) $(id).disabled = !ready;
  $("selected-name").textContent = sel ? positionedCardLabel(sel) : "";
  $("hint").textContent = table.locked ? (table.cards.length ? "카드 선택 및 확대 가능" : "") : slotPlacement
    ? (window.matchMedia("(pointer: coarse), (max-width: 700px)").matches
      ? "필드의 빈 곳을 누르세요. 취소하려면 [자리 추가 취소]를 누르세요."
      : "위치를 클릭하거나 방향키로 고른 뒤 Enter를 누르세요. Esc로 취소할 수 있어요.") : viewer
    ? (table.holding ? "참여자가 덱에서 한 장을 뽑았어요." : "")
    : holding ? "손에 남아 있는 카드를 다음 자리에 놓거나 Esc로 덱에 돌려보내세요."

        : table.spread==="priestess" && slot===8 ? "앞의 여덟 장을 읽은 뒤 9번을 뽑으세요. 메이저일 때만 해석해요."
        : nextSlot?.custom ? "다음 자리 "+nextSlot.name
        : nextSlot?.extra ? "스프레드 배치 완료 (다음 자리 "+nextSlot.name+")"
        : nextSlot?.name===(slot+1)+"번 자리" ? "덱을 펼쳐 카드를 골라 주세요."
        : nextSlot ? "다음 자리 "+slotLabel(nextSlot,slot)
        : table.cards.length ? "공개된 카드의 오른쪽 위 아이콘을 누르거나 카드를 더블클릭해 크게 보세요." : "덱에서 첫 카드를 뽑아 보세요.";
  $("controls-hint").hidden = Boolean(showTools) || !$("hint").textContent;
  const wideDraw = $("wide-draw");
  wideDraw.hidden = viewer || table.locked;
  wideDraw.disabled = $("draw").disabled;
  wideDraw.textContent = "한 장 뽑기";
  wideDraw.title = drawLabel;
  $("wide-fan").hidden = viewer || table.locked;
  $("desk-remaining").textContent = table.remaining;
  $("wide-fan").disabled = !canDraw;
}
function render() {
  if (table) {
    if (!selectedCard()) { selected=null; }
    if (returnPrompt && $("dialog").open && !sameReturnTarget(returnPrompt)) $("dialog").close();
    renderCards();
    if (detailCard && $("dialog").open) {
      const current = detailCard.synthesis ? table.synthesis : table.cards.find(card => card.number === detailCard.number);
      if (!current?.image || (!detailCard.synthesis && !current.faceUp) || current.image !== detailCard.image) $("dialog").close();
      else {
        detailCard.update(current);
      }
    }
  }
  renderActions();

  showRoom(room,selectedCard(),busy);
  if(room?.joined)renderRoomChat(room,acceptRoom,chatMemberColor);
  fieldMemos.update();

  renderPreview();
}
async function pick() {
  if (!table) return;

  const slot = automaticSlot();
  if (slot >= 0) await action("draw-slot",{slot});

}
async function cancelPick() {
  if (await action("cancel")) notify("손에 든 카드를 덱 위에 돌려놓았어요.");
}
$("draw").onclick = pick;
$("deck").onclick = () => $("wide-fan").click();
$("shuffle").onclick = async () => {
  if (await action("shuffle")) {
    const stack = document.querySelector(".deck-stack");
    stack.classList.remove("shuffling"); void stack.offsetWidth; stack.classList.add("shuffling");
    notify("남은 카드 " + table.remaining + "장을 섞었어요.");
  }
};
function choose(number) {
  selected=number;
  render();
  showRoomNotes?.follow(selectedCard());
  if (!GUEST_BUILD && room?.me.isReader && !room.active?.pendingSave) void shareHighlight?.(number);
}
if (!GUEST_BUILD) {
  $("add-slot").onclick=()=>{
    if(!room?.me.isReader||!table||table.locked||busy)return;
    slotPlacement=slotPlacement?null:{fieldId:table.fieldId,x:.5,y:.5};
    choose(null);
    if(slotPlacement)field.focus({preventScroll:true});
  };
}

function promptSlotName(point){
  const fieldId=slotPlacement.fieldId;
  slotPlacement=null;render();
  const form=element("form",undefined,"slot-form"),label=element("label","자리 이름 (선택)"),input=element("input");
  input.maxLength=48;label.append(input);
  const controls=element("div",undefined,"modal-actions"),cancel=element("button","취소","outline"),save=element("button","자리 추가","primary");
  const feedback=element("p");feedback.setAttribute("role","status");
  cancel.type="button";cancel.onclick=()=>$("dialog").close();save.type="submit";
  controls.append(cancel,save);form.append(label,feedback,controls);
  form.onsubmit=async event=>{
    event.preventDefault();
    if(save.disabled)return;
    if(table?.fieldId!==fieldId){$("dialog").close();notify("필드가 바뀌었습니다.");return;}
    save.disabled=true;
    if(await action("add-slot",{...point,fieldId,name:input.value.trim()})){
      $("dialog").close();notify("새 자리에 다음 카드가 놓여요.");
    }else{feedback.textContent=$("notice").textContent;save.disabled=false;}
  };
  modal("자유 자리 추가",form);input.focus();
}
field.addEventListener("click",async event => {
  if (!table) return;
  if(!GUEST_BUILD && slotPlacement){
    if(event.target.closest(".piece,.slot-caption,#card-context")){notify("비어 있는 곳을 선택해 주세요.");return;}
    if(!room?.me.isReader||slotPlacement.fieldId!==table.fieldId)return;
    promptSlotName(event.detail===0?{x:slotPlacement.x,y:slotPlacement.y}:normalized(event.clientX,event.clientY));
    return;
  }
  const node = event.target.closest(".piece");
  if (!viewer && pendingDraw) return;

  choose(node ? Number(node.dataset.number) : null);
  if (node && ((viewer && !showRoomNotes?.visible()) || event.detail >= 2 || event.target.closest(".card-zoom-hit"))) {
    inspectCard(selectedCard());
  }
});
field.addEventListener("pointermove",event => {
  if (event.pointerType === "touch" || drag) return;

  if(slotPlacement)Object.assign(slotPlacement,normalized(event.clientX,event.clientY));
  if (table?.holding || slotPlacement) renderPreview();
});
field.addEventListener("pointerleave",() => {

  if (!preview.hidden || dropFrame) renderPreview();
});
// A drag can generate a synthetic click on release. A new physical press is always a new interaction.
window.addEventListener("pointerdown",() => { suppressClick = false; },true);
window.addEventListener("click",event => {
  if (suppressClick && event.detail > 0) {
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
},true);
$("laid-list").addEventListener("click",event => {
  const chip = event.target.closest(".laid-chip");
  if (chip) {
    choose(Number(chip.dataset.number));
    fieldZoom.reveal(elements.get(selected));
  }
});
$("rotate").onclick = () => action("rotate",{number:selected});
$("rotate-90").onclick = () => action("rotate-90",{number:selected});

function sameReturnTarget(target) {
  const card = selectedCard();
  return card?.number === target.number && card.drawChoice === target.drawChoice &&
    table.id === target.tableId && table.fieldId === target.fieldId;
}
$("return-card").onclick = () => {
  const card = selectedCard();
  if (!card || viewer || busy || table?.locked) return;
  const target = {tableId:table.id, fieldId:table.fieldId, number:card.number, drawChoice:card.drawChoice};
  const children = table.cards.filter(child => child.parent === card.number)
    .map(child => child.number).sort((a,b) => a-b);
  async function putBack() {
    if (!sameReturnTarget(target)) { notify("선택한 카드가 바뀌었어요. 필드를 확인해 주세요."); return; }
    const data = {number:card.number};
    Object.assign(data, {fieldId:target.fieldId, drawChoice:target.drawChoice, children});
    if (await action("return-card", data)) {
      notify(cardName(card) + " 카드를 덱에 넣었어요.");
      if (!selectedCard() && !$("dialog").open) field.focus({preventScroll:true});
    }
  }
  if (!children.length) { void putBack(); return; }
  const buttons = element("div", undefined, "modal-actions");
  const cancel = element("button", "취소", "outline"), confirm = element("button", "이 카드만 덱에 넣기", "primary");
  cancel.onclick = () => $("dialog").close();
  confirm.onclick = () => { $("dialog").close(); void putBack(); };
  buttons.append(cancel, confirm);
  modal(cardName(card) + " 카드를 덱에 넣을까요?",
    element("p", "연결된 보조 카드는 지금 위치에서 각각 독립된 카드로 남아요."), buttons);
  returnPrompt = target;
};

function dragStart(event,deck) {
  if (viewer || !table || table.locked || busy || drag || table.holding || slotPlacement || event.button!==0 || !event.isPrimary) return;
  if (event.target.closest(".card-zoom-hit")) return;
  const node = deck ? $("deck") : event.target.closest(".piece");
  if (!node || (deck && $("deck").disabled)) return;
  const box = node.getBoundingClientRect();
  drag = {id:event.pointerId, deck, node, number:deck?null:Number(node.dataset.number), x:event.clientX,y:event.clientY,
    offsetX:deck?0:event.clientX-box.left-box.width/2,offsetY:deck?0:event.clientY-box.top-box.height/2, active:false};
  node.setPointerCapture(event.pointerId);
}
$("deck").addEventListener("pointerdown",event=>dragStart(event,true));
pieces.addEventListener("pointerdown",event=>dragStart(event,false));
window.addEventListener("pointermove",event => {
  if (!drag || drag.id!==event.pointerId) return;
  if (!drag.active && Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<6) return;
  if (!drag.active) {
    drag.active=true; 
    if (drag.deck) { drag.ghost=element("div",undefined,"deck-ghost"); document.body.append(drag.ghost); }
    else { selected=drag.number; render(); drag.node.classList.add("dragging"); }
  }
  event.preventDefault();
  if (drag.deck) {
    const g=geometry(), inside=overField(event.clientX,event.clientY);
    drag.targetPoint = null;
    if (inside) drag.targetPoint = table.slots[automaticSlot()];
    drag.ghost.hidden = inside;
    if (!inside) { drag.ghost.style.left=event.clientX+"px"; drag.ghost.style.top=event.clientY+"px"; }
    renderPreview(g);
  }
  else {
    drag.px=event.clientX;
    drag.py=event.clientY;
    moveDraggedCard();
    const direction=edgeDirection();
    if (!direction.x && !direction.y) stopSliding();
    else if (!drag.timer && !drag.frame) {
      drag.timer=setTimeout(()=>{
        drag.timer=null;
        drag.frame=requestAnimationFrame(slideField);
      },200);
    }
  }
},{passive:false});
function moveDraggedCard() {
  const {node,px,py,offsetX,offsetY}=drag, g=geometry();
  markDestination(selectedCard(),slotAt(selectedCard(),px,py));
  positionNode(node,normalized(px-offsetX,py-offsetY,g),g);
}
// Holding a card near the edge reveals more table without a separate pan
// gesture. A quick drop onto an outer slot must not move the camera.
function edgeDirection() {
  const r=fieldViewport.getBoundingClientRect();
  const {px,py}=drag;
  if (px<r.left || px>r.right || py<r.top || py>r.bottom) return {x:0,y:0};
  const delta=(v,lo,hi)=>Math.max(0,1-(hi-v)/32)-Math.max(0,1-(v-lo)/32);
  return {x:delta(px,r.left,r.right),y:delta(py,r.top,r.bottom)};
}
function slideField(now) {
  if (!drag?.active) return;
  drag.frame=null;
  const {x,y}=edgeDirection();
  const step=Math.min(32,now-(drag.lastFrame??now-16))*.72;
  drag.lastFrame=now;
  if (!fieldZoom.slideBy(Math.round(x*step),Math.round(y*step))) return;
  moveDraggedCard();
  drag.frame=requestAnimationFrame(slideField);
}
function stopSliding() {
  clearTimeout(drag.timer);
  cancelAnimationFrame(drag.frame);
  drag.timer=drag.frame=drag.lastFrame=null;
}
function cancelDrag() {
  if (!drag) return;
  const item=drag;
  stopSliding();
  drag=null;
  markDestination(null,null);
  if (item.active) suppressClick=true;
  item.ghost?.remove(); item.node.classList.remove("dragging");
  if (item.node.hasPointerCapture(item.id)) item.node.releasePointerCapture(item.id);
}
async function dragEnd(event,cancel) {
  if (!drag || drag.id!==event.pointerId) return;
  const item=drag;
  cancelDrag();
  if (!item.active) return;
  if (cancel || !overField(event.clientX,event.clientY)) { render(); return; }
  const g=geometry();
  if (item.deck) { await pick(); return; }
  const point=normalized(event.clientX-item.offsetX,event.clientY-item.offsetY,g);
  if (item.deck) await action("draw-place",point);
  else {
    const card = table.cards.find(candidate => candidate.number === item.number);
    await moveCard(card,point,slotAt(card,event.clientX,event.clientY));
  }
}
window.addEventListener("pointerup",event=>dragEnd(event,false));
window.addEventListener("pointercancel",event=>dragEnd(event,true));
window.addEventListener("lostpointercapture",event=>{
  if (drag?.id === event.pointerId && drag.node === event.target) { cancelDrag(); render(); }
});
window.addEventListener("blur",()=>{ if (drag) { cancelDrag(); render(); } });
function cardKeys(event) {
  const keyCard = event.target.closest(".piece, .laid-chip");
  if (event.key === "Enter" && keyCard && !slotPlacement && !table?.holding) {
    const card = table?.cards.find(c => c.number === Number(keyCard.dataset.number));
    if (card?.faceUp) {
      event.preventDefault();
      choose(card.number);
      inspectCard(card);
      return;
    }
  }
  if (event.key === "Tab" && selected != null && !$("card-context").hidden) {
    const anchor = $("pieces").querySelector('.piece[data-number="' + selected + '"]');
    const firstTool = $("context-inspect");
    const destination = event.shiftKey && event.target === firstTool ? anchor :
      !event.shiftKey && event.target === anchor ? firstTool : null;
    if (destination) {
      event.preventDefault();
      destination.focus({preventScroll:true});
      return;
    }
  }
  if (!table || viewer || busy || table.locked) return;
  if(!GUEST_BUILD && slotPlacement && event.target===field){
    const offsets={ArrowLeft:[-.05,0],ArrowRight:[.05,0],ArrowUp:[0,-.05],ArrowDown:[0,.05]};
    const d=offsets[event.key];
    if(d){event.preventDefault();slotPlacement.x=clamp(slotPlacement.x+d[0]);slotPlacement.y=clamp(slotPlacement.y+d[1]);renderPreview();fieldZoom.reveal(preview);}
    else if(event.key==="Enter"){event.preventDefault();promptSlotName({x:slotPlacement.x,y:slotPlacement.y});}
    return;
  }
  const focusCard = event.target.closest(".piece, .laid-chip");
  const sel = focusCard ? table.cards.find(card => card.number === Number(focusCard.dataset.number)) : selectedCard();

  if (!sel || table.holding) return;
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const offset={ArrowLeft:[-.035,0],ArrowRight:[.035,0],ArrowUp:[0,-.045],ArrowDown:[0,.045]}[event.key];
  if (offset) {
    event.preventDefault();
    selected = sel.number;
    const geo = geometry();
    const x = offset[0] ? geo.xFromLeft(geo.xAt(sel.x) + offset[0] * geo.w/(1+2*(table.fieldMargin || 0))) : sel.x;
    moveCard(sel,{x,y:geo.yFromTop(geo.yAt(sel.y)+offset[1]*geo.h/(1+2*(table.fieldMargin || 0)))},null);
  }
}
field.addEventListener("keydown",cardKeys);
$("laid-list").addEventListener("keydown",cardKeys);
let deskScroll=0;
function toggleField(on) {
  if (on) deskScroll=window.scrollY;
  $("board").classList.toggle("expanded",on); document.body.classList.toggle("field-open",on);
  showWideChat(on && window.matchMedia("(min-width: 901px)").matches);
  $("expand").setAttribute("aria-label",on?"전체 화면 닫기":"필드 전체 화면");
  $("expand").setAttribute("title",on?"전체 화면 닫기":"필드 전체 화면");
  $("expand").setAttribute("aria-pressed",String(on));
  renderActions();
  if (!on) window.scrollTo(0,deskScroll);
}
function showWideChat(visible) {
  document.body.classList.toggle("wide-chat-open", visible);
  $("wide-chat").setAttribute("aria-expanded", String(visible));
  $("wide-chat").textContent = visible ? "채팅 접기" : "채팅 펼치기";
}
$("wide-chat").onclick=()=>showWideChat(!document.body.classList.contains("wide-chat-open"));
$("wide-draw").onclick=pick;

$("expand").onclick=()=>toggleField(!$("board").classList.contains("expanded"));
window.addEventListener("keydown",event=>{
  if(event.key!=="Escape" || event.defaultPrevented || event.isComposing || document.querySelector("dialog[open]")) return;
  if(slotPlacement){slotPlacement=null;render();}
  else if (drag) { cancelDrag(); render(); }
  else if (table?.holding && !viewer && !busy) { cancelPick(); }
  else if ($("board").classList.contains("expanded")) toggleField(false);
});
new ResizeObserver(()=>{if(table && !drag)renderCards();}).observe(field);

function modal(title,...content) {
  returnPrompt=null;detailCard=null;
  $("dialog-title").textContent=title; $("dialog-content").replaceChildren(...content);
  if (!$("dialog").open) $("dialog").showModal();
}
$("close").onclick=()=>$("dialog").close();
$("dialog").addEventListener("close",()=>{if (!$("dialog").open) { detailCard=null; returnPrompt=null; }});
$("dialog").addEventListener("click",event=>{
  if(event.target!==$("dialog"))return;
  const r=$("dialog").getBoundingClientRect();
  if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)$("dialog").close();
});
$("help").onclick=()=>{
  if (!viewer || !room?.table) {
    if (GUEST_BUILD) window.open("/RahmTarot/guide.html#guest","_blank","noopener,noreferrer");
    else {
      import("./guide.js").then(({openTableGuide})=>openTableGuide("reader"))
        .catch(()=>window.open("/RahmTarot/guide.html#reader","_blank","noopener"));
    }
    return;
  }
  const list=element("ol");
  const steps = ["리더와 게스트가 놓은 카드를 같은 필드에서 함께 봐요.", "카드를 한 번 누르면 확대됩니다. 메모창이 열려 있으면 카드 오른쪽 위의 확대 버튼을 누르세요."];

  steps.unshift("카드 필드의 ‘카드 맞춤’을 누르면 놓인 카드를 함께 크게 볼 수 있어요. −와 +로 배율을 바꾸고 빈 곳을 끌어 이동하세요. 배율 숫자를 누르면 100%로 돌아가요.");
  for(const line of steps)list.append(element("li",line));
  modal("테이블 사용 방법",list);
};
if (!GUEST_BUILD) {
  $("new").onclick=async()=>{
    const field=table?.fieldId;
    if(notes?.hasPending() && !await notes.flushAll())return notify("저장되지 않은 메모를 확인해 주세요.");
    if(!table || table.locked || table.fieldId!==field)return;
    const {id,fieldId,revision}=table;
    const text=element("div");
    text.append(
      element("p","모든 카드를 덱으로 돌려놓습니다."),
      element("strong","초기화 항목"),
      element("p","스프레드, 자유 자리, 참여자 지정, 카드 메모, 자리 메모"),
      element("strong","유지 항목"),
      element("p","게스트, 현재 질문, 종합 메모")
    );
    if(table.previousNotes?.length)text.append(element("p","이전 배열과 덱에 남은 메모도 삭제됩니다."));

    const buttons=element("div",undefined,"modal-actions"), keep=element("button","취소","outline"), reset=element("button","필드 초기화","primary");
    keep.onclick=()=>$("dialog").close();
    reset.onclick=async()=>{
      if(!table||table.id!==id||table.fieldId!==fieldId||table.revision!==revision){
        $("dialog").close();
        notify("필드가 바뀌었어요. 다시 확인해 주세요.");
        return;
      }
      reset.disabled=true;
      if(await action("reset")){
        $("dialog").close();
        notify("필드를 초기화했어요.");
      }
      reset.disabled=false;
    };
    buttons.append(keep,reset);
    addSaveWarning(room,true,buttons,reset);
    modal("필드를 초기화할까요?",text,buttons);
  };
}

function inspectCard(card, synthesis=false) {
  if (!card?.image || (!synthesis && !card.faceUp)) return;
  fieldMemos?.hide();
  const box=element("div",undefined,"card-detail"), figure=element("figure"), img=new Image(), caption=element("figcaption");
  figure.append(img,caption);box.append(figure);
  const info=element("div",undefined,"detail-reading");
  const keywords=element("p",undefined,"detail-keywords");
  const navigation=element("nav",undefined,"detail-navigation");
  navigation.setAttribute("aria-label","스프레드 자리 이동");
  const previous=element("button","‹ 이전 자리","outline"), next=element("button","다음 자리 ›","outline");
  previous.type=next.type="button";
  previous.id="detail-previous"; next.id="detail-next";
  navigation.append(previous,next);

  box.classList.add("with-reading");
  info.append(keywords,navigation);box.append(info);

  function update(current) {
    if (img.getAttribute("src") !== cardArt(current.image)) img.src=cardArt(current.image);
    img.alt=current.name;
    const position=synthesis ? "종합" : cardPosition(current);
    const title=position ? current.name+" ("+position+")" : current.name;
    if ($("dialog-title").textContent!==title) $("dialog-title").textContent=title;
    img.classList.toggle("reversed",Boolean(current.reversed));
    caption.textContent=synthesis ? current.formula : current.family+" ("+(current.reversed?"역방향":"정방향")+")";

    if (synthesis) { info.hidden=true; return; }
    keywords.hidden=!current.keywords;
    const keywordText=current.keywords?"[키워드] "+current.keywords:"";
    if(current.drawnBy)caption.textContent+=", "+current.drawnBy.nickname+" 뽑음";
    if (keywords.textContent!==keywordText) keywords.textContent=keywordText;
    const activeSlot=current.parent == null ? current.slot : table.cards.find(c=>c.number===current.parent)?.slot;
    const occupied=table.cards.filter(c=>c.faceUp && c.parent == null && Number.isInteger(c.slot)).sort((a,b)=>a.slot-b.slot);
    const before=Number.isInteger(activeSlot) && occupied.filter(c=>c.slot<activeSlot).at(-1);
    const after=Number.isInteger(activeSlot) && occupied.find(c=>c.slot>activeSlot);
    navigation.hidden=!before && !after;
    setDestination(previous,before,"이전 자리");
    setDestination(next,after,"다음 자리");
  }
  function setDestination(button,target,label) {
    button.disabled=!target;
    button.setAttribute("aria-label",target ? label+", "+cardPosition(target) : label);
    button.onclick=target ? ()=>{
      detailCard.number=target.number;
      detailCard.image=target.image;
      choose(target.number);
      $("dialog").scrollTop=0;
      if (button.disabled) (button===next?previous:next).focus({preventScroll:true});
    } : null;
  }
  modal(card.name,box);
  detailCard={number:card.number,image:card.image,synthesis,update};
  update(card);
}
$("inspect").onclick=()=>inspectCard(selectedCard());
$("inspect-synthesis").onclick=event=>{
  event.stopPropagation();
  if (!slotPlacement && !table?.holding) inspectCard(table?.synthesis,true);
};
$("reader").onclick=()=>{
  if(!table)return;
  const url=new URL(location.href);url.hash="view="+table.id;
  const text=element("p","같은 테이블을 읽기 전용으로 열어요. 카드를 뽑거나 옮기면 관전 화면에도 반영돼요.");
  const input=element("input");input.readOnly=true;input.value=url.href;input.setAttribute("aria-label","관전 화면 주소");
  const buttons=element("div",undefined,"modal-actions"),copy=element("button","주소 복사","outline"),open=element("a","화면 열기","primary modal-link");
  copy.onclick=async()=>{try{await navigator.clipboard.writeText(input.value);copy.textContent="복사됨";}catch{input.select();notify("선택한 주소를 복사해 주세요.");}};
  open.href=url.href;open.target="_blank";open.rel="noopener";buttons.append(copy,open);
  modal("관전 화면",text,input,buttons);
};
$("retry").onclick=init;
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});
window.addEventListener("rahm-update",()=>{ if(initialized)void refresh(true); });
{
  document.body.classList.add("online-room","waiting-room");
  setupReadingDesk();
  prepareRoomChat(notify);
  // Child windows keep a foreground clock when the table tab is in the background.
  let lastWindowPoll=-Infinity;
  window.addEventListener("room-window-active",()=>{
    if(!document.hidden || !initialized || performance.now()-lastWindowPoll<550)return;
    lastWindowPoll=performance.now();
    void refresh(true);
  });
  // Never lock the whole board or disable the focused editor for a background save.
  notes=createNoteSync({current:()=>room,notify,write:async data=>{
    try{
      const result=await guestRequest(roomApi(roomId)+"/board",{...data,actionId:uuid()});
      acceptRoom(result.room);
    }catch(error){
      if(error.room)acceptRoom(error.room);
      throw error;
    }
  }});
  const flushNotes=()=>{if(notes.hasPending())void notes.flushAll();};
  window.addEventListener("online",flushNotes);
  window.addEventListener("pagehide",flushNotes);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)flushNotes();});
  if (!GUEST_BUILD) shareHighlight=setupHighlight({current:()=>room,notify,acceptRoom});
  showRoomNotes=setupRoomPanel({current:()=>room,selectedCard,choose,command:roomCommand,action,modal,notify,geometry,notes,acceptRoom});
}
// Local reads reconcile changes missed during a drag or an in-flight operation.
setInterval(()=>{if(initialized)void refresh();},1200);
init();
