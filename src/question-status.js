const editable = "리딩 시작 전까지 질문을 수정할 수 있습니다.";
const chatOnly = "카드 조작 불가 / 리딩 채팅 가능";

export function leaveMessage(room) {
  if (room.active?.memberId !== room.me.id) {
    const queued = room.queue.some(entry => entry.memberId === room.me.id);
    const messages = [];
    if (queued) messages.push("방을 나가면 대기 명단에서 내 질문이 삭제됩니다.");
    if (room.readingChat) {
      messages.push("방을 나가도 나머지 참여자는 리딩을 계속할 수 있습니다.");
      if (room.readingChat.messages.length) messages.push("이전 리딩 채팅은 사라집니다.");
    }
    return messages.join(" ") || "다시 입장하려면 유효한 초대 링크가 필요합니다.";
  }
  return room.table.spread?.startsWith("group-")
    ? "방을 나가도 나머지 참여자는 리딩을 계속할 수 있습니다."
    : "방을 나가면 리더만 카드와 메모를 보고 저장할 수 있습니다.";
}

export function showQuestionStatus(room, own, updateText) {
  const {me,active,table} = room;
  const pending = me.isReader ? room.queue[0] : own;
  const preparation = active?.privateField
    ? "리딩 준비 중 / 참여자만 열람 가능"
    : "리딩 준비 중 / 대기자 열람 및 저장 가능";
  const watching = active && !active.readerOnly && !me.isReader && !room.readingChat;
  const scope = active?.privateField ? "필드 공개 (참여자만)" :
    active?.memosPublic ? "카드와 메모 공개 중" : "카드만 공개 중";
  const badge = document.getElementById("visibility-badge");
  badge.hidden = me.isReader || !active || watching;
  updateText("visibility-badge",badge.hidden ? "" : scope);

  function show(caption, title, detail = "") {
    document.getElementById("round-caption").hidden = !caption;
    document.getElementById("role-line").classList.toggle("chat-only",detail === chatOnly);
    updateText("round-caption",caption);
    updateText("pinned",title);
    updateText("role-line",detail);
  }

  if (room.privateReading) {
    show("대기실","비공개 리딩 중",own ? editable : "질문을 등록하고 대기실에서 대화할 수 있어요.");
  } else if (watching) {
    show("관전 중",scope,own ? editable : "");
  } else if (active && !active.readerOnly) {
    const status = active.pendingSave ? "질문자 퇴장 (리더만 열람 가능)" :
      table?.locked ? "필드 잠금 중 (카드 선택 및 확대 가능)" :
      me.canEdit ? "카드를 함께 뽑고 옮길 수 있어요." :
      room.readingChat && active.memberId === me.id ? chatOnly : own ? editable : "";
    show(active.nickname+"의 질문",active.question,status);
  } else if (pending) {
    const caption = !active?.readerOnly ? "질문 접수" : me.isReader ? preparation : "질문 접수 (리더 준비 중)";
    show(caption,pending.question,
      me.isReader ? pending.nickname+"의 질문 (리딩 시작 대기)" : editable);
  } else if (active?.readerOnly) {
    const group = table?.participants || [];
    if (group.length) {
      show("참여자 "+group.length+"명","다인 리딩",group[0].nickname+(group.length>1 ? " 외 "+(group.length-1)+"명" : ""));
    } else {
      show("",preparation,me.isReader ? "" : "질문을 등록하면 대기 명단에 올라가요.");
    }
  } else {
    show("","리딩 대기",me.isReader && room.members.length===1 ? "방 관리에서 게스트를 초대하세요." : "");
  }
}
