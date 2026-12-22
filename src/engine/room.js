import {removeGuestDenied,roomFull} from "../admission-text.js";
import { downloadContent } from "../download-content.js";
import { TableError, setReversals } from "./table.js";
import { applyReading, arrangeDenied, newReadingBoard, readingView, readerMemoState } from "./reading.js";
import { appendRoomMessage, appendPresence, appendBoundary, chatPage, visibleMessage, readingChat, readingMembers, typingMembers, channel } from "./chat.js";
const guestCapacity = 8;
function maxGuests(room){return room.capacity??guestCapacity;}
function chosenCapacity(value=guestCapacity){
  if(!Number.isInteger(value)||value<1||value>guestCapacity)fail(400,"게스트 정원은 1~8명 중에서 골라 주세요.");
  return value;
}
export const actionBodyMaxBytes = 24 * 1024;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const fail = (status, message) => { throw new TableError(status, message); };

function cleanText(value, max, label, optional = false) {
  if (typeof value !== "string") fail(400, label + "을 확인해 주세요.");
  const text = value.trim();
  if (!optional && !text) fail(400, label + "을 입력해 주세요.");
  if (text.length > max) fail(400, label + "은 " + max + "자까지 입력할 수 있습니다.");
  return text;
}
function memberRecord(key, nickname) { return { id: crypto.randomUUID(), key, nickname, admittedAt:Date.now() }; }
function memberWithKey(room, key) { return room.members.find(member => member.key === key); }

function guestColors(room) {
  const assigned = new Set();
  for (const member of room.members.slice(1)) {
    if (Number.isInteger(member.colorIndex) && !assigned.has(member.colorIndex)) {
      assigned.add(member.colorIndex);
      continue;
    }
    let color = 0;
    while (assigned.has(color)) color++;
    member.colorIndex = color;
    assigned.add(color);
  }
  // Preserve colors for messages created before the sender snapshot was added.
  for (const message of room.messages || []) {
    if (!message.system && !message.isReader && message.colorIndex == null) {
      const sender = room.members.find(m => m.id === message.senderId);
      if (sender) message.colorIndex = sender.colorIndex;
    }
  }
}
function publicMember(member, isReader) {
  return { id: member.id, nickname: member.nickname, isReader, colorIndex: isReader ? null : member.colorIndex };
}
function canUseBoard(active, member, isReader) {
  if (!active) return false;
  if (isReader) return true;
  return active.board.spread?.startsWith("group-")
    ? active.board.participants?.some(p => p.id === member.id) === true
    : active.memberId === member.id;
}
function isRoomPin(value) {
  return typeof value === "string" && value.length === 4 && /^[0-9]{4}$/.test(value);
}
async function passwordDigest(password, salt) {
  const encode = text => new TextEncoder().encode(text);
  const key = await crypto.subtle.importKey("raw", encode(password), "PBKDF2", false, ["deriveBits"]);
  const derived = await crypto.subtle.deriveBits({name:"PBKDF2", salt:encode(salt), iterations:100000, hash:"SHA-256"}, key, 256);
  return Array.from(new Uint8Array(derived), n => n.toString(16).padStart(2, "0")).join("");
}
async function newLock(password) {
  if (password === undefined || password === "") return null;
  if (!isRoomPin(password)) fail(400, "방 비밀번호는 숫자 4자리로 입력해 주세요.");
  const salt = crypto.randomUUID();
  return { format: "pin4", salt, hash: await passwordDigest(password, salt) };
}
async function verifyLock(lock, password) {
  if (!lock) return;
  if (lock.format === "pin4" && !isRoomPin(password)) fail(403, "방 비밀번호는 숫자 4자리로 입력해 주세요.");
  if (typeof password !== "string" || !password || password.length > 128) fail(403, "비밀번호를 확인해 주세요.");
  const hash = await passwordDigest(password, lock.salt);
  let difference = 0;
  for (let i=0;i<hash.length;i++) difference |= hash.charCodeAt(i) ^ lock.hash.charCodeAt(i);
  if (difference) fail(403, "비밀번호가 일치하지 않아요.");
}

