import { templateOf, customSpec } from "../custom-spreads.js";
import { fieldMargin, validCoordinate } from "../field-space.js";
import { applyAction, newTable, position, tableView, TableError } from "./table.js";
import { tarotKeywords } from "./keywords.js";
import { spreadCatalog, slotLabel, presetForBoard } from "./spreads.js";
import { catalog } from './cards.js';

// All templates remain readable for saved rooms. This is the public selection.
const personalMenu = [
  'one', 'keep-release', 'two-cross', 'timeline', 'relation', 'situation-action-result',
  'four-weeks', 'elements', 'marseille-cross', 'five-flow', 'decision', 'cross', 'horseshoe-five', 'pentagram',
  'then-and-now', 'pyramid', 'horseshoe', 'week', 'magic-seven', 'relationship-pairs', 'moon-phases', 'nine-box',
  'celtic', 'tree', 'relationship-cup', 'twelve-houses', 'four-seasons', 'year',
  'two-side', 'three-advice', 'cross-pair', 'decision-three', 'answer', 'mutual', 'infinity', 'trio', 'priestess', 'door',
  'major-bond', 'major-turn', 'major-circle'
];
const shortcuts = ['five-flow', 'horseshoe', 'timeline', 'decision', 'celtic'];
const aliases = {
  'major-bond':'메이저 전용 메이저 아르카나 연애 인연 사이 두 사람 관계',
  'major-turn':'메이저 전용 메이저 아르카나 진로 이직 변화 선택 전환',
  'major-circle':'메이저 전용 메이저 아르카나 8장의 원 8장 원형 서클 오브 에이트 circle of eight',
  'two-side':'상황과 대응 두 장 나란히', timeline:'세 장 일렬 시간 흐름', 'three-advice':'상황 문제 조언 세 장 일렬',
  decision:'선택지 비교 두 갈래', 'decision-three':'선택지 비교 세 갈래 삼자택일',
  answer:'세 쌍 해법 앤서', mutual:'두 사람 관계 세로 232 조율', 'group-2-mutual':'세로 232 조율',
  infinity:'두 고리 거리 갈등', priestess:'하이 프리스티스 비밀 달', door:'문턱 변화 시작',
  'group-3-chemistry':'세 사람의 관계', trio:'케미 세 명',
  horseshoe: '편자법 말굽 말편자 호스슈 horseshoe 일곱 장 편자', celtic: '켈트 크로스 캘틱 크로스 Celtic cross',
  'horseshoe-five':'편자법 말발굽 말굽 말편자 호스슈 horseshoe',
  tree: 'Tree of Life', year: '1년 신년운세 12개월 월별', 'five-flow': '다섯 장 흐름',
  'two-cross':'상황과 장애 투카드 십자', 'nine-box':'3×3 3x3',
  'relationship-pairs':'릴레이션쉽 관계 비교 relationship', pentagram:'오각별 pentagram',
  'magic-seven':'매직세븐 마법의 일곱 장 magic seven',
  'twelve-houses': '별자리 황도 12궁 horoscope'
};
function menuItem(id) {
  const s = spreadCatalog[id];
  return {
    id, name: s.name, count: s.slots.length, participantCount: s.participantCount || 0,
    quick: shortcuts.indexOf(id) + 1, ...(s.majorOnly ? {majorOnly:true} : {}),
    keywords: [aliases[id], ...s.slots.map(slot => slotLabel(slot.name))].filter(Boolean).join(' '),
    straight: s.slots.length > 1 && !s.participantCount && s.slots.every((slot, i) =>
      slot.y === s.slots[0].y && (!i || slot.x > s.slots[i - 1].x))
  };
}
const groupMenu = Object.keys(spreadCatalog).filter(id => spreadCatalog[id].participantCount)
  .map(menuItem).sort((a, b) => a.participantCount - b.participantCount || a.count - b.count);
const spreadMenu = [...personalMenu.map(menuItem), ...groupMenu];
const offeredSpreads = new Set(spreadMenu.map(s => s.id));

const marseille = 'marseille-cross';
const major = card => card.id < 22;
const majorDeck = board => spreadCatalog[board.spread]?.majorOnly === true;
const majorSlot = (board, index) => majorDeck(board) || (board.spread === marseille && index < 4);

function marseilleNumber(id) {
  if (id === 0) return 22;
  if (id === 8) return 11;
  return id === 11 ? 8 : id;
}

