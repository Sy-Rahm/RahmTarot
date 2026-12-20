import { fromPages } from "./pages.mjs";
import { downloadContent } from "../public/download-content.js";
import { TableError, setReversals } from "./table.mjs";
import { applyReading, ensureReadingIds, newReadingBoard, readingView } from "./reading.mjs";
import { appendRoomMessage, roomMessages, readingChat, readingMembers, typingMembers, updateTyping } from "./chat.mjs";
import { guestIsOnline, personalRooms, roomOccupancy, updatePresence } from "./presence.mjs";

const guestCookie = "tarot_guest";
const guestCapacity = 8;
export const actionBodyMaxBytes = 24 * 1024;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const roomQuery = "SELECT id, revision, payload FROM tarot_lobbies WHERE id = ?";
const roomWithTyping = `SELECT id, revision, payload,
  (SELECT json_group_array(json_array(member_id, expires_at, tab_id)) FROM tarot_room_typing
   WHERE room_id = tarot_lobbies.id AND expires_at > ?) AS typing,
  (SELECT json_group_array(json_array(member_id, active)) FROM tarot_room_presence
   WHERE room_id = tarot_lobbies.id AND expires_at > ?) AS presence
  FROM tarot_lobbies WHERE id = ?`;
const lobbyJSON = (data, status = 200, more = {}) => Response.json(data, { status, headers: { "Cache-Control": "no-store", ...more } });
const fail = (status, message) => { throw new TableError(status, message); };

