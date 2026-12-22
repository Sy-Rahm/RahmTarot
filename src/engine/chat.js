import { TableError } from "./table.js";

const historyLimit = 100;
const messageLimit = 500;

// A conversation belongs to the exact set of people in this reading. Keep
// the waiting-room transcript in the old messages field for existing rooms.
export function readingMembers(room) {
  const active = room.active;
  if (!active) return [];
  if (active.pendingSave) return [room.members[0].id];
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

export function channel(room, member, data) {
  if ((data.channel === undefined || data.channel === "waiting") && data.threadId === undefined) return null;
  if (data.channel !== "reading" || typeof data.threadId !== "string") {
    throw new TableError(400, "채팅 탭을 확인해 주세요.");
  }
  const chat = readingChat(room, member.id);
  if (!chat) throw new TableError(403, "현재 리딩 참여자만 사용할 수 있어요.");
  if (chat.id !== data.threadId) throw new TableError(409, "리딩 참여자가 바뀌었어요.");
  return chat;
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

// Only committed membership changes can create a system row. The reading
// thread and its audience never change when a seat reconnects.
export function appendPresence(room, member, text) {
  room.messages = [...roomMessages(room).slice(1-historyLimit), {
    id:crypto.randomUUID(), system:true, senderId:member.id, nickname:member.nickname,
    colorIndex:member.colorIndex, sentAt:new Date().toISOString(), text
  }];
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