function synthesis(board, assigned) {
  const center = { x: .5, y: .5 };
  const four = board.laid.filter(card => assigned.get(card.number) < 4 && major(card))
    .sort((a, b) => assigned.get(a.number) - assigned.get(b.number));
  if (four.length !== 4) return center;
  const numbers = four.map(card => marseilleNumber(card.id));
  let sum = numbers.reduce((a, b) => a + b, 0);
  const steps = [numbers.join(' + ') + ' = ' + sum];
  while (sum > 22) {
    sum = Math.floor(sum / 10) + sum % 10;
    steps.push(String(sum));
  }
  const id = sum === 22 ? 0 : marseilleNumber(sum);
  return { ...center, name: catalog[id].name, image: catalog[id].image, formula: steps.join(' → ') };
}
function findCard(board, number) {
  const card = board.laid.find(c => c.number === number);
  if (!card) throw new TableError(409, "선택한 카드가 필드에 없어요.");
  return card;
}
function byDraw(board) { return [...board.laid].sort((a,b)=>a.number-b.number); }
// Keep the same normalised placement on every device. Reserve the whole
// preset (including undrawn slots), the synthesis and previously placed cards.
// A single row has a second band dedicated to clarifiers on the field.
const candidates=Array.from({length:25*13},(_,i)=>({x:(i%25)/24,y:Math.floor(i/25)/12}));
function positionClarifier(board, child, parent) {
  const used=new Set(board.laid.filter(c=>!c.parent).map(c=>c.slot));
  const fixed=visibleSlots(board,used).filter((s,i)=>!s.extra || s.custom || s.note || used.has(i));
  if(board.spread===marseille)fixed.push({x:.5,y:.5});
  const line=fixed.length>0 && fixed.every(s=>s.y===.5);
  const occupied=[...fixed,...board.laid.filter(c=>c!==child)];
  const points=line ? [{x:parent.x,y:1},...fixed.map(s=>({x:s.x,y:1})),...candidates]
    : [ {x:parent.x,y:0},{x:parent.x,y:1},...candidates ];
  let best=-Infinity;
  for(const point of points){
    const dx=point.x-parent.x,dy=point.y-parent.y;
    const distance=Math.hypot(dx,dy*.5);
    let clearance=.19;
    for(const other of occupied){
      const space=Math.max(Math.abs(other.x-point.x),Math.abs(other.y-point.y)*(line ? .42 : .3));
      clearance=Math.min(clearance,space);
    }
    if(clearance<.001)continue;
    const score=clearance-distance*.10+(line && point.y===1 ? .055 : 0);
    if(score>best){best=score;child.x=point.x;child.y=point.y}
  }
  child.autoPlaced=true;
}
const readingCapacity = 78;
const slotTemplates = new Map();
function activePreset(board) {
  return board.savedSpread || spreadCatalog[board.spread];
}
function slotTemplate(spreadId, revision, saved) {
  const key = (spreadId || "order") + (revision ? ":2" : ":1");
  if (!saved && slotTemplates.has(key)) return slotTemplates.get(key);
  const preset = saved || presetForBoard(spreadId, revision);
  const slots = preset ? [...preset.slots] : [];
  const grid = Array.from({length:91}, (_,i) => ({
    x: ((i % 13) + .5) / 13, y: (Math.floor(i / 13) + .5) / 7
  }));
  function append(point) {
    const number = slots.length + 1;
    slots.push(preset
      ? {...point, name:"추가 카드 " + (number - preset.slots.length), extra:true}
      : {...point, name:number + "번 자리"});
  }
  // Leave room between the first twelve cards. Later draws fill gaps without moving existing slots.
  if (!preset) {
    for (const row of [0,3,6]) for (const column of [0,4,8,12]) append(grid[row*13+column]);
  }
  // Horizontal clearance matters more on a wide field with portrait cards.
  const separation = (a,b) => Math.max(Math.abs(a.x-b.x), .3*Math.abs(a.y-b.y));
  const reserved = spreadId === marseille ? [...slots, { x: .5, y: .5 }] : slots;
  const space = grid.map(p => Math.min(...reserved.map(s => separation(p,s))));
  while (slots.length < readingCapacity) {
    const i = space.indexOf(Math.max(...space));
    append(grid[i]);
    for (let j=0;j<grid.length;j++) space[j]=Math.min(space[j],separation(grid[j],grid[i]));
  }
  if (!saved) slotTemplates.set(key,slots);
  return slots;
}
function assignedSlots(board) {
  const main = byDraw(board).filter(card => !card.parent);
  const assigned = new Map(), used = new Set(), missing = [];
  for (const card of main) {
    if (Number.isInteger(card.slot) && card.slot >= 0 && card.slot < readingCapacity && !used.has(card.slot)) {
      used.add(card.slot);
      assigned.set(card.number, card.slot);
    } else {
      missing.push(card);
    }
  }
  let index=0;
  for (const card of missing) {
    while (used.has(index)) index++;
    assigned.set(card.number,index);
    used.add(index++);
  }
  return assigned;
}
function nextVacancy(used) {
  let index = 0;
  while (used.has(index)) index++;
  return index;
}
function layoutKey(board) {
  const spread = board.spread || "order";
  return board.participants?.length
    ? spread + ":" + board.participants.map(member => member.id).join(",")
    : spread;
}
// These notes are outside the current layout. Keep them out of readingView
// (even for a public reading). Never transmit deck order or live pick tokens.
function offFieldCards(board) {
  return board.hand ? [...board.deck,board.hand] : board.deck;
}
export function readerMemoState(board) {
  const notes=[], returnedCards=[];
  // A guest can put the card back while the reader is still typing its first note.
  for(const card of offFieldCards(board).filter(c=>c.returnedFrom || c.note).sort((a,b)=>a.id-b.id)){
    const {image,name}=catalog[card.id];
    if(card.returnedFrom) returnedCards.push({image,number:card.returnedFrom,note:card.note || ""});
    if(card.note) notes.push({kind:"card",label:name,note:card.note});
  }
  const layout=layoutKey(board);
  for(const [key,note] of Object.entries(board.slotNotes||{})){
    const cut=key.lastIndexOf("."), group=key.slice(0,cut);
    if(!note||group===layout)continue;
    const id=group.split(":")[0], index=Number(key.slice(cut+1));
    const spread=spreadCatalog[id];
    const slot=board.customSlots?.[group]?.[index]||spread?.slots[index];
    const name=board.noteNames?.[key]||(slot&&slotLabel(slot.name))||"";
    const label=[spread?.name||(id.startsWith("custom-")?board.noteSpreads?.[id]||"내 배열":"자유 배열"),(index+1)+"번 자리",name===(index+1)+"번 자리"?"":name].filter(Boolean).join(" / ");
    notes.push({kind:"slot",label,note});
  }
  return {previousNotes:notes,returnedCards};
}
function customSlots(board) {
  return board.customSlots?.[layoutKey(board)] || {};
}
function fieldSlots(board) {
  const overrides = customSlots(board);
  const slots=slotTemplate(board.spread,board.layoutRevision,board.savedSpread)
    .map((point,index) => overrides[index] || point);
  if (board.freeFrame) {
    const occupied=new Set();
    for (const c of board.laid) if (!c.parent) {
      occupied.add(c.slot);
      if (!overrides[c.slot]) slots[c.slot]={...slots[c.slot],x:c.x,y:c.y};
      if (c.carriedTurn) slots[c.slot]={...slots[c.slot],turn:90};
    }
    // A carried card might cover the next default draw point. Pick a clear
    // vacancy without moving that card, its clarifiers or any named position.
    const next=nextDrawSlot(board,occupied);
    if (slots[next] && !overrides[next]) {
      const reserved=[...board.laid,...Object.values(overrides)];
      const room=p=>Math.min(...reserved.map(q=>Math.max(Math.abs(p.x-q.x),Math.abs(p.y-q.y)*.35)));
      if (room(slots[next])<.16) {
        const grid=slotTemplate(null,2);
        const best=grid.reduce((a,b)=>room(a)>=room(b)?a:b);
        slots[next]={...slots[next],x:best.x,y:best.y};
      }
    }
  }
  return slots;
}
function nextDrawSlot(board, occupied) {
  // New custom slots are filled before resuming the preset's draw order.
  const custom = Object.keys(customSlots(board)).map(Number).find(index => !occupied.has(index));
  return custom ?? nextVacancy(occupied);
}
function addCustomSlot(board, occupied, data) {
  if (data.fieldId !== board.fieldId) throw new TableError(409, "리딩 필드가 바뀌었어요.");
  if (![data.x, data.y].every(validCoordinate) ||
      (data.name != null && (typeof data.name !== "string" || data.name.trim().length > 48))) {
    throw new TableError(400, "필드 안의 위치와 48자 이내의 자리 이름을 입력해 주세요.");
  }
  const key = layoutKey(board);
  const used = new Set(occupied);
  const extras = customSlots(board);
  let index = activePreset(board)?.slots.length || 0;
  while (used.has(index) || extras[index] || board.slotNotes?.[key+"."+index]) index++;
  if (index >= readingCapacity) throw new TableError(409, "추가할 수 있는 자리가 남아 있지 않아요.");
  const fixed = visibleSlots(board, occupied).filter((s, i) => i !== index && (!s.extra || s.custom || s.note || occupied.has(i)));
  const tooNear = point => Math.abs(point.x-data.x) < .035 && Math.abs(point.y-data.y) < .05;
  if (board.spread === marseille && tooNear({x:.5,y:.5})) throw new TableError(409, '가운데는 종합 카드 자리예요.');
  if (fixed.some(tooNear) || board.laid.some(tooNear)) throw new TableError(409, "카드나 자리가 없는 빈 곳을 골라 주세요.");
  board.customSlots ||= {};
  board.customSlots[key] ||= {};
  const name = data.name?.trim() || "자유 자리 "+(Object.keys(extras).length+1);
  board.customSlots[key][index] = { x:data.x, y:data.y, name, custom:true, extra:true };
}
function visibleSlots(board, used) {
  const preset = activePreset(board);
  const prefix = layoutKey(board) + ".";
  let count = Math.max(preset?.slots.length || 0, ...Array.from(used, i => i+1),
    ...Object.keys(customSlots(board)).map(i => Number(i)+1));
  if (board.hand || (majorDeck(board) ? board.deck.some(major) : board.deck.length)) count = Math.max(count,nextVacancy(used)+1);
  for (const key of Object.keys(board.slotNotes || {})) {
    if (!key.startsWith(prefix)) continue;
    const i=Number(key.slice(prefix.length));
    if (Number.isInteger(i) && i >= 0 && i < readingCapacity) count=Math.max(count,i+1);
  }
  return fieldSlots(board).slice(0,count).map((s,i) => ({
    ...s, name:!s.custom && preset?.participantCount ? slotLabel(s.name, board.participants) : s.name,
    note:board.slotNotes?.[prefix+i] || ""
  }));
}
function memberSnapshot(member) {
  return { id:member.id, nickname:member.nickname, colorIndex:member.colorIndex ?? null };
}
function followParents(board, parents) {
  const children = byDraw(board).filter(card => card.parent);
  for (const parent of parents) {
    if (!parent || parent.parent) continue;
    children.filter(child => child.parent === parent.number)
      .forEach(child => positionClarifier(board,child,parent));
  }
}