function guestToken(request) {
  const pattern = fromPages(request)
    ? /(?:^|;\s*)__Host-rahm_pages=([a-f0-9-]{36})(?:;|$)/
    : /(?:^|;\s*)tarot_guest=([a-f0-9-]{36})(?:;|$)/i;
  const match = pattern.exec(request.headers.get("cookie") || "");
  return match && uuidPattern.test(match[1]) ? match[1] : null;
}
async function digestKey(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("");
}
function cleanText(value, max, label, optional = false) {
  if (typeof value !== "string") fail(400, label + "을(를) 확인해 주세요.");
  const text = value.trim();
  if ((!optional && !text) || text.length > max) fail(400, label + " 길이를 확인해 주세요. 최대 " + max + "자예요.");
  return text;
}
export async function readActionBody(request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) fail(415, "JSON 요청이 필요해요.");
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > actionBodyMaxBytes) fail(413, "입력이 너무 길어요.");
  let data;
  try { data = JSON.parse(raw); } catch { fail(400, "입력을 읽을 수 없어요."); }
  if (!data || typeof data !== "object" || Array.isArray(data) || typeof data.actionId !== "string" || !uuidPattern.test(data.actionId)) fail(400, "요청 번호를 확인해 주세요.");
  return data;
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
    if (!message.isReader && message.colorIndex == null) {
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

async function saveLobby(db, row, payload, reclaimableId = null) {
  let sql = "UPDATE tarot_lobbies SET payload = ?, revision = revision + 1 WHERE id = ? AND revision = ?";
  const bindings = [payload, row.id, row.revision];
  if (reclaimableId) {
    // Presence updates do not advance the board revision. A reconnect which
    // wins this race must protect the old member before the seat is reassigned.
    sql += " AND NOT EXISTS (SELECT 1 FROM tarot_room_presence WHERE room_id = ? AND member_id = ? AND expires_at > ?)";
    bindings.push(row.id, reclaimableId, Date.now());
  }
  const changed = await db.prepare(sql).bind(...bindings).run();
  return changed.meta.changes;
}

async function loadLobby(db, row, key) {
  for (let attempt = 0; attempt < 8; attempt++) {
    if (!row) fail(404, "방을 찾을 수 없어요. 메인 로비에서 다른 방을 선택해 주세요.");
    const room = JSON.parse(row.payload);
    if (room.closed) return { ...row, room };
    guestColors(room);
    if (!room.active || !memberWithKey(room, key) || !ensureReadingIds(room.active.board)) return { ...row, room };
    // Persist older rooms' field and pick identifiers before sending them to either player.
    const payload = JSON.stringify(room);
    if (await saveLobby(db, row, payload)) return { ...row, room, payload, revision:row.revision + 1 };
    row = await db.prepare(roomQuery).bind(row.id).first();
  }
  fail(409, "로비 변경이 많아요. 잠시 후 다시 시도해 주세요.");
}

function projectLobby(id, revision, room, key, occupancy) {
  const member = memberWithKey(room, key);
  if (!member) return { id, name: room.name, joined: false, locked: Boolean(room.lock),
    ...(room.lock ? { passwordFormat: room.lock.format === "pin4" ? "pin4" : "text" } : {}), guestCount: room.members.length-1,
    capacity: guestCapacity, canJoin:room.members.length <= guestCapacity || Boolean(occupancy?.reclaimableId) };
  const reader = room.members[0];
  const chat = readingChat(room, member.id);
  const observer = member.id !== reader.id && !chat;
  const privateReading = Boolean(room.active?.privateField && observer);
  const active = privateReading ? null : room.active;
  const isReader = member.id === reader.id;
  const memosPublic = Boolean(active && !active.privateField && active.shareMemos === true);
  const canSeeNotes = !observer || memosPublic;
  const canEdit = canUseBoard(active, member, isReader);
  const highlight = active?.highlight;
  const nick = memberId => room.members.find(item => item.id === memberId)?.nickname;
  const guest = isReader && (room.members.find(m => m.id === active?.memberId) ||
    room.members.find(m => m.id === room.queue[0]?.memberId) || room.members[1]);
  return {
    id, name: room.name, revision, joined: true,
    me: { ...publicMember(member, isReader), canEdit },
    members: room.members.map((m,i) => publicMember(m,i === 0)), messages: roomMessages(room),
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
      roundId: active.roundId, memberId: active.memberId, nickname: nick(active.memberId) ?? active.departedNickname ?? null,
      question: observer ? "" : active.question, readerOnly: Boolean(active.readerOnly), privateField:Boolean(active.privateField), memosPublic
    } : null,
    ...(isReader || active ? {allowReversed:room.allowReversed !== false} : {}),
    ...(highlight != null && active.board.laid.some(c=>c.number===highlight) ? {highlight} : {}),
    table: active ? {
      ...readingView(active.roundId,active.boardRevision,active.board,canEdit && !active.locked,canSeeNotes,!observer),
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
    if (room.members.length > guestCapacity) {
      if (!reclaimableId) fail(409, "게스트 8명이 모두 입장했어요.");
      room.members = room.members.filter(m => m.id !== reclaimableId);
    }
    let nickname = preferred;
    for (let suffix = 2; room.members.some(m => m.nickname === nickname); suffix++) nickname = preferred + " #" + suffix;
    const joining = memberRecord(key,nickname);
    room.members.push(joining);
    room.lastAdmissionAt = joining.admittedAt;
    guestColors(room);
    return true;
  }
  if (!member) {
    if (op === "leave") return false;
    fail(403, "로비에 먼저 입장해 주세요.");
  }
  const isReader = member.id === room.members[0].id;
  const active = room.active;
  switch (op) {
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
    case "chat":
      return appendRoomMessage(room, member, data);
    case "leave":
    case "remove-guest": {
      const self = op === "leave";
      if (self && isReader) fail(403, "손님이 자신의 자리를 비울 수 있어요.");
      if (!self && !isReader) fail(403, "리더가 손님 자리를 비울 수 있어요.");
      const target = self ? member : room.members.find(m => m.id === data.memberId);
      if (!target || target.id !== data.memberId || target.id === room.members[0].id)
        fail(409, "손님이 바뀌었어요. 현재 자리를 확인해 주세요.");
      const activeGuest = active?.memberId === target.id;
      if (data.roundId !== (activeGuest ? active.roundId : null) || (activeGuest && data.revision !== active.boardRevision))
        fail(409, "리딩이 바뀌었어요. 현재 필드를 확인한 뒤 다시 시도해 주세요.");
      if (activeGuest && active.board.spread?.startsWith("group-")) {
        active.departedNickname = target.nickname;
      } else if (activeGuest) room.active = null;
      room.queue = room.queue.filter(entry => entry.memberId !== target.id);
      room.members = room.members.filter(m => m.id !== target.id);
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
      if (!canUseBoard(active, member, isReader)) fail(403, "현재 리딩의 참여자만 카드를 조작할 수 있어요.");
      if (!sharedActions.has(data.type) && !readerActions.has(data.type)) fail(400,"지원하지 않는 카드 조작이에요.");
      if (!isReader && readerActions.has(data.type)) fail(403, "이 작업은 리더가 할 수 있어요.");
      if(active.locked && data.type!=="note")fail(409,"필드가 잠겨 있어요. 잠금을 해제한 뒤 다시 시도해 주세요.");
      if(data.type==="note" && data.target==="summary"){
        if(typeof data.text!=="string" || data.text.length>1800 || typeof data.baseText!=="string")
          fail(400,"종합 메모는 1,800자까지 쓸 수 있어요.");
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
      const canRebase = (exactCard || exactReturn || guardedNote) && staleRevision;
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
export async function lobbyApi(request, db) {
  const path = new URL(request.url).pathname;
  const token = guestToken(request);
  if (path === "/api/session") {
    if (request.method !== "POST") fail(405, "입장 요청을 확인해 주세요.");
    if (token) return lobbyJSON({ ready: true });
    if (fromPages(request)) {
      return lobbyJSON({ ready:true }, 200, { "Set-Cookie": "__Host-rahm_pages=" + crypto.randomUUID() + "; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=31536000" });
    }
    const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
    return lobbyJSON({ ready: true }, 200, { "Set-Cookie": guestCookie + "=" + crypto.randomUUID() + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000" + secure });
  }
  if (!token) fail(401, "브라우저의 입장 정보를 먼저 준비해 주세요.");
  const key = await digestKey(token);
  if (path === "/api/lobbies" && request.method === "GET") {
    const [occupancy,myRooms] = await Promise.all([roomOccupancy(db), personalRooms(db,key)]);
    const rooms = [];
    for (const stat of occupancy.values()) {
      const {id,name,locked,guestCount,onlineGuestCount} = stat;
      if (stat.listed && stat.retained) rooms.push({id,name,locked,guestCount,onlineGuestCount,
        capacity:guestCapacity,canJoin:guestCount < guestCapacity || Boolean(stat.reclaimableId)});
    }
    return lobbyJSON({rooms,myRooms});
  }
  if (path === "/api/lobbies" && request.method === "POST") {
    const data = await readActionBody(request);
    const reader = memberRecord(key, cleanText(data.nickname, 22, "닉네임"));
    const room = { name: cleanText(data.name, 48, "방 이름"), listed:true, lock:await newLock(data.password), members: [reader],
      lastAdmissionAt:reader.admittedAt, queue: [], active: null, recent: [] };
    const creation = await digestKey(key + "|" + data.actionId);
    const result = await db.prepare("INSERT INTO tarot_lobbies (id, creation_key, payload) VALUES (?, ?, ?) ON CONFLICT(creation_key) DO NOTHING")
      .bind(crypto.randomUUID(), creation, JSON.stringify(room)).run();
    const saved = await db.prepare("SELECT id, revision, payload FROM tarot_lobbies WHERE creation_key = ?").bind(creation).first();
    const row = await loadLobby(db, saved, key);
    if (row.room.closed) fail(410,"이미 종료한 방이에요.");
    return lobbyJSON({ room: projectLobby(row.id, row.revision, row.room, key) }, result.meta.changes ? 201 : 200);
  }
  const match = /^\/api\/lobbies\/([a-f0-9-]{36})(?:\/(join|leave|remove-guest|queue|withdraw|start-reader|next|visibility|edit-question|finish|board|lock|reversals|highlight|chat|download|typing|close|presence))?$/.exec(path);
  if (!match || !uuidPattern.test(match[1])) fail(404, "로비 주소를 확인해 주세요.");
  const [, id, op] = match;
  if (request.method !== (op ? "POST" : "GET")) fail(405, "요청 방식을 확인해 주세요.");
  const data = op ? await readActionBody(request) : null;
  if (op === "typing") {
    await updateTyping(db, id, key, data);
    return lobbyJSON({ok:true});
  }
  if (op === "presence") {
    await updatePresence(db, id, key, data);
    return lobbyJSON({ok:true});
  }
  let verifiedLock = null;
  for (let attempt = 0; attempt < 20; attempt++) {
    const now = Date.now();
    const query = op ? db.prepare(roomQuery).bind(id) : db.prepare(roomWithTyping).bind(now, now, id);
    const row = await loadLobby(db, await query.first(), key);
    const room = row.room;
    if (room.closed) {
      if (op === "close" && room.closedBy === key && room.actionId === data.actionId) return lobbyJSON({closed:true});
      fail(404,"이미 종료한 방이에요.");
    }
    if (op === "close") {
      if (room.members[0].key !== key) fail(403,"리더만 방을 종료할 수 있어요.");
      if(Object.hasOwn(data,"roundId") && (data.roundId!==(room.active?.roundId??null) ||
         (room.active && (data.revision!==room.active.boardRevision || data.baseQuestion!==room.active.question))))
        fail(409,"필드나 질문이 변경됐어요. 확인 후 다시 닫아 주세요.");
      if (await saveLobby(db,row,JSON.stringify({closed:true, closedBy:key, actionId:data.actionId}))) return lobbyJSON({closed:true});
      continue;
    }
    let occupancy, reclaimableId;
    const outsider = !memberWithKey(room,key);
    if (outsider && (!op || op === "join")) {
      occupancy = (await roomOccupancy(db,id)).get(id);
      if (room.listed && !occupancy?.retained) fail(404,"접속 중인 참여자가 없는 방이에요.");
      if (op === "join" && room.members.length > guestCapacity) reclaimableId = occupancy?.reclaimableId;
    }
    if (op === "join" && outsider && room.lock && verifiedLock !== room.lock.hash) {
      await verifyLock(room.lock,data.password);
      verifiedLock = room.lock.hash;
    }
    const response = (rev = row.revision) => ({ room: projectLobby(id, rev, room, key, occupancy) });
    if (!op) {
      const view = response();
      if (view.room.joined) {
        view.typing = typingMembers(view.room, row.typing);
        const tabs = new Map();
        for (const [memberId, active] of JSON.parse(row.presence || "[]")) {
          if (!tabs.get(memberId)) tabs.set(memberId,active);
        }
        view.room.offlineGuestIds = room.members.slice(1)
          .filter(m => !guestIsOnline(tabs.get(m.id),m.admittedAt,now)).map(m => m.id);
      }
      return lobbyJSON(view);
    }
    const ticket = key + "/" + data.actionId;
    if (room.recent.includes(ticket)) return lobbyJSON(response());
    const previousAudience = readingMembers(room).join(",");
    // Retain only per-file flags for this round, never the exported files.
    // Project both sides with the same viewer, excluding chat, lock and presence.
    const snapshot = () => projectLobby(id,row.revision,room,room.members[0].key);
    const before = room.active?.downloads && ["board","edit-question","next","leave","remove-guest"].includes(op)
      ? snapshot() : null;
    try {
      if (!changeLobby(room, key, op, data, reclaimableId)) return lobbyJSON(response());
      if (before && room.active?.downloads) {
        const after=snapshot();
        for (const format of Object.keys(room.active.downloads)) {
          if (before.table.fieldId!==after.table.fieldId || downloadContent(before,format)!==downloadContent(after,format))
            delete room.active.downloads[format];
        }
        if(!Object.keys(room.active.downloads).length)delete room.active.downloads;
      }
      if (room.active && previousAudience !== readingMembers(room).join(",")) {
        // Never grant a replacement participant access to an earlier exchange.
        room.active.chatId = crypto.randomUUID();
        room.active.readingMessages = [];
        delete room.active.highlight;
      }
    } catch (error) {
      if (error instanceof TableError && error.status === 409)
        return lobbyJSON({ error: error.message, room: projectLobby(id, row.revision, JSON.parse(row.payload), key) }, 409);
      throw error;
    }
    room.recent = [...room.recent.slice(-127), ticket];
    if (await saveLobby(db, row, JSON.stringify(room), reclaimableId)) return lobbyJSON(response(row.revision + 1));
  }
  fail(409, "로비에 변경이 많아요. 잠시 후 다시 시도해 주세요.");
}
