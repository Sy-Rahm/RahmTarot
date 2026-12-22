import { TableError } from "./table.js";

const pageSize = 50;
const messageLimit = 500;

export function readingMembers(room) {
  const active = room.active;
  if (!active) return [];
  if (active.pendingSave) return [room.members[0].id];
  const ids = new Set([room.members[0].id, active.memberId,
    ...(active.board.participants || []).map(p => p.id)]);
  return room.members.filter(m => ids.has(m.id)).map(m => m.id);
}

// A reading membership also gates question, memo and export permissions.
// The current roster is deliberately never used to authorize past messages.
export function readingChat(room, memberId) {
  const members = readingMembers(room);
  if (members.length < 2 || !members.includes(memberId)) return null;
  return {id:room.active.chatId || room.active.roundId, members};
}

export function channel(room, member, data) {
  const chat=readingChat(room,member.id);
  const restricted=!!room.active?.privateField && readingMembers(room).includes(member.id);
  const publicSend=(data.channel===undefined || data.channel==="waiting") && data.threadId===undefined;
  // New clients bind even public drafts to the exact audience they displayed.
  // A legacy "reading" request always remains private, even on a public field.
  if ((publicSend && restricted) || ((data.instant || Object.hasOwn(data,"audienceId")) &&
      data.audienceId!==(chat?.id || ""))) throw new TableError(409,"채팅 공개 범위가 바뀌었습니다.");
  if (publicSend) return null;
  if (data.channel!=="reading" || typeof data.threadId!=="string")
    throw new TableError(400,"전송 대상을 확인해 주세요.");
  if (!chat) throw new TableError(403,"현재 리딩 참여자만 사용할 수 있어요.");
  if (chat.id!==data.threadId) throw new TableError(409,"리딩 참여자가 바뀌었습니다.");
  return chat;
}

export function typingMembers(room, activity) {
  const now=Date.now(), live=new Map();
  for(const [id,until,tab] of JSON.parse(activity || "[]")) {
    const threadId=tab?.split("/")[1];
    if(threadId && (threadId!==room.readingChat?.id || !room.readingChat.members.includes(id)))continue;
    if(until>now && id!==room.me.id) live.set(id,{id,remainingMs:until-now,...(threadId?{threadId}:{})});
  }
  return room.members.map(m=>live.get(m.id)).filter(Boolean);
}

export function visibleMessage(message,memberId) {
  if (!message || !memberId) return null;
  const {recipients,...row}=message;
  if (recipients && !recipients.includes(memberId)) return null;
  return recipients ? {...row,private:true} : row;
}

// Immutable older pages live in this room's memory only. Copying or exporting
// the board does not walk the transcript. Each response is filtered first.
function append(room,row,recipients) {
  const tail=room.messages || [];
  if (tail.length>=pageSize) {
    room.chatPages=[...(room.chatPages||[]),tail];
    room.messages=[];
  }
  room.chatSeq=(room.chatSeq??tail.length)+1;
  const entry={...row,seq:room.chatSeq,sentAt:new Date().toISOString(),
    ...(recipients?{recipients:[...recipients]}:{})};
  room.messages=[...(room.messages || []),entry];
  return entry;
}

export function chatPage(room,memberId,before=Infinity) {
  const messages=[];
  const pages=room.chatPages || [];
  for(let i=pages.length;i>=0;i--) {
    const chunk=i===pages.length ? room.messages||[] : pages[i];
    if (chunk[0]?.seq>=before) continue;
    for(let j=chunk.length-1;j>=0;j--) {
      if(chunk[j].seq>=before)continue;
      const row=visibleMessage(chunk[j],memberId);
      if(!row) continue;
      if(messages.length===pageSize)return {messages:messages.reverse(),older:true};
      messages.push(row);
    }
  }
  return {messages:messages.reverse(),older:false};
}

export function appendBoundary(room,text,recipients) {
  append(room,{id:crypto.randomUUID(),system:true,boundary:true,text},recipients);
}

export function appendPresence(room,member,text) {
  append(room,{id:crypto.randomUUID(),system:true,senderId:member.id,nickname:member.nickname,
    colorIndex:member.colorIndex,text});
}

export function appendRoomMessage(room,member,data) {
  const chat=channel(room,member,data);
  const text=typeof data.text==="string" ? data.text.trim() : "";
  if(!text || text.length>messageLimit)throw new TableError(400,"메시지는 1~500자로 입력해 주세요.");
  append(room,{id:data.actionId,senderId:member.id,nickname:member.nickname,
    ...(Number.isInteger(member.colorIndex)?{colorIndex:member.colorIndex}:{}),
    isReader:member.id===room.members[0].id,text},chat?.members);
  return true;
}