// Ordinary changes keep slot identity, including unfilled gaps and custom slots.
// Marseille temporarily reserves its first four slots for major arcana.
function placeMainCards(board, previous, reorder) {
  const main = byDraw(board).filter(c=>!c.parent);
  if (reorder) {
    delete board.beforeMarseille;
    main.forEach((c,i)=>{ c.slot=i; });
  } else {
    main.sort((a,b)=>a.slot-b.slot);
  }
  if (board.spread === marseille && (previous !== marseille || reorder)) {
    if (!reorder) board.beforeMarseille = Object.fromEntries(main.map(c=>[c.number,c.slot]));
    let nextMajor=0, nextExtra=4;
    for (const c of main) c.slot = major(c) && nextMajor < 4 ? nextMajor++ : nextExtra++;
  } else if (board.spread !== marseille && board.beforeMarseille) {
    const used = new Set();
    for (const c of main) {
      const slot=board.beforeMarseille[c.number];
      if (slot !== undefined) { c.slot=slot; used.add(slot); }
    }
    for (const c of main) {
      if (board.beforeMarseille[c.number] !== undefined) continue;
      if (used.has(c.slot)) c.slot=nextVacancy(used);
      used.add(c.slot);
    }
    delete board.beforeMarseille;
  }
  const slots=fieldSlots(board);
  for (const c of main) {
    const point=slots[c.slot];
    c.x=point.x; c.y=point.y;
  }
  followParents(board,main);
}