function projectLobby(id, revision, room, key, occupancy) {
  const member = memberWithKey(room, key);
  if (!member) return { id, name: room.name, joined: false, locked: Boolean(room.lock),
    ...(room.lock ? { passwordFormat: room.lock.format === "pin4" ? "pin4" : "text" } : {}), guestCount: room.members.length-1,
    capacity: maxGuests(room), canJoin:room.members.length <= maxGuests(room) || Boolean(occupancy?.reclaimableId) };
  const reader = room.members[0];
  const chat = readingChat(room, member.id);
  const observer = member.id !== reader.id && !chat;
  const isReader = member.id === reader.id;
  // A result awaiting export belongs only to the reader. Guests are already
  // back in the waiting room, including guests joining after the departure.
  const pendingSave = room.active?.pendingSave === true;
  const privateReading = Boolean(!pendingSave && room.active?.privateField && observer);
  const active = privateReading || (pendingSave && !isReader) ? null : room.active;
  const memosPublic = Boolean(active && !active.privateField && active.shareMemos === true);
  const canSeeNotes = !observer || memosPublic;
  const canEdit = canUseBoard(active, member, isReader);
  const highlight = active?.highlight;
  const nick = memberId => room.members.find(item => item.id === memberId)?.nickname;
  const guest = isReader && (room.members.find(m => m.id === active?.memberId) ||
    room.members.find(m => m.id === room.queue[0]?.memberId) || room.members[1]);
  return {
    id, name: room.name, revision, joined: true, capacity:maxGuests(room),
    me: { ...publicMember(member, isReader), canEdit },
    members: room.members.map((m,i) => publicMember(m,i === 0)), ...chatPage(room,member.id), chatVersion:2,
    ...(chat ? { readingChat: chat } : {}),
    ...(isReader && active?.downloads ? {downloads:{...active.downloads}} : {}),
    ...(privateReading ? { privateReading:true } : {}),
    ...(isReader && !active ? {nextPrivateField:room.nextPrivateField === true} : {}),
    reader: { id: reader.id, nickname: reader.nickname },
    nextQuestion: Boolean((isReader ? guest : member)?.hasFinishedReading),
    ...(isReader ? { guest: guest ? {id:guest.id, nickname:guest.nickname} : null } : {}),
    queue: room.queue.map(entry => ({ memberId: entry.memberId, nickname: nick(entry.memberId),
      ...(isReader || entry.memberId === member.id ? { question: entry.question } : {}) })),
    active: active ? {
      ...(pendingSave ? {pendingSave:true} : {}),
      ...(!observer && active.questionRevision ? {questionRevision:active.questionRevision} : {}),
      roundId: active.roundId, memberId: active.memberId, nickname: nick(active.memberId) ?? active.departedNickname ?? null,
      question: observer ? "" : active.question, readerOnly: Boolean(active.readerOnly), privateField:Boolean(active.privateField), memosPublic
    } : null,
    ...(isReader || active ? {allowReversed:room.allowReversed !== false} : {}),
    ...(highlight != null && active.board.laid.some(c=>c.number===highlight) ? {highlight} : {}),
    table: active ? {
      ...readingView(active.roundId,active.boardRevision,active.board,canEdit && !active.locked,canSeeNotes,!observer),
      ...(isReader ? readerMemoState(active.board) : {}),
      locked:!!active.locked, summary:canSeeNotes ? active.summary||"" : ""
    } : null
  };
}
function newReading(room) {
  return { roundId: crypto.randomUUID(), boardRevision: 0, board: newReadingBoard(room.allowReversed !== false) };
}
const sharedActions = new Set(["draw","draw-slot","place","draw-place","cancel","shuffle","move","rotate","rotate-90","return-card","clarifier"]);
const readerActions = new Set(["arrange","note","reset","add-slot","position-numbers"]);
function newReadingPrivacy(room,data) {
  if (data.privateField !== undefined && typeof data.privateField !== "boolean")
    fail(400, "공개 범위를 확인해 주세요.");
  // Only the new two-scope UI opts in to sharing notes. Older rooms stay card-only.
  const privateField = room.nextPrivateField === true || data.privateField === true;
  delete room.nextPrivateField;
  return {privateField, shareMemos:!privateField && data.shareMemos === true};
}
function changeLobby(room, key, op, data, reclaimableId) {
  const member = memberWithKey(room, key);
  if (op === "join") {
    if (member) return false;
    const preferred = cleanText(data.nickname, 22, "닉네임");
    if (room.members.length > maxGuests(room)) {
      if (!reclaimableId) fail(409, roomFull(maxGuests(room)));
      room.members = room.members.filter(m => m.id !== reclaimableId);
    }
    let nickname = preferred;
    for (let suffix = 2; room.members.some(m => m.nickname === nickname); suffix++) nickname = preferred + " #" + suffix;
    const joining = memberRecord(key,nickname);
    room.members.push(joining);
    room.lastAdmissionAt = joining.admittedAt;
    guestColors(room);
    appendPresence(room,joining,"입장");
    return true;
  }
  if (!member) {
    if (op === "leave") return false;
    fail(403, "로비에 먼저 입장해 주세요.");
  }
  const isReader = member.id === room.members[0].id;
  const active = room.active;
  // Keep the same field identity so an in-flight memo can still be flushed.
  // Never reopen, republish or repurpose a completed reading.
  if (active?.pendingSave && (["visibility","lock","edit-question","reversals","highlight"].includes(op)
      || (op==="board" && data.type!=="note"))) fail(409,"종료된 리딩입니다.");
  switch (op) {
    case "capacity": {
      if (!isReader) fail(403,"리더만 정원을 변경할 수 있습니다.");
      if (!Number.isInteger(data.capacity)) fail(400,"정원을 확인해 주세요.");
      const capacity=chosenCapacity(data.capacity);
      if (capacity < room.members.length-1) fail(409,"재접속 대기 인원을 포함해 현재 인원보다 적게 설정할 수 없습니다.");
      if (capacity === maxGuests(room)) return false;
      room.capacity=capacity;
      break;
    }
    case "download": {
      if(!active || !readingMembers(room).includes(member.id))fail(403,"현재 리딩 참여자만 저장 상태를 공유할 수 있어요.");
      if(data.kind!=="txt" && data.kind!=="png")fail(400,"파일 종류를 확인해 주세요.");
      if(active.roundId!==data.roundId || active.board.fieldId!==data.fieldId ||
        active.boardRevision!==data.revision || (data.kind==="txt" && (active.question||"")!==data.question))
        fail(409,"리딩이 바뀌었어요. 최신 파일을 다시 저장해 주세요.");
      if(data.kind==="png" && !active.board.laid.length)fail(400,"저장할 카드가 없어요.");
      const saved=active.downloads??={};
      if(saved[data.kind])return false;
      saved[data.kind]=true;
      if(data.kind==="txt")saved.field=true;
      break;
    }
    case "leave":
    case "remove-guest": {
      const self = op === "leave";
      if (self && isReader) fail(403, "게스트만 직접 퇴장할 수 있습니다.");
      if (!self && !isReader) fail(403, removeGuestDenied);
      const target = self ? member : room.members.find(m => m.id === data.memberId);
      if (!target || target.id !== data.memberId || target.id === room.members[0].id)
        fail(409, "게스트가 변경되었습니다. 현재 자리를 확인해 주세요.");
      const activeGuest = active?.memberId === target.id;
      // An in-flight save may have advanced the board since the guest confirmed.
      // Voluntary departure keeps the latest result, but a reader-initiated
      // removal discards it and must still confirm the exact board revision.
      if (data.roundId !== (activeGuest ? active.roundId : null) || (activeGuest && !self && data.revision !== active.boardRevision))
        fail(409, "리딩이 바뀌었어요. 현재 필드를 확인한 뒤 다시 시도해 주세요.");
      if (activeGuest && active.board.spread?.startsWith("group-")) {
        active.departedNickname = target.nickname;
      } else if (activeGuest && self) {
        Object.assign(active, {pendingSave:true, departedNickname:target.nickname,
          privateField:true, shareMemos:false, locked:true});
      } else if (activeGuest) room.active = null;
      room.queue = room.queue.filter(entry => entry.memberId !== target.id);
      room.members = room.members.filter(m => m.id !== target.id);
      appendPresence(room,target,"퇴장");
      break;
    }
    case "queue": {
      if (isReader || active?.memberId === member.id) fail(403, "대기 중인 참가자가 질문을 등록할 수 있어요.");
      const question = cleanText(data.question, 400, "질문");
      const entry = room.queue.find(item => item.memberId === member.id);
      if (entry) entry.question = question;
      else room.queue.push({ memberId: member.id, question });
      break;
    }
    case "withdraw":
      room.queue = room.queue.filter(item => item.memberId !== member.id);
      break;
    case "start-reader":
      if (!isReader) fail(403, "리더가 먼저 필드를 펼칠 수 있어요.");
      if (active?.readerOnly) return false;
      if (active) fail(409, "이미 질문자와 리딩 중이에요.");
      room.active = { ...newReading(room), readerOnly: true, memberId: null, question: "", ...newReadingPrivacy(room,data) };
      break;
    case "next":
      if (!isReader) fail(403, "리더가 다음 질문자를 부를 수 있어요.");
      if (active && !active.readerOnly) fail(409, "진행 중인 리딩을 먼저 마쳐주세요.");
      const selected = room.queue.findIndex(entry => entry.memberId === data.memberId);
      if (selected < 0) fail(409, "선택한 게스트의 질문이 없어요.");
      room.active = active || { ...newReading(room), ...newReadingPrivacy(room,data) };
      if (active) room.active.boardRevision++;
      Object.assign(room.active, room.queue.splice(selected,1)[0], { readerOnly: false });
      break;
    case "visibility": {
      if (!isReader) fail(403, "필드 공개 범위는 리더만 바꿀 수 있어요.");
      if ((active?.roundId ?? null) !== data.roundId) fail(409, "현재 리딩이 바뀌었어요.");
      if (typeof data.privateField !== "boolean") fail(400, "공개 범위를 확인해 주세요.");
      if (!active) {
        if (Boolean(room.nextPrivateField) === data.privateField) return false;
        room.nextPrivateField = data.privateField;
        break;
      }
      const shareMemos = !data.privateField && data.shareMemos === true;
      if (Boolean(active.privateField) === data.privateField && Boolean(active.shareMemos) === shareMemos) return false;
      active.privateField = data.privateField;
      active.shareMemos = shareMemos;
      break;
    }
    case "edit-question": {
      if (!isReader) fail(403, "현재 질문은 리더가 수정할 수 있어요.");
      if (!active || active.readerOnly || active.roundId !== data.roundId)
        fail(409, "수정하려던 리딩이 끝났어요.");
      const question = cleanText(data.question, 400, "질문");
      if (active.question === question) return false;
      if (data.baseQuestion !== active.question) fail(409, "다른 창에서 질문을 수정했어요.");
      active.question = question;
      active.questionRevision = (active.questionRevision||0)+1;
      break;
    }
    case "finish":
      if (!isReader) fail(403, "리더가 리딩을 마칠 수 있어요.");
      if (!active || active.roundId !== data.roundId) fail(409, "이미 종료된 리딩이에요.");
      if (active.boardRevision !== data.revision) fail(409, "카드가 바뀌었어요. 현재 필드를 확인해 주세요.");
      if (Object.hasOwn(data, "baseQuestion") && data.baseQuestion !== active.question)
        fail(409, "현재 질문이 바뀌었어요. 내용을 확인해 주세요.");
      if (!active.readerOnly) {
        const guest = room.members.find(item => item.id === active.memberId);
        if (guest) guest.hasFinishedReading = true;
      }
      room.active = null;
      break;
    case "reversals": {
      if(!isReader)fail(403,"역방향 사용은 리더만 설정할 수 있어요.");
      if(typeof data.enabled!=="boolean")fail(400,"역방향 설정을 확인해 주세요.");
      if(!active || active.roundId!==data.roundId || active.board.fieldId!==data.fieldId ||
          active.boardRevision!==data.revision)
        fail(409,"현재 필드가 바뀌었어요. 역방향 설정을 확인해 주세요.");
      if(active.locked)fail(409,"필드 잠금을 해제한 뒤 다시 시도해 주세요.");
      if((room.allowReversed !== false)===data.enabled)return false;
      room.allowReversed=data.enabled;
      setReversals(active.board,data.enabled);
      active.boardRevision++;
      break;
    }
    case "highlight": {
      if(!isReader)fail(403,"리더만 다른 사람에게 카드를 강조할 수 있어요.");
      if(!active || data.roundId!==active.roundId || data.fieldId!==active.board.fieldId)
        fail(409,"현재 필드가 바뀌었어요.");
      if(data.number!==null && (!Number.isInteger(data.number) || !active.board.laid.some(c=>c.number===data.number)))
        fail(409,"현재 필드에 없는 카드예요.");
      // Highlight changes are presentation only. Do not invalidate drafts, draws or downloads.
      if((active.highlight ?? null)===data.number)return false;
      if(data.number===null)delete active.highlight;
      else active.highlight=data.number;
      break;
    }
    case "lock":
      if(!isReader)fail(403,"필드 잠금은 리더만 변경할 수 있어요.");
      if(!active || data.roundId!==active.roundId || data.fieldId!==active.board.fieldId ||
         data.revision!==active.boardRevision)fail(409,"필드가 변경됐어요. 잠금 상태를 다시 확인해 주세요.");
      if(typeof data.locked!=="boolean")fail(400,"잠금 상태를 확인해 주세요.");
      if(!!active.locked===data.locked)return false;
      active.locked=data.locked;
      active.boardRevision++;
      break;
    case "board":
      if (!active || data.roundId !== active.roundId) fail(409, "리딩이 바뀌었어요. 현재 질문을 확인해 주세요.");
      if (!canUseBoard(active, member, isReader)) {
        if (active.board.spread?.startsWith("group-"))
          fail(403, "다인 리딩에서는 리더와 지정된 게스트만 카드를 조작할 수 있습니다.");
        fail(403, active.readerOnly ? "사전 배치 중에는 리더만 카드를 조작할 수 있습니다."
          : "리더와 질문자만 카드를 조작할 수 있습니다.");
      }
      if (!sharedActions.has(data.type) && !readerActions.has(data.type)) fail(400,"지원하지 않는 카드 조작이에요.");
      if (!isReader && readerActions.has(data.type)) fail(403, data.type==="arrange" ? arrangeDenied : "이 작업은 리더가 할 수 있어요.");
      if(active.locked && data.type!=="note")fail(409,"필드가 잠겨 있습니다.");
      if(data.type==="note" && data.target==="summary"){
        if(typeof data.text!=="string" || data.text.length>1800 || typeof data.baseText!=="string")
          fail(400,"종합 메모는 1,800자까지 입력할 수 있습니다.");
        if(data.fieldId!==active.board.fieldId || (active.summary||"")!==data.baseText)
          fail(409,"필드나 종합 메모가 변경됐어요. 최신 내용을 확인해 주세요.");
        if(data.baseText===data.text.trim())return false;
        // The summary belongs to this question and survives clearing its field.
        active.summary=data.text.trim();
        active.boardRevision++;
        break;
      }
      const exactCard = data.type === "draw-slot" && typeof data.choice === "string";
      const exactReturn = data.type === "return-card" && typeof data.fieldId === "string" && typeof data.drawChoice === "string";
      const guardedNote = data.type === "note" && typeof data.fieldId === "string" && typeof data.baseText === "string" &&
        (data.target === "card" || (data.target === "slot" && Object.hasOwn(data,"spread")));
      // The operation verifies the exact card or note against the current board before applying it.
      const staleRevision = Number.isInteger(data.revision) && data.revision >= 0 && data.revision < active.boardRevision;
      // A quick draw has no chosen card token. Only cross revisions made up of
      // note edits, never a shuffle, another draw, a new field or a lock change.
      const quickDraw = data.type==="draw-slot" && !Object.hasOwn(data,"choice") &&
        !Object.hasOwn(data,"index") && data.revision>=active.noteBaseRevision;
      const canRebase = (exactCard || exactReturn || guardedNote || quickDraw) && staleRevision;
      if (data.revision !== active.boardRevision && !canRebase) fail(409, "필드가 바뀌었어요. 확인하고 다시 시도해 주세요.");
      active.board = applyReading(active.board, data, staleRevision, {
        actor:publicMember(member,isReader), guests:room.members.slice(1).map(m=>publicMember(m,false)), isReader
      });
      if(active.highlight!=null && !active.board.laid.some(c=>c.number===active.highlight))delete active.highlight;
      active.boardRevision++;
      break;
    default: fail(404, "로비 작업을 찾을 수 없어요.");
  }
  return true;
}

