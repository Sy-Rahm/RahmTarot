import { TableError } from "./table.mjs";

const historyLimit = 100;
const messageLimit = 500;

// A conversation belongs to the exact set of people in this reading. Keep
// the waiting-room transcript in the old messages field for existing rooms.
export function readingMembers(room) {
  const active = room.active;
  if (!active) return [];
  const ids = new Set([room.members[0].id, active.memberId,
    ...(active.board.participants || []).map(p => p.id)]);
  return room.members.filter(m => ids.has(m.id)).map(m => m.id);
}

export function readingChat(room, memberId) {
  const members = readingMembers(room);
  if (members.length < 2 || !members.includes(memberId)) return null;
  return { id:room.active.chatId || room.active.roundId, members,
    messages:room.active.readingMessages || [] };
}

function channel(room, member, data) {
  if ((data.channel === undefined || data.channel === "waiting") && data.threadId === undefined) return null;
  if (data.channel !== "reading" || typeof data.threadId !== "string") {
    throw new TableError(400, "채팅 탭을 확인해 주세요.");
  }
  const chat = readingChat(room, member.id);
  if (!chat) throw new TableError(403, "현재 리딩 참여자만 사용할 수 있어요.");
  if (chat.id !== data.threadId) throw new TableError(409, "리딩 참여자가 바뀌었어요.");
  return chat;
}

// Keep transient input activity out of room history and board revisions.
// A stop leaves the sequence in place, so a delayed start cannot reactivate it.
export async function updateTyping(db, roomId, key, data) {
  if (typeof data.tabId !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(data.tabId) ||
      !Number.isSafeInteger(data.sequence) || data.sequence < 1 || typeof data.typing !== "boolean") {
    throw new TableError(400, "채팅 상태를 확인해 주세요.");
  }
  let tab = data.tabId;
  if (data.channel !== undefined && data.channel !== "waiting" || data.threadId !== undefined) {
    const row = await db.prepare("SELECT payload FROM tarot_lobbies WHERE id = ?").bind(roomId).first();
    const room = row && JSON.parse(row.payload);
    const member = room?.members?.find(m => m.key === key);
    if (!member) throw new TableError(403, "로비에 먼저 입장해 주세요.");
    // One independent signal per tab and audience. A membership change
    // invalidates the suffix, even for signals still in flight.
    tab += "/" + channel(room, member, data).id;
  }
  const now = Date.now();
  const changed = await db.prepare(`INSERT INTO tarot_room_typing(room_id, member_id, tab_id, sequence, expires_at)
    SELECT l.id, json_extract(m.value, '$.id'), ?, ?, ?
    FROM tarot_lobbies l, json_each(l.payload,'$.members') m
    WHERE l.id = ? AND json_extract(m.value,'$.key') = ?
    ON CONFLICT(room_id, member_id, tab_id) DO UPDATE SET
      sequence = excluded.sequence, expires_at = excluded.expires_at
    WHERE excluded.sequence > tarot_room_typing.sequence`)
    .bind(tab, data.sequence, data.typing ? now + 5000 : now, roomId, key).run();
  if (!changed.meta.changes) {
    const member = await db.prepare(`SELECT 1 FROM tarot_lobbies l, json_each(l.payload,'$.members') m
      WHERE l.id = ? AND json_extract(m.value,'$.key') = ?`).bind(roomId, key).first();
    if (!member) throw new TableError(403, "로비에 먼저 입장해 주세요.");
  } else if (data.sequence === 1) {
    await db.prepare("DELETE FROM tarot_room_typing WHERE expires_at < ?").bind(now - 60000).run();
  }
}

export function typingMembers(room, activity) {
  const now = Date.now();
  const waiting = new Map(), reading = new Map();
  for (const [id, until, tab] of JSON.parse(activity || "[]")) {
    const threadId = tab?.split("/")[1];
    if (threadId && (threadId !== room.readingChat?.id || !room.readingChat.members.includes(id))) continue;
    const remaining = threadId ? reading : waiting;
    if (until > now) remaining.set(id, Math.max(until - now, remaining.get(id) || 0));
  }
  const activityFor = (remaining, scope) => room.members.filter(m => m.id !== room.me.id && remaining.has(m.id))
    .map(m => ({ id:m.id, remainingMs:remaining.get(m.id), ...scope }));
  return [...activityFor(waiting, {}), ...activityFor(reading, {threadId:room.readingChat?.id})];
}

export function roomMessages(room) {
  return room.messages ?? [];
}

export function appendRoomMessage(room, member, data) {
  const chat = channel(room, member, data);
  const messages = chat ? chat.messages : roomMessages(room);
  if (messages.some(message => message.senderId === member.id && message.id === data.actionId)) return false;

  const text = typeof data.text === "string" ? data.text.trim() : "";
  if (!text || text.length > messageLimit) {
    throw new TableError(400, "메시지는 1~500자로 입력해 주세요.");
  }
  const next = [
    ...messages.slice(1 - historyLimit),
    {
      id: data.actionId,
      senderId: member.id,
      nickname: member.nickname,
      ...(Number.isInteger(member.colorIndex) ? {colorIndex:member.colorIndex} : {}),
      isReader: member.id === room.members[0].id,
      sentAt: new Date().toISOString(),
      text
    }
  ];
  if (chat) room.active.readingMessages = next;
  else room.messages = next;
  return true;
}
