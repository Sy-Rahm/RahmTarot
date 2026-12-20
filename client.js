import { apiFetch, siteRoot, cardArt } from "./transport.js";
import { prepareGuest, guestRequest, roomApi, roomAddress, inviteId, recentRoom, forgetRoom } from "./guest.js";
import { createNoteSync } from "./note-sync.js";
import { setupHighlight } from "./pointing.js";
import { addSaveWarning,clearDownloadHistory } from "./download-history.js";
import { nextOpenSlot, setupRoomPanel, showRoom } from "./room-panel.js";
import { setupFieldMemos } from "./field-memos.js";
import { setupCardContext } from "./card-context.js";
import { setupFieldZoom } from "./field-zoom.js";
import { renderRoomChat, refreshTyping, prepareRoomChat } from "./room-chat.js";
import { setupReadingDesk } from "./reading-desk.js";
import { renderGuestList } from "./guest-list.js";
import { startRoomPresence } from "./room-presence.js";
import { cardAngle, sideways, paintOrder, weekFit, fittingWidth } from "./card-layout.js";

const roomQuery=new URL(location.href).searchParams.get("room");
const online=roomQuery!==null;
const roomId=inviteId(roomQuery || "");
let room=null;
const $ = id => document.getElementById(id);
const field = $("surface");
const showCardContext = setupCardContext(field);
const pieces = $("pieces");
const readingLink = new URLSearchParams(location.hash.slice(1)).get("view");
let viewer = online || readingLink !== null;
const storageKey = "wolha.table.v1";
const elements = new Map();
const ruler = document.createElement("div");
ruler.className = "card-ruler";
ruler.style.cssText = "width:var(--cw);height:var(--ch);position:absolute;visibility:hidden;pointer-events:none";
field.append(ruler);
let table = null;
let editor = "";
let selected = null;
let slotPlacement = null;
let dropFrame = null;
let busy = false;
let drag = null;
let suppressClick = false;
let fieldPointer = null;
let pendingDrop = null;
let pendingDraw = null;
let queuedPlacement = false;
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
let fastSyncUntil = 0;
let detailCard = null;
let returnPrompt = null;
let showRoomNotes, notes, shareHighlight;
const fieldMemos = online ? setupFieldMemos({
  field, current: () => room,
  edit: target => showRoomNotes.open(target),
  blocked: () => Boolean(showRoomNotes?.visible() || drag?.active || table?.holding || pendingDrop),
}) : null;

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
async function fetchJson(path, options = {}) {
  const response = await apiFetch(path, {cache:"no-store", ...options, signal:AbortSignal.timeout(9000)});
  const reply = await response.json();
  if (!response.ok) {
    const error = new Error(reply.error || "요청을 처리하지 못했어요.");
    error.status = response.status;
    error.table = reply.table;
    throw error;
  }
  return reply;
}
function readSaved() {
  try { return JSON.parse(localStorage.getItem(storageKey)); } catch { return null; }
}
function storeSession(id, editor) {
  try { localStorage.setItem(storageKey, JSON.stringify({id, editor})); }
  catch { notify("이 브라우저에서는 새로고침 후 필드를 복원하기 어려워요."); }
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
  if(!room)startRoomPresence(roomId);
  if (next.active && (next.active.roundId !== room?.active?.roundId ||
      next.table?.revision !== room?.table?.revision)) {
    fastSyncUntil = performance.now() + 8000;
  }
  const roundChanged=room?.active?.roundId!==next.active?.roundId;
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
    fieldZoom.reset();
    if((roundChanged || detailCard) && $("dialog").open)$("dialog").close();
    if(roundChanged && $("board").classList.contains("expanded"))toggleField(false);
    cancelDrag();
    selected=null; fieldPointer=null; chipsSignature="";
  }
  if(next.table?.locked && !room?.table?.locked){
    cancelDrag(); slotPlacement=null;
    if(returnPrompt && $("dialog").open)$("dialog").close();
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
  // Polls may update typing even when the board and message history are unchanged.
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
  try{await prepareGuest();const result=await guestRequest(roomApi(roomId));acceptSnapshot(result);connection();}
  catch(error){if(error.status===404){forgetRoom(roomId);location.replace(siteRoot);}else connection(error.message);}
  finally{busy=false;render();}
}
async function init() {
  if(online){await roomInit();return;}
  if (busy) return;
  if (table) { await refresh(true); return; }
  busy = true;
  document.body.classList.toggle("viewer", viewer);
  if (viewer) {
    $("title").textContent = "관전 화면";
    $("lead").textContent = "펼쳐지는 카드를 함께 보며 리딩을 진행하세요.";
    if (!readingLink) { connection("관전 화면의 주소를 확인해 주세요."); busy = false; return; }
  }
  try {
    const saved = viewer ? { id:readingLink } : readSaved();
    let restored = null;
    if (saved?.id && (viewer || saved.editor)) {
      try { restored = await fetchJson("/api/tables/" + encodeURIComponent(saved.id)); }
      catch (error) { if (viewer || error.status !== 404) throw error; }
    }
    if (restored) { table = restored.table; editor = saved.editor || ""; }
    else {
      const created = await fetchJson("/api/tables",{method:"POST"});
      table = created.table; editor = created.editor;
      storeSession(table.id, editor);
    }
    initialized = true;
    connection();
  } catch (error) { connection(error.status ? error.message : "서버에 연결할 수 없어요. 연결 상태를 확인해 주세요."); }
  finally { busy = false; render(); }
}
async function refresh(force = false) {
  if(online){
    if(!room||busy||reading||drag||(document.hidden&&!force))return;
    reading=true;
    try{const result=await guestRequest(roomApi(roomId));if(!busy&&!drag)acceptSnapshot(result);connection();}
    catch(error){if(error.status===404){acceptRoom(null);}else connection(error.message);}
    finally{reading=false;}
    return;
  }
  if (!table || busy || reading || drag || (document.hidden && !force)) return;
  reading = true;
  try {
    const {table:latest} = await fetchJson("/api/tables/" + table.id);
    if (!busy && !drag && latest.revision > table.revision) { table = latest; render(); }
    connection();
  } catch (error) { connection(error.status ? error.message : "필드와 연결이 끊어졌어요. 다시 연결하고 있어요."); }
  finally { reading = false; }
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
  if(online){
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
  busy = true;
  const data = {type, revision:table.revision, actionId:uuid(), ...extra};
  const send = () => fetchJson("/api/tables/" + table.id + "/actions", {
    method:"POST", headers:{"Content-Type":"application/json", Authorization:"Bearer " + editor}, body:JSON.stringify(data)
  });
  renderActions();
  try {
    let reply;
    try { reply = await send(); }
    catch (error) {
      if (error.status) throw error;
      reply = await send();
    }
    const oldNumbers = new Set(table.cards.map(card => card.number));
    table = reply.table;
    if (type === "place" || type === "draw-place") selected = table.cards.find(card => !oldNumbers.has(card.number))?.number ?? selected;
    if (type === "draw" || type === "reset") selected = null;
    connection();
    return true;
  } catch (error) {
    if (error.table) table = error.table;
    if (error.status) notify(error.message);
    else connection("서버 응답을 받지 못했어요. 다시 연결하면 필드를 확인할 수 있어요.");
    return false;
  } finally { busy = false; render(); }
}
// Reserve a caption below each card and below the last row (20px text + 5px gap).
const slotCaptionSpace = 25;
// Retain the saved preset coordinates while grouping three cards on large fields.
// The two outer bands still reach the field edges for free placement.
const threeCardEdge = .18;
function displayEdge(width) {
  if (!online || !["timeline", "relation"].includes(table?.spread)) return threeCardEdge;
  const spacing = Math.min(340, Math.max(260, width * .17 + 36));
  return Math.max(threeCardEdge, .5 - spacing / Math.max(width, 1));
}
function mapFieldX(x, from, to) {
  if (from === to) return x;
  if (x < from) return x * to / from;
  if (x > 1 - from) return 1 - (1 - x) * to / from;
  return .5 + (x - .5) * (.5 - to) / (.5 - from);
}
let fittedTable, fittedWidth, fittedHeight;
function fitSlotCards(box, edge,from,fit,wideEdges) {
  if (!online || !table || (table === fittedTable && box.width === fittedWidth && box.height === fittedHeight)) return;
  fittedTable = table; fittedWidth = box.width; fittedHeight = box.height;
  if(fit)$("board").style.setProperty("--cw",fit.width+"px");
  else $("board").style.removeProperty("--cw");
  const occupied = new Set(table?.cards.map(card => card.slot));
  const wideSlots=new Set(table.cards.filter(card=>!card.parent && sideways(table,card)).map(card=>card.slot));
  const slots = table.slots?.map((slot,index)=>wideSlots.has(index)?{...slot,turn:90}:slot)
    .filter((slot, index) => !slot.custom && (!slot.extra || slot.note || occupied.has(index)));
  if (slots && table.synthesis) slots.push(table.synthesis);
  const xs = slots?.map(slot => mapFieldX(slot.x, from, edge));
  // Slot centres share the card-width padding in geometry(). Size cards so adjacent
  // slots retain a gap on at least one axis, including free and overflow positions.
  const limit = fittingWidth(slots || [], xs, box, slotCaptionSpace,wideEdges);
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
  const box = {width:field.clientWidth, height:field.clientHeight};
  const fit=online && weekFit(table,box);
  const from=fit?.from ?? threeCardEdge, edge=fit?.to ?? displayEdge(box.width);
  const wideEdges=Boolean(table?.cards.some(c=>sideways(table,c)) || table?.slots?.some(s=>s.turn));
  fitSlotCards(box,edge,from,fit,wideEdges);
  const size = getComputedStyle(ruler);
  const cardWidth = parseFloat(size.width), cardHeight = parseFloat(size.height);
  const padX = (wideEdges?cardHeight:cardWidth)/2 + 4, padY = cardHeight/2 + 4;
  const captionSpace = online && table?.slots?.length ? slotCaptionSpace : 0;
  const w = Math.max(1, box.width - padX*2);
  return { box, padX, padY, cardWidth, cardHeight, w,
    h:Math.max(1,box.height - padY*2 - captionSpace),
    xAt: x => padX + mapFieldX(x, from, edge) * w,
    xFromLeft: left => mapFieldX(clamp((left - padX) / w), edge, from) };
}
const clamp = n => Math.max(0, Math.min(1,n));
function normalized(px,py,geo=geometry()) {
  const box = field.getBoundingClientRect();
  return {x:geo.xFromLeft((px-box.left)/fieldZoom.scale),y:clamp(((py-box.top)/fieldZoom.scale-geo.padY)/geo.h)};
}
function overField(x,y) {
  return [fieldViewport,field].every(node => {
    const r=node.getBoundingClientRect(); return x>=r.left && x<=r.right && y>=r.top && y<=r.bottom;
  });
}
function positionNode(node,card,geo) {
  node.style.left = geo.xAt(card.x) + "px";
  node.style.top = (geo.padY + card.y*geo.h) + "px";
}
function captionRoom(slot, neighbours, geo) {
  const x = geo.xAt(slot.x);
  const bottom = geo.padY + slot.y * geo.h + geo.cardHeight / 2;
  const top = bottom + 5, end = top + 20;
  let width = 2 * Math.min(x, geo.box.width - x) - 4;
  for (const other of neighbours) {
    if (other === slot) continue;
    const otherBottom = geo.padY + other.y * geo.h + geo.cardHeight / 2;
    const distance = Math.abs(x - geo.xAt(other.x));
    if (Math.abs(bottom - otherBottom) < 21) width = Math.min(width, distance - 4);
    if (top < otherBottom + 1 && end > otherBottom - geo.cardHeight - 1) {
      width = Math.min(width, 2 * distance - geo.cardWidth - 6);
    }
  }
  return Math.max(geo.cardWidth, Math.floor(width));
}
function cardName(card) { return card.faceUp ? card.name : "뒷면 카드"; }
function noteSummary(card) {
  const slotNote = table.slots?.[card.slot]?.note;
  if (card.note && slotNote) return "카드·자리 메모 있음";
  return card.note ? "카드 메모 있음" : slotNote ? "자리 메모 있음" : "";
}
function slotLabel(slot, index) {
  const position = (index + 1) + "번 자리";
  return slot.name === position ? position : (index + 1) + " · " + slot.name;
}
function cardLabel(card) { return (card.displayNumber ?? card.number) + "번 " + cardName(card) + (card.faceUp ? (card.reversed ? " · 역방향" : " · 정방향") : ""); }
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
  return name.join(" · ");
}
function selectedCard() { return table?.cards.find(card => card.number === selected); }
function localDrop() {
  return pendingDrop && table?.id === pendingDrop.tableId && table.revision === pendingDrop.revision ? pendingDrop : null;
}
function canUseSlots(card) {
  return online && (table?.spread || table?.slots?.some(s=>s.custom)) && card && card.parent == null;
}
function slotAt(card, px, py) {
  if (!canUseSlots(card)) return null;
  const frames = [...Array.from($("slot-marks").children).entries()];
  if(table.slots[1]?.turn) [frames[0],frames[1]]=[frames[1],frames[0]];
  for (const [index, frame] of frames) {
    if (frame.classList.contains("vacant-overflow")) continue;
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
  const hint = table.slots[index].name + (otherCardAt(card,index) ? " · 자리 교환" : " · 놓기");
  if (frame.dataset.dropHint !== hint) frame.dataset.dropHint = hint;
  frame.classList.add("drop-target");
}
function moveCard(card, point, slot) {
  if (!card) return Promise.resolve(false);
  if (slot == null) return action("move", {number:card.number, ...point});
  return action("move", {number:card.number, slot, fromSlot:card.slot, occupant:otherCardAt(card,slot)?.number ?? null,
    fieldId:table.fieldId, spread:table.spread});
}
function renderPreview(geo) {
  const drop = localDrop();
  if (!drag?.active) markDestination(null,null);
  let point = slotPlacement || drag?.targetPoint;
  if (drop && drop.number === undefined) point = drop.point;
  if (!point && !drop && !busy && !table?.locked && !viewer && !drag && fieldPointer && !online && table?.holding) {
    geo ??= geometry();
    point = normalized(fieldPointer.x,fieldPointer.y,geo);
  }
  preview.hidden = !point;
  preview.classList.toggle("new-slot-preview",Boolean(slotPlacement));
  if (!point) return;
  if (preview.getAttribute("src") !== "/RahmTarot/art/card-back.webp") preview.src = "/RahmTarot/art/card-back.webp";
  preview.classList.toggle("crossing",Boolean(point.turn));
  positionNode(preview, point, geo || geometry());
}
function renderCards() {
  const preset = online && table.spreads?.find(spread => spread.id === table.spread);
  const presetSize = preset?.count || 0;
  const detailed = presetSize >= 5 && !preset.participantCount && !preset.straight;
  if(online) {
    $("board").classList.toggle("many-cards",(table.slots?.length || table.cards.length)>=7);
    $("board").classList.toggle("detailed-spread", detailed);
    fieldViewport.classList.toggle("spread-viewport", detailed && presetSize >= 7);
    fieldViewport.classList.toggle("line-viewport", Boolean(preset?.straight && presetSize >= 6));
    fieldViewport.classList.toggle("dense-field", table.slots?.length > 20);
    $("board").dataset.spread = table.spread || "";
  }
  const geo = geometry();
  if(online){
    const summary = $('synthesis-card');
    summary.hidden = !table.synthesis;
    if (table.synthesis) {
      const { image, name, formula } = table.synthesis;
      const art = summary.querySelector('img');
      $("inspect-synthesis").hidden = !image;
      art.hidden = !image;
      if (image && art.getAttribute("src") !== cardArt(image)) art.src = cardArt(image);
      if (!image) art.removeAttribute('src');
      summary.lastElementChild.textContent = name ? '종합 · ' + name : '종합';
      summary.title = formula || '메이저 카드 네 장의 번호를 더해 종합 카드를 구해요.';
      summary.style.width = geo.cardWidth+'px'; summary.style.height = geo.cardHeight+'px';
      positionNode(summary, table.synthesis, geo);
    }
    const layer=$("slot-marks");
    const stamp=[table.spread,table.positionNumbers,geo.w,geo.h,geo.cardWidth,geo.cardHeight,JSON.stringify(table.slots?.map(s=>[s.name,s.x,s.y,s.custom,s.turn]))].join("-");
    const framesChanged = layer.dataset.stamp !== stamp;
    if(framesChanged){
      layer.dataset.stamp=stamp;layer.replaceChildren();
      layer.style.setProperty("--slot-width", geo.cardWidth+"px");
      layer.style.setProperty("--slot-height", geo.cardHeight+"px");
      const compact = (geo.box.width < 520 || geo.cardWidth < 52) && table.slots?.length > 6;
      const presetSlots = detailed ? table.slots.slice(0, presetSize) : [];
      for(const [i,s] of (table.slots||[]).entries()){
        const mark=element("div",undefined,"slot-mark");mark.dataset.slot=String(i);
        let caption = s.name;
        const crossing = i<2 && table.slots[1]?.turn === 90;
        if(crossing) {
          mark.classList.add(i===0?"under-slot":"across-slot");
          caption=(i===0?"① ":"② ")+caption;
        }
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
        if (!crossing && detailed && i < presetSize) label.style.maxWidth = captionRoom(s, presetSlots, geo) + "px";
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
    node.classList.toggle("reader-highlight",online && room?.highlight===card.number);
    node.classList.toggle("under-card",Boolean(table.slots?.[1]?.turn && card.slot===0 && !card.parent));
    node.style.setProperty("--drawer-color",drawColor(card)||"transparent");
    node.classList.toggle("named-drawer",Boolean(drawColor(card)));
    const notes = noteSummary(card);
    node.classList.toggle("has-card-note",Boolean(card.note));
    const label = positionedCardLabel(card) + (room?.highlight===card.number ? " · 리더 선택" : "") + (notes ? " · " + notes : "");
    node.lastElementChild.hidden = !card.faceUp;
    node.setAttribute("aria-label",label+(card.keywords?" · "+card.keywords:"")+(card.faceUp?" · Enter로 크게 보기":""));
    if (!online || room?.me.isReader) node.title=label+(card.keywords?"\n"+card.keywords:"");
    else node.removeAttribute("title");
    node.setAttribute("aria-pressed",String(selected === card.number));
    node.style.zIndex = z + 1;
    positionNode(node,drop?.number === card.number ? drop.point : card,geo);
  }
  for (const [number,node] of elements) if (!current.has(number)) { node.remove(); elements.delete(number); }
  const card = selectedCard();
  const inGesture = table.holding || drag?.active || pendingDrop;
  const canClarify = online && !table.locked && room?.me.canEdit && card?.parent == null && table.remaining > 0;
  showCardContext(inGesture ? null : elements.get(card?.number), card, canClarify, busy, fieldZoom.scale);
  const stamp = table.cards.map(c => [c.number,c.displayNumber,c.name,c.faceUp,c.reversed,cardAngle(table,c),cardPosition(c),noteSummary(c),c.drawnBy?.nickname,drawColor(c)].join("/")).join("|") + ":" + selected;
  if (stamp === chipsSignature) return;
  chipsSignature = stamp;
  const list = $("laid-list");
  const focused = list.contains(document.activeElement) ? document.activeElement.dataset.number : null;
  list.replaceChildren();
  if (!table.cards.length) list.append(element("p","필드에 카드를 놓으면 이곳에 뽑은 순서대로 표시돼요."));
  for (const card of [...table.cards].sort((a,b)=>String(a.displayNumber??a.number).localeCompare(String(b.displayNumber??b.number),"en",{numeric:true}))) {
    const chip = element("button",undefined,"laid-chip");
    chip.dataset.number = card.number;
    const notes = noteSummary(card);
    chip.setAttribute("aria-label",positionedCardLabel(card) + (notes ? " · " + notes : "") + " 선택");
    chip.setAttribute("aria-pressed",String(selected === card.number));
    const img = new Image(); img.alt = ""; img.src = card.faceUp ? cardArt(card.image) : "/RahmTarot/art/card-back.webp";
    const angle=cardAngle(table,card);
    if (angle || card.reversed) img.style.transform = "rotate("+(angle+(card.reversed?180:0))+"deg)"+(angle%180?" scale(.58)":"");
    const copy=element("span",undefined,"chip-copy");
    copy.append(element("span",cardName(card)));
    const details=[cardPosition(card),card.faceUp ? (card.reversed?"역방향":"정방향") : "",card.turn && card.turn+"°"].filter(Boolean).join(" · ");
    if(details)copy.append(element("small",details));
    chip.append(img,element("span",String(card.displayNumber ?? card.number).padStart(2,"0"),"chip-no"),copy);
    if(card.drawnBy?.nickname){
      const by=element("small",card.drawnBy.nickname,"chip-drawer");by.title="뽑은 사람 · "+card.drawnBy.nickname;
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
  if (!online || !table || (!table.remaining && !table.holding)) return -1;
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
  const canDraw = ready && table.remaining > 0 && !holding && (!online || slot >= 0);
  $("deck").disabled = !canDraw;
  $("draw").disabled = !(canDraw || (holding && ready));
  $("draw-label").textContent = drawLabel;
  $("deck").setAttribute("aria-label",online ? "카드 덱 펼치기" : "덱에서 한 장 뽑기");
  $("draw").querySelector("i").className = "ico " + (holding ? "i-close" : "i-cards");
  $("shuffle").disabled = !ready || holding || table.remaining < 2;
  $("new").disabled = !ready; $("reader").disabled = !table;
  if (!table) { $("card-context").hidden = true; return; }
  $("deck").classList.toggle("empty-deck",!table.remaining);
  $("remain").textContent = table.remaining;
  $("count").textContent = table.cards.length + "장";
  $("laid-count").textContent = table.cards.length;
  $("empty").hidden = Boolean(table.cards.length || table.slots?.length);
  $("empty-text").textContent = !online && holding && !viewer ? "카드를 놓을 자리를 눌러주세요" : "첫 카드를 기다리는 중";
  const sel = selectedCard();
  const placing = !viewer && !online && holding;
  field.classList.toggle("placing",placing||Boolean(slotPlacement));
  field.classList.toggle("adding-slot",Boolean(slotPlacement));
  $("add-slot").setAttribute("aria-pressed",String(Boolean(slotPlacement)));
  $("add-slot").textContent=slotPlacement?"자리 추가 취소":"자유 자리 추가";
  const showTools = sel && !slotPlacement && (!viewer || sel.faceUp);
  $("card-tools").hidden = !showTools;
  $("controls-hint").hidden = Boolean(showTools);
  $("rotate-90").hidden = viewer || table.locked || placing;
  const uprightOnly=online && room?.allowReversed===false;
  $("rotate").hidden = viewer || table.locked || placing || (uprightOnly && !sel?.reversed);
  $("rotate").title=uprightOnly?"180° 돌려 정방향으로 되돌리기":"180° 돌려 정방향과 역방향 전환";
  $("inspect").hidden = !sel?.faceUp || placing;
  $("inspect").querySelector("span").textContent = "크게 보기";
  const returnButton = $("return-card");
  returnButton.hidden = viewer || table.locked || !sel;
  returnButton.disabled = !ready || !sel;
  returnButton.title = sel ? cardName(sel) + " 한 장을 덱에 넣기" : "";
  returnButton.setAttribute("aria-label", returnButton.title || "덱에 넣기");
  for (const id of ["rotate-90","rotate"]) $(id).disabled = !ready;
  $("selected-name").textContent = sel ? positionedCardLabel(sel) : "";
  $("hint").textContent = table.locked ? "필드 잠금 중 · 카드 선택과 확대는 계속 사용할 수 있어요." : slotPlacement ? "위치를 클릭하거나 방향키로 고른 뒤 Enter를 누르세요. Esc로 취소할 수 있어요." : viewer
    ? (table.holding ? "참여자가 덱에서 한 장을 뽑았어요." : "참여자가 펼친 필드를 함께 보고 있어요.")
    : holding ? (online ? "손에 남아 있는 카드를 다음 자리에 놓거나 Esc로 덱에 돌려보내세요." : "필드를 눌러 손에 든 카드를 놓으세요.")

        : table.spread==="priestess" && slot===8 ? "앞의 여덟 장을 읽은 뒤 9번을 뽑으세요. 메이저일 때만 해석해요."
        : nextSlot?.custom ? "다음 카드가 놓일 곳 · "+nextSlot.name
        : nextSlot?.extra ? "스프레드 배치 완료 · 다음 자리 "+nextSlot.name
        : nextSlot?.name===(slot+1)+"번 자리" ? "덱을 펼쳐 카드를 골라 주세요."
        : nextSlot ? "다음 카드가 놓일 곳 · "+slotLabel(nextSlot,slot)
        : table.cards.length ? "공개된 카드의 오른쪽 위 아이콘을 누르거나 카드를 더블클릭해 크게 보세요." : "덱에서 첫 카드를 뽑아 보세요.";
  const wideDraw = $("wide-draw");
  wideDraw.hidden = viewer || table.locked || (!online && !$("board").classList.contains("expanded"));
  wideDraw.disabled = $("draw").disabled;
  wideDraw.textContent = online ? "한 장 뽑기" : drawLabel;
  wideDraw.title = drawLabel;
  $("wide-fan").hidden = !online || viewer || table.locked;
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
  if(online) {
    showRoom(room,selectedCard(),busy);
    if(room?.joined)renderRoomChat(room,acceptRoom,chatMemberColor);
    fieldMemos.update();
  }
  renderPreview();
}
async function pick() {
  if (!table) return;
  if (online) {
    const slot = automaticSlot();
    if (slot >= 0) await action("draw-slot",{slot});
    return;
  }
  if (table.holding) { await cancelPick(); return; }
  if (await action("draw")) field.focus({preventScroll:true});
}
async function cancelPick() {
  if (await action("cancel")) notify("손에 든 카드를 덱 위에 돌려놓았어요.");
}
$("draw").onclick = pick;
$("deck").onclick = online ? () => $("wide-fan").click() : pick;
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
  if(room?.me.isReader)void shareHighlight?.(number);
}
$("add-slot").onclick=()=>{
  if(!room?.me.isReader||!table||table.locked||busy)return;
  slotPlacement=slotPlacement?null:{fieldId:table.fieldId,x:.5,y:.5};
  choose(null);
  if(slotPlacement)field.focus({preventScroll:true});
};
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
  if(slotPlacement){
    if(event.target.closest(".piece,.slot-caption,#card-context")){notify("비어 있는 곳을 선택해 주세요.");return;}
    if(!room?.me.isReader||slotPlacement.fieldId!==table.fieldId)return;
    promptSlotName(event.detail===0?{x:slotPlacement.x,y:slotPlacement.y}:normalized(event.clientX,event.clientY));
    return;
  }
  const node = event.target.closest(".piece");
  if (!viewer && ((!online && table.holding) || pendingDraw)) {
    if (queuedPlacement || (busy && !pendingDraw)) return;
    const target = table.id;
    const point = event.detail === 0 ? {x:.5,y:.5} : normalized(event.clientX,event.clientY);
    if (pendingDraw) {
      queuedPlacement = true;
      try { if (!await pendingDraw || table?.id !== target || !table.holding) return; }
      finally { queuedPlacement = false; }
    }
    if (!online && table.holding) await action("place",point);
    return;
  }
  choose(node ? Number(node.dataset.number) : null);
  if (node && ((viewer && !showRoomNotes?.visible()) || event.detail >= 2 || event.target.closest(".card-zoom-hit"))) {
    inspectCard(selectedCard());
  }
});
field.addEventListener("pointermove",event => {
  if (event.pointerType === "touch" || drag) return;
  fieldPointer = {x:event.clientX,y:event.clientY};
  if(slotPlacement)Object.assign(slotPlacement,normalized(event.clientX,event.clientY));
  if (table?.holding || slotPlacement) renderPreview();
});
field.addEventListener("pointerleave",() => {
  fieldPointer = null;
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
  if (chip) choose(Number(chip.dataset.number));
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
    if (online) Object.assign(data, {fieldId:target.fieldId, drawChoice:target.drawChoice, children});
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
    drag.active=true; fieldPointer=null;
    if (drag.deck) { drag.ghost=element("div",undefined,"deck-ghost"); document.body.append(drag.ghost); }
    else { selected=drag.number; render(); drag.node.classList.add("dragging"); }
  }
  event.preventDefault();
  if (drag.deck) {
    const g=geometry(), inside=overField(event.clientX,event.clientY);
    drag.targetPoint = null;
    if (inside) drag.targetPoint = online ? table.slots[automaticSlot()] : normalized(event.clientX,event.clientY,g);
    drag.ghost.hidden = inside;
    if (!inside) { drag.ghost.style.left=event.clientX+"px"; drag.ghost.style.top=event.clientY+"px"; }
    renderPreview(g);
  }
  else {
    const card = selectedCard(), g = geometry();
    markDestination(card,slotAt(card,event.clientX,event.clientY));
    positionNode(drag.node,normalized(event.clientX-drag.offsetX,event.clientY-drag.offsetY,g),g);
  }
},{passive:false});
function cancelDrag() {
  if (!drag) return;
  const item=drag;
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
  if (item.deck && online) { await pick(); return; }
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
  if(slotPlacement && event.target===field){
    const offsets={ArrowLeft:[-.05,0],ArrowRight:[.05,0],ArrowUp:[0,-.05],ArrowDown:[0,.05]};
    const d=offsets[event.key];
    if(d){event.preventDefault();slotPlacement.x=clamp(slotPlacement.x+d[0]);slotPlacement.y=clamp(slotPlacement.y+d[1]);renderPreview();}
    else if(event.key==="Enter"){event.preventDefault();promptSlotName({x:slotPlacement.x,y:slotPlacement.y});}
    return;
  }
  const focusCard = event.target.closest(".piece, .laid-chip");
  const sel = focusCard ? table.cards.find(card => card.number === Number(focusCard.dataset.number)) : selectedCard();
  if ((event.key==="Enter" || event.key===" ") && event.target===field && !online && table.holding) {
    event.preventDefault();
    action("place",{x:.5,y:.5});
    return;
  }
  if (!sel || table.holding) return;
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const offset={ArrowLeft:[-.035,0],ArrowRight:[.035,0],ArrowUp:[0,-.045],ArrowDown:[0,.045]}[event.key];
  if (offset) {
    event.preventDefault();
    selected = sel.number;
    const geo = geometry();
    const x = offset[0] ? geo.xFromLeft(geo.xAt(sel.x) + offset[0] * geo.w) : sel.x;
    action("move", {number:sel.number, x, y:clamp(sel.y + offset[1])});
  }
}
field.addEventListener("keydown",cardKeys);
$("laid-list").addEventListener("keydown",cardKeys);
function toggleField(on) {
  $("board").classList.toggle("expanded",on); document.body.classList.toggle("field-open",on);
  showWideChat(on && online && window.matchMedia("(min-width: 901px)").matches);
  $("expand").setAttribute("aria-label",on?"전체 화면 닫기":"필드 전체 화면");
  $("expand").setAttribute("title",on?"전체 화면 닫기":"필드 전체 화면");
  $("expand").setAttribute("aria-pressed",String(on));
  renderActions();
}
function showWideChat(visible) {
  document.body.classList.toggle("wide-chat-open", visible);
  $("wide-chat").setAttribute("aria-expanded", String(visible));
  $("wide-chat").textContent = visible ? "채팅 접기" : "채팅 펼치기";
}
$("wide-chat").onclick=()=>showWideChat(!document.body.classList.contains("wide-chat-open"));
$("wide-draw").onclick=pick;
if(!online){
  const count=$("count");
  count.className="field-count";
  $("desk-menu").replaceWith(count);
}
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
  if(online && !viewer) {
    import("./guide.js").then(({openTableGuide})=>openTableGuide(room?.me?.isReader?"reader":"guest"))
      .catch(()=>window.open("/RahmTarot/guide.html#"+(room?.me?.isReader?"reader":"guest"),"_blank","noopener"));
    return;
  }
  const list=element("ol");
  const steps=viewer ? ["리더와 게스트가 놓은 카드를 같은 필드에서 함께 봐요.","공개된 카드를 누르면 크게 볼 수 있어요. Esc로 닫으세요."] :
    [online ? "리더와 게스트 모두 덱에서 고를 수 있어요. 한 줄로 펼친 뒷면 중 한 장을 고르거나 뽑기 버튼을 누르면 다음 슬롯에 앞면으로 놓여요." :
      "덱에서 필드로 카드를 끌거나 덱을 누른 뒤 놓을 자리를 누르세요.",
     online ? "메모 목록에서 리더가 작성한 카드별 풀이와 자리 메모를 함께 볼 수 있어요." :
       "‘90° 회전’은 배치만 바꾸고 ‘180° 회전’은 정방향과 역방향 해석을 전환해요.",
     online ? "빈 자리에 놓으면 배정이 바뀌고, 다른 카드가 있는 자리에 놓으면 서로 교환해요. 자리 밖에서는 위치만 바뀌어요." :
       "카드를 끌어 원하는 위치에 놓으세요.",
     "공개된 카드 오른쪽 위의 확대 아이콘을 누르거나 카드를 더블클릭하세요. 키보드에서는 카드에 초점을 두고 Enter를 누르면 돼요.",
     "선택한 카드 한 장은 ‘덱에 넣기’로 돌려보낼 수 있어요.",
     online ? "펼친 덱에서는 좌우 방향키로 고르고 Enter로 뽑으세요. 필드에서 선택한 카드는 방향키로 옮길 수 있어요." :
       "키보드로는 Enter로 중앙에 놓고 방향키로 옮기세요. Esc로 뽑기를 취소할 수 있어요."];
  if (online && room?.me?.isReader) {
    steps.unshift("‘방 관리 → 초대 링크 복사’를 눌러 게스트에게 보내세요. 잠긴 방의 비밀번호는 따로 알려주세요.");
    steps.push("카드 장수에 숫자를 입력하면 해당 장수의 배열이 표시돼요. 전체 스프레드에서는 개인·다인 배열을 모두 볼 수 있어요.");
    steps.push("다인 스프레드를 고르면 참여자 A부터 게스트를 지정할 수 있어요. 자유 자리 추가를 누르고 필드를 클릭하면 다음 카드를 놓을 자리가 생겨요.");
    steps.push("상단에서 현재 질문을 수정할 수 있어요. ‘이번 질문 마치기’를 확인하면 같은 게스트가 다음 질문을 등록할 수 있어요.");
  }
  steps.unshift("카드 필드의 ‘카드 맞춤’을 누르면 놓인 카드를 함께 크게 볼 수 있어요. −와 +로 배율을 바꾸고 빈 곳을 끌어 이동하세요. 배율 숫자를 누르면 100%로 돌아가요.");
  for(const line of steps)list.append(element("li",line));
  modal("테이블 사용 방법",list);
};
$("new").onclick=async()=>{
  const field=table?.fieldId;
  if(notes?.hasPending() && !await notes.flushAll())return notify("저장되지 않은 메모를 확인해 주세요.");
  if(!table || table.locked || table.fieldId!==field)return;
  const {id,fieldId,revision}=table;
  const text=element("p",online
    ?"게스트는 방에 남고 현재 질문과 종합 메모는 유지됩니다. 필드의 카드를 모두 덱에 넣고 78장을 다시 섞습니다. 스프레드, 자유 자리, 다인 참여자 지정, 카드·자리 메모가 초기화됩니다."
    :"필드와 손에 든 카드를 덱에 넣고 78장을 다시 섞습니다.");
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
  if(online)addSaveWarning(room,true,buttons,reset);
  modal("필드를 초기화할까요?",text,buttons);
};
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
  if (online) {
    box.classList.add("with-reading");
    info.append(keywords,navigation);box.append(info);
  }
  function update(current) {
    if (img.getAttribute("src") !== cardArt(current.image)) img.src=cardArt(current.image);
    img.alt=current.name;
    const position=synthesis ? "종합" : online && cardPosition(current);
    const title=position ? position+" · "+current.name : current.name;
    if ($("dialog-title").textContent!==title) $("dialog-title").textContent=title;
    img.classList.toggle("reversed",Boolean(current.reversed));
    caption.textContent=synthesis ? current.formula : current.family+" · "+(current.reversed?"역방향":"정방향");
    if (!online) return;
    if (synthesis) { info.hidden=true; return; }
    keywords.hidden=!current.keywords;
    const keywordText=current.keywords?"키워드 · "+current.keywords:"";
    if(current.drawnBy)caption.textContent+=" · "+current.drawnBy.nickname+" 뽑음";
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
    button.setAttribute("aria-label",target ? label+" · "+cardPosition(target) : label);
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
window.addEventListener("storage",event=>{if(!viewer && event.key===storageKey)refresh();});
if(online){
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
  shareHighlight=setupHighlight({current:()=>room,notify,acceptRoom});
  showRoomNotes=setupRoomPanel({current:()=>room,selectedCard,choose,command:roomCommand,action,modal,notify,geometry,notes,acceptRoom});
}
async function pollUpdates() {
  try {
    if (initialized) await refresh();
  } finally {
    const activeReading = online && !document.hidden && performance.now() < fastSyncUntil;
    const interval = online ? (activeReading ? 300 : 1000) : (viewer ? 1300 : 5000);
    setTimeout(pollUpdates, interval);
  }
}
pollUpdates();
init();