function transition(id, revision, room, key, op, data) {
  const previousMembers=readingMembers(room);
  const previousAudience=previousMembers.join(",");
  const wasPrivate=room.active?.privateField;
  const hadQuestion=room.active && !room.active.readerOnly && !room.active.pendingSave;
  // Retain only per-file flags for this round, never the exported files.
  // Project both sides with the same viewer, excluding chat, lock and presence.
  const snapshot = () => projectLobby(id,revision,room,room.members[0].key);
  const before = room.active?.downloads && ["board","edit-question","next","leave","remove-guest"].includes(op)
  ? snapshot() : null;
  const priorRevision=room.active?.boardRevision;
  if (!changeLobby(room, key, op, data, null)) return false;
  if(room.active && room.active.boardRevision!==priorRevision){
    if(op==="board" && data.type==="note")room.active.noteBaseRevision??=priorRevision;
    else delete room.active.noteBaseRevision;
  }
  if (before && room.active?.downloads) {
    const after=snapshot();
    for (const format of Object.keys(room.active.downloads)) {
      if (before.table.fieldId!==after.table.fieldId || downloadContent(before,format)!==downloadContent(after,format))
        delete room.active.downloads[format];
    }
    if(!Object.keys(room.active.downloads).length)delete room.active.downloads;
  }
  if(op==="next")appendBoundary(room,"질문 시작",room.active.privateField?readingMembers(room):null);
  if(hadQuestion && (!room.active || room.active.pendingSave))appendBoundary(room,"질문 종료",wasPrivate?previousMembers:null);
  if (room.active && (previousAudience !== readingMembers(room).join(",") ||
      op==="next" || wasPrivate!==room.active.privateField)) {
    // Never grant a replacement participant access to an earlier exchange.
    room.active.chatId = crypto.randomUUID();
    delete room.active.highlight;
  }
  return true;
}