// The visible fan is a subset of the original deck. Keep all 78 identities in the
// board so returning to an ordinary spread preserves card notes and orientations.
function prepareMajorDeck(board, data) {
  if (board.hand) throw new TableError(409,"손에 든 카드를 먼저 놓아 주세요.");
  const minors=board.laid.filter(c=>!major(c));
  if (!minors.length && !data.returnMinors) return;
  const accepted=data.returnMinors;
  if (data.fieldId!==board.fieldId || !Array.isArray(accepted) ||
      accepted.length!==minors.length || minors.some((c,i)=>accepted[i]!==c.number)) {
    throw new TableError(409,"필드의 마이너 카드를 확인하고 다시 선택해 주세요.");
  }
  const removed=new Set(accepted);
  for (const card of minors) {
    applyAction(board,{type:"return-card",number:card.number,fieldId:board.fieldId,drawChoice:card.choice});
  }
  // A major clarifier whose parent left the field becomes a normal card.
  for (const c of board.laid) if(removed.has(c.parent)) {
    delete c.parent;delete c.autoPlaced;delete c.slot;
  }
  const assignment=assignedSlots(board);
  for (const c of board.laid) if(!c.parent)c.slot=assignment.get(c.number);
}
// Keep just the geometry needed to reproduce the existing scale on every
// screen, even after a reconnect. No names, notes, artwork or card identities.
function freeFrame(board) {
  const slots=visibleSlots(board,new Set(assignedSlots(board).values())).map(s=>({
    x:s.x,y:s.y,turn:s.turn,custom:s.custom,extra:s.extra
  }));
  const cards=board.laid.map(c=>({x:c.x,y:c.y,turn:c.turn,slot:c.slot,parent:!!c.parent,autoPlaced:c.autoPlaced}));
  const {count,straight,participantCount}=board.savedSpread?customSpec(board.savedSpread):menuItem(board.spread);
  return {spread:board.spread,slots,cards,count,straight,participantCount,
    ...(board.spread===marseille?{synthesis:{x:.5,y:.5}}:{})};
}
function clearFrame(board) {
  if (!board.freeFrame) return;
  delete board.freeFrame;
  for (const card of board.laid) delete card.carriedTurn;
}
function alignReading(board, data, context) {
  const id = data.spread;
  const saved=data.reposition===true ? board.savedSpread : templateOf(data.template);
  if (typeof id!=="string" || (data.template!=null && !saved) || (saved && saved.id!==id))
    throw new TableError(400,"저장한 배열을 확인해 주세요.");
  const spread = saved || (Object.hasOwn(spreadCatalog,id) ? spreadCatalog[id] : null);
  if (!spread && id !== "order") throw new TableError(400,"배열을 선택해 주세요.");
  const previous=board.spread;
  const previousGroup = board.participants?.length ? layoutKey(board) : null;
  if (data.reposition === true) {
    // A departed guest's original seat is historical. Sorting doesn't re-enroll them.
    if (id !== (previous || "order") || (board.participants||[]).some((m,i)=>m.id!==data.memberIds?.[i])) {
      throw new TableError(409,"참여자나 배열이 바뀌었어요. 현재 필드를 확인해 주세요.");
    }
    clearFrame(board);
    placeMainCards(board, previous, true);
    return;
  }
  if (id==="order" && !previous) { board.spread=null; return; }
  const frame=id==="order" && board.laid.length ? freeFrame(board) : null;
  const changeDeck=majorDeck(board)!==(spread?.majorOnly===true);
  if (spread?.majorOnly) prepareMajorDeck(board,data);
  if (spread?.participantCount) {
    const ids = data.memberIds;
    if (!Array.isArray(ids) || ids.length !== spread.participantCount || new Set(ids).size !== ids.length) {
      throw new TableError(400, "배열의 인원에 맞춰 서로 다른 게스트를 선택해 주세요.");
    }
    board.participants = ids.map(memberId => {
      const member = context.guests.find(guest => guest.id === memberId);
      if (!member) throw new TableError(409, "선택한 게스트가 방에 없어요.");
      return memberSnapshot(member);
    });
  } else {
    delete board.participants;
  }
  if (frame) {
    board.freeFrame=frame;
    for (const card of board.laid)
      if (!card.parent && frame.slots[card.slot]?.turn===90) card.carriedTurn=true;
  } else clearFrame(board);
  if (saved) board.savedSpread=saved;
  else delete board.savedSpread;
  board.spread = spread ? id : null;
  board.layoutRevision = 2;
  const nextGroup = board.participants?.length ? layoutKey(board) : null;
  if (previousGroup !== nextGroup) {
    // A slot number may now describe a different person. Retire pending edits and fan picks for the old lineup.
    board.fieldId = crypto.randomUUID();
  }
  if (previousGroup !== nextGroup || changeDeck) {
    // A pick issued for a different set of cards must not survive the switch.
    for (const card of board.deck) card.choice = crypto.randomUUID();
  }
  if (previous === "two-side" && id === "three-advice" && board.slotNotes) {
    for (const i of [0,1]) {
      const note=board.slotNotes[previous+"."+i];
      if (note) board.slotNotes[id+"."+i] ??= note;
    }
  }
  if (spread) placeMainCards(board, previous, false);
}
function drawReadingCard(board, index, majorsOnly = false) {
  if (majorsOnly) {
    if (index === undefined) index = board.deck.findLastIndex(major);
    if (index===-1) throw new TableError(409,"덱에 메이저 카드가 남아 있지 않아요.");
    if (!board.deck[index] || !major(board.deck[index])) throw new TableError(409,"메이저 카드만 뽑을 수 있어요.");
  }
  if (index === undefined) return applyAction(board, {type:"draw"});
  if (board.hand || !Number.isInteger(index) || index < 0 || index >= board.deck.length) {
    throw new TableError(409,"그 카드를 선택할 수 없어요. 남은 덱을 확인해 주세요.");
  }
  board.hand = board.deck.splice(index, 1)[0];
  return board;
}
export function ensureReadingIds(board) {
  let changed = false;
  if (!board.fieldId) {
    board.fieldId = crypto.randomUUID();
    changed = true;
  }
  for (const card of board.deck) {
    if (!card.choice) {
      card.choice = crypto.randomUUID();
      changed = true;
    }
  }
  return changed;
}
export function newReadingBoard(allowReversed = true) {
  const board = newTable(allowReversed);
  ensureReadingIds(board);
  return board;
}
export const arrangeDenied = "스프레드는 리더만 변경할 수 있습니다.";
export function applyReading(board, data, staleRevision = false, context = null) {
  if (data.type === "arrange" && !context?.isReader) throw new TableError(403, arrangeDenied);
  if (data.type === "position-numbers") {
    if (!context?.isReader) throw new TableError(403,"자리 표시 방식은 리더만 바꿀 수 있어요.");
    if (typeof data.enabled !== "boolean" || !board.spread || data.fieldId !== board.fieldId || data.spread !== board.spread)
      throw new TableError(409,"현재 배열과 자리 표시 설정을 확인해 주세요.");
    board.positionNumbers=data.enabled;
    return board;
  }
  const assigned = assignedSlots(board);
  for (const card of board.laid) if (!card.parent) card.slot = assigned.get(card.number);
  const occupied = new Set(assigned.values());
  const drawer = context?.actor && memberSnapshot(context.actor);
  if (data.type === "add-slot") {
    if (!context?.isReader) throw new TableError(403, "리더가 자유 자리를 추가할 수 있어요.");
    addCustomSlot(board, occupied, data);
    return board;
  }
  if (data.type === "draw") {
    drawReadingCard(board, data.index, majorSlot(board, nextDrawSlot(board, occupied)));
    if (drawer) board.hand.drawnBy = drawer;
    return board;
  }
  if (data.type === "draw-slot") {
    const slots = fieldSlots(board);
    const next = nextDrawSlot(board, occupied);
    const exact = Object.hasOwn(data, "choice");
    const presetSize = activePreset(board)?.slots.length || 0;
    const validSlot = exact
      ? data.spread === (board.spread || null) && Number.isInteger(data.slot) &&
        data.slot >= 0 && data.slot < slots.length && (data.slot === next ||
          (staleRevision && !slots[data.slot].custom && !slots[next]?.custom &&
           (data.slot < presetSize) === (next < presetSize)))
      : data.slot === next;
    if (next >= slots.length || !validSlot) {
      throw new TableError(409,"빈자리가 바뀌었어요. 필드를 확인하고 다시 골라주세요.");
    }
    let index = data.index;
    if (exact) {
      index = typeof data.choice === "string" ? board.deck.findIndex(card => card.choice === data.choice) : -1;
      if (index < 0) throw new TableError(409, "고른 카드가 덱에 없어요. 현재 덱에서 다시 골라 주세요.");
    }
    if (!board.hand || index !== undefined) drawReadingCard(board, index, majorSlot(board, next));
    if (majorSlot(board, next) && !major(board.hand)) throw new TableError(409, '손에 든 카드를 돌려놓고 메이저 카드를 골라 주세요.');
    if (drawer) board.hand.drawnBy ||= drawer;
    applyAction(board, {type:"place", x:slots[next].x, y:slots[next].y});
    board.laid.at(-1).slot = next;
    // An overflow slot was not reserved when the clarifier was drawn.
    // Keep manual placements and move only the automatically attached cards.
    if(next>=presetSize){
      for(const child of byDraw(board))if(child.parent && child.autoPlaced){
        positionClarifier(board,child,findCard(board,child.parent));
      }
    }
    return board;
  }
  if (data.type === "arrange") { alignReading(board,data,context); return board; }
  if (data.type === "move" && Object.hasOwn(data, "slot")) {
    const card = findCard(board, data.number);
    const slots = visibleSlots(board, occupied);
    const destination = Number.isInteger(data.slot) && slots[data.slot];
    if ((!board.spread && !destination?.custom && !slots[card.slot]?.custom) || card.parent || !destination ||
        (destination.extra && !destination.custom && !occupied.has(data.slot) && !destination.note)) {
      throw new TableError(400, "카드를 놓을 배열 자리를 선택해 주세요.");
    }
    const other = board.laid.find(candidate => candidate !== card && !candidate.parent && candidate.slot === data.slot);
    if ((majorSlot(board, data.slot) && !major(card)) || (other && majorSlot(board, card.slot) && !major(other))) {
      throw new TableError(409, '마르세유 십자의 네 자리에는 메이저 카드만 놓을 수 있어요.');
    }
    if (data.fieldId !== board.fieldId || data.spread !== board.spread || data.fromSlot !== card.slot ||
        data.occupant !== (other?.number ?? null)) {
      throw new TableError(409, "자리의 카드가 바뀌었어요. 현재 배열을 확인해 주세요.");
    }
    if (other) {
      const origin = slots[card.slot];
      Object.assign(other, {slot:card.slot, x:origin.x, y:origin.y});
    }
    applyAction(board, {type:"move", number:card.number, x:destination.x, y:destination.y});
    card.slot = data.slot;
    followParents(board,[card,other]);
    return board;
  }
  if (data.type === "return-card") {
    const children = byDraw(board).filter(card => card.parent === data.number);
    if (Object.hasOwn(data, "children") && (!Array.isArray(data.children) ||
        data.children.length !== children.length || children.some((child, i) => child.number !== data.children[i]))) {
      throw new TableError(409, "연결된 보조 카드가 바뀌었어요. 필드를 확인한 뒤 다시 시도해 주세요.");
    }
    applyAction(board, data);
    if (!board.laid.length) delete board.freeFrame;
    let parentSlot = assigned.get(data.number);
    occupied.delete(parentSlot);
    for (const child of children) {
      delete child.parent;
      delete child.autoPlaced;
      child.slot = parentSlot ?? nextVacancy(occupied);
      if (majorSlot(board, child.slot) && !major(child)) {
        child.slot = 4;
        while (occupied.has(child.slot)) child.slot++;
        const point = fieldSlots(board)[child.slot];
        child.x = point.x; child.y = point.y;
      }
      occupied.add(child.slot);
      parentSlot = undefined;
    }
    return board;
  }
  if (data.type === "clarifier") {
    const parent=findCard(board,data.number);
    if (parent.parent) throw new TableError(400,"보조 카드를 붙일 원래 카드를 선택해 주세요.");
    if(majorDeck(board)) drawReadingCard(board,undefined,true);
    applyAction(board,{type:majorDeck(board)?"place":"draw-place",x:parent.x,y:parent.y});
    const child = board.laid.at(-1);
    if (drawer) child.drawnBy = drawer;
    child.parent = parent.number;
    positionClarifier(board, child, parent);
    return board;
  }
  if (data.type === "note") {
    if (typeof data.text !== "string" || data.text.length>1800) throw new TableError(400,"메모는 1,800자까지 입력할 수 있습니다.");
    if ((Object.hasOwn(data, "fieldId") && data.fieldId !== board.fieldId) ||
        (data.target === "slot" && Object.hasOwn(data, "spread") && data.spread !== (board.spread || null))) {
      throw new TableError(409,"메모를 쓰던 필드나 배열이 바뀌었어요. 현재 자리를 확인해 주세요.");
    }
    // Only a guarded reader write may follow the original draw into the deck.
    // Slot numbers and new draw IDs must never redirect a delayed save.
    let card=null;
    if(data.target==="card"){
      card=board.laid.find(c=>c.number===data.number);
      if(!card && context?.isReader && data.fieldId===board.fieldId &&
         Number.isSafeInteger(data.number) && typeof data.baseText==="string"){
        card=offFieldCards(board).find(c=>c.returnedFrom===data.number);
      }
      if(!card)throw new TableError(409,"선택한 카드가 필드에 없어요.");
    }
    if (!card && (data.target !== "slot" || !Number.isInteger(data.slot) || !visibleSlots(board,occupied)[data.slot])) {
      throw new TableError(400,"메모를 남길 자리를 선택해 주세요.");
    }
    const slotKey = layoutKey(board) + "." + data.slot;
    const saved = (card ? card.note : board.slotNotes?.[slotKey]) || "";
    if (Object.hasOwn(data, "baseText") && saved !== data.baseText) {
      throw new TableError(409,"이 메모가 다른 창에서 수정됐어요. 저장된 내용을 확인해 주세요.");
    }
    if (card) card.note = data.text.trim();
    else {
      board.slotNotes ||= {};
      board.slotNotes[slotKey] = data.text.trim();
      // A later lineup can reuse the same positions with different names.
      if ((board.participants?.length || board.savedSpread) && board.slotNotes[slotKey]) {
        if (board.savedSpread) {
          board.noteSpreads ||= {};
          board.noteSpreads[board.spread]=board.savedSpread.name;
        }
        board.noteNames ||= {};
        const place=visibleSlots(board,occupied)[data.slot].name;
        board.noteNames[slotKey]=board.savedSpread ? place : place+" ("+board.participants.map(p=>p.nickname).join(", ")+")";
      } else if(board.noteNames)delete board.noteNames[slotKey];
    }
    return board;
  }
  if (majorDeck(board) && data.type==="shuffle" && board.deck.filter(major).length<2)
    throw new TableError(409,"섞으려면 메이저 카드가 두 장 이상 남아 있어야 해요.");
  let target = nextDrawSlot(board, occupied);
  if (data.type === 'draw-place' && majorSlot(board, target)) {
    position(data);
    drawReadingCard(board, undefined, true);
    data = { ...data, type: 'place' };
  }
  if (data.type === 'place' && board.hand && !major(board.hand) && majorSlot(board, target)) {
    if (majorDeck(board)) throw new TableError(409,"메이저 카드만 놓을 수 있어요.");
    target = 4;
    while (occupied.has(target)) target++;
  }
  const out=applyAction(board,data);
  if (data.type==="move") {
    const moved=findCard(out,data.number);
    delete moved.autoPlaced;
    followParents(out,[moved]);
  }
  if (data.type==="shuffle") out.deck.forEach(card=>{ card.choice=crypto.randomUUID(); });
  if (data.type==="reset") ensureReadingIds(out);
  if (data.type==="cancel") {
    out.deck.at(-1).choice=crypto.randomUUID();
    delete out.deck.at(-1).drawnBy;
  }
  if (data.type==="place" || data.type==="draw-place") {
    const card = out.laid.at(-1);
    card.slot=target;
    if (drawer) card.drawnBy ||= drawer;
  }
  return out;
}
export function readingView(id, revision, board, canEdit = true, includeNotes = true, includeCustomNames = includeNotes) {
  const assigned=assignedSlots(board);
  const view=tableView(id,revision,board);
  view.fieldId=board.fieldId;
  view.fieldMargin=fieldMargin;
  view.spreads = board.spread && Object.hasOwn(spreadCatalog, board.spread) && !offeredSpreads.has(board.spread)
    ? [...spreadMenu, { ...menuItem(board.spread), archived: true }] : spreadMenu;
  if (board.savedSpread) {
    const {id,count,straight,name}=customSpec(board.savedSpread);
    view.spreads=[...spreadMenu,{id,count,straight,name:includeCustomNames?name:"사용자 지정"}];
  }
  if (board.freeFrame) view.freeFrame=board.freeFrame;
  view.spread=board.spread || null;
  view.positionNumbers=!!board.spread && board.positionNumbers===true;
  const used=new Set(assigned.values());
  view.participants=board.participants || [];
  view.nextSlot=nextDrawSlot(board,used);
  const choices = majorSlot(board, view.nextSlot) ? board.deck.filter(major) : board.deck;
  if(majorDeck(board)) view.remaining=choices.length;
  if (canEdit && board.deck.every(card => card.choice)) {
    view.deckChoices = choices.map(card => card.choice);
  }
  if (board.spread === marseille) view.synthesis = synthesis(board, assigned);
  view.slots=visibleSlots(board,used);
  if (board.spread==="priestess") {
    const last=board.laid.find(c=>assigned.get(c.number)===8);
    if(last) view.slots[8].name=major(last)?"비밀 해석":"마이너(해석 생략)";
  }
  if (!includeNotes || !includeCustomNames) view.slots = view.slots.map(slot => ({...slot,
    ...(!includeNotes ? {note:""} : {}),
    ...(!includeCustomNames && (slot.custom || (board.savedSpread && !slot.extra)) ? {name:"자유 자리",label:"자유 자리"} : {})
  }));
  if (view.positionNumbers) {
    const size=activePreset(board)?.slots.length || 0;
    view.slots=view.slots.map((s,i)=>i<size && !s.custom ? {...s,exportName:s.name,name:(i+1)+"번 자리"} : s);
  }
  // A draw ID must remain unique for edits, highlights and stale requests, even when a slot is reused.
  const displayed=new Map(), childCount=new Map();
  for(const c of byDraw(board)){
    const index=assigned.get(c.parent || c.number);
    if(index==null)continue;
    if(!c.parent) displayed.set(c.number,index+1);
    else {
      const rank=(childCount.get(c.parent)||0)+1;
      childCount.set(c.parent,rank);
      displayed.set(c.number,(index+1)+"-"+rank);
    }
  }
  view.cards.forEach((card,i)=>{
    const internal=board.laid[i];
    card.displayNumber=displayed.get(card.number) ?? card.number;
    if (internal.parent && internal.autoPlaced)card.autoPlaced=true;
    if (canEdit && internal.choice) card.drawChoice=internal.choice;
    Object.assign(card,{parent:internal.parent || null,slot:assigned.get(card.number) ?? null,note:includeNotes ? internal.note || "" : "",drawnBy:internal.drawnBy || null});
    const key=card.image.split("/").pop().split(".")[0];
    card.keywords=tarotKeywords[key]?.[Number(card.reversed)] || "";
  });
  return view;
}