export async function createRoom({name,nickname,password,capacity}) {
  const reader = memberRecord(crypto.randomUUID(), cleanText(nickname,22,"닉네임"));
  return {
    id:crypto.randomUUID(), revision:0,
    room:{name:cleanText(name,48,"방 이름"),capacity:chosenCapacity(capacity),lock:await newLock(password),
      members:[reader],lastAdmissionAt:reader.admittedAt,queue:[],active:null,recent:[]}
  };
}

// The transcript is append-only. Share the immutable pages across board revisions.
function cloneRoom({chatPages,messages,...other}) {
  return {...structuredClone(other),...(chatPages?{chatPages}:{}),...(messages?{messages}:{})};
}

// One writer per room. The key is selected by the connection, never by an action.
export class Room {
  constructor(state, persist = () => {}) {
    this.state = state;
    this.persist = persist;
    this.online = new Set();
    this.typing = new Map();
    this.pending = Promise.resolve();
  }
  get id() { return this.state.id; }
  get reader() { return this.state.room.members[0].key; }
  has(key) { return !!memberWithKey(this.state.room,key); }
  info() {
    const {room, id, revision} = this.state;
    const info=projectLobby(id,revision,room,null);
    info.onlineGuestCount=room.members.slice(1).filter(m=>this.online.has(m.key)).length;
    return info;
  }
  snapshot(key) {
    const {room,id,revision}=this.state;
    if(this.state.closed) return {closed:true};
    const view=projectLobby(id,revision,room,key);
    if(!view.joined)return {room:view};
    view.screenRevision=this.state.screenRevision ?? revision;
    view.offlineGuestIds=room.members.slice(1).filter(m=>!this.online.has(m.key)).map(m=>m.id);
    const active=[...this.typing.values()].filter(([,until])=>until>Date.now());
    return structuredClone({room:view,typing:typingMembers(view,JSON.stringify(active))});
  }
  history(key,before) {
    if(this.state.closed)fail(404,"이미 종료한 방이에요.");
    const member=memberWithKey(this.state.room,key);
    if(!member)fail(403,"방에 입장해 주세요.");
    if(!Number.isSafeInteger(before) || before<1)fail(400,"대화 기록을 확인해 주세요.");
    return {history:chatPage(this.state.room,member.id,before)};
  }
  receipt(key,actionId) {
    const room=this.state.room,me=memberWithKey(room,key);
    if(!me)fail(403,"방에 입장해 주세요.");
    const match=m=>m.senderId===me.id && m.id===actionId && !m.system;
    let entry=room.messages?.find(match);
    const pages=room.chatPages||[];
    for(let i=pages.length-1;!entry&&i>=0;i--)entry=pages[i].find(match);
    const chat=visibleMessage(entry,me.id);
    if(!chat)fail(409,"전송 기록을 확인해 주세요.");
    return {chat};
  }
  run(key,op,data) {
    const task=this.pending.then(()=>this.commit(key,op,data));
    this.pending=task.catch(()=>{});
    return task;
  }
  // Internal only. A consumed return ticket identifies one reserved seat.
  resumed(memberId) {
    const task=this.pending.then(()=>{
      const {id,revision,room:before,closed}=this.state;
      if(closed)return;
      const member=before.members.slice(1).find(m=>m.id===memberId);
      if(!member)return;
      const room={...before};
      appendPresence(room,member,"재접속");
      const next={id,revision:revision+1,room};
      this.persist(next);
      this.state=next;
    });
    this.pending=task.catch(()=>{});
    return task;
  }
  // Only the reader's connection manager can retire an expired reservation.
  // A new guest never inherits the former member's seat, questions or reading.
  releaseSeat(key) {
    const task=this.pending.then(()=>{
      if(this.state.closed || key===this.reader || this.online.has(key))return;
      const {room:before,id,revision}=this.state;
      const member=memberWithKey(before,key);
      if(!member)return;
      const room=cloneRoom(before);
      if(room.active?.memberId===member.id)room.active.departedNickname=member.nickname;
      room.members=room.members.filter(m=>m.id!==member.id);
      appendPresence(room,member,"퇴장");
      room.queue=room.queue.filter(q=>q.memberId!==member.id);
      if(readingMembers(before).includes(member.id)){
        room.active.chatId=crypto.randomUUID();
        delete room.active.highlight;
      }
      const next={id,revision:revision+1,room};
      this.persist(next);
      this.state=next;
      this.typing.delete(key);
    });
    this.pending=task.catch(()=>{});
    return task;
  }
  async commit(key, op, data) {
    if(this.state.closed)fail(404,"이미 종료한 방이에요.");
    if(!op)return this.snapshot(key);
    if(!data || typeof data!=="object" || Array.isArray(data) || !uuidPattern.test(data.actionId))
      fail(400,"요청 형식을 확인해 주세요.");
    if(new TextEncoder().encode(JSON.stringify(data)).length>actionBodyMaxBytes)
      fail(413,"입력이 너무 길어요.");
    const {id,revision}=this.state;
    const before=this.state.room;
    const actor=memberWithKey(before,key);
    if(!actor && op!=="join")fail(403,"입장 후 다시 시도해 주세요.");
    if(op==="typing"){
      if(typeof data.typing!=="boolean")fail(400,"입력 상태를 확인해 주세요.");
      const thread=channel(before,actor,data);
      const scope=actor.id+(thread?"/"+thread.id:"");
      if(data.typing)this.typing.set(scope,[actor.id,Date.now()+5000,scope]);
      else this.typing.delete(scope);
      return {ok:true};
    }
    const ticket=key+"/"+data.actionId;
    if(before.recent.includes(ticket))return op==="chat"&&data.instant ? this.receipt(key,data.actionId) : this.snapshot(key);
    if(op==="chat"){
      const room={...before};
      appendRoomMessage(room,actor,data);
      room.recent=[...before.recent.slice(-127),ticket];
      const next={id,revision:revision+1,screenRevision:this.state.screenRevision??revision,room};
      this.persist(next);this.state=next;
      this.typing.delete(actor.id+(data.threadId?"/"+data.threadId:""));
      const message=room.messages.at(-1);
      this.onMessage?.(message);
      return data.instant ? {chat:visibleMessage(message,actor.id)} : this.snapshot(key);
    }
    if(op==="close"){
      if(key!==this.reader)fail(403,"리더만 방을 종료할 수 있어요.");
      const active=before.active;
      if(Object.hasOwn(data,"roundId") && (data.roundId!==(active?.roundId??null) ||
          (active && (data.revision!==active.boardRevision || data.baseQuestion!==active.question))))
        fail(409,"필드나 질문이 변경됐어요. 확인 후 다시 닫아 주세요.");
      this.persist(null);
      this.state.closed=true;
      this.typing.clear();
      return {closed:true};
    }
    if(!actor)await verifyLock(before.lock,data.password);
    const room=cloneRoom(before);
    if(transition(id,revision,room,key,op,data)){
      room.recent=[...room.recent.slice(-127),ticket];
      const next={id, revision:revision+1,room};
      this.persist(next);
      this.state=next;
      if(["next","finish","remove-guest","leave","visibility"].includes(op) ||
          before.active?.chatId!==room.active?.chatId)this.typing.clear();
    }
    return this.snapshot(key);
  }
}
