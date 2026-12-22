import { actionId, guestRequest, roomApi } from "./profile.js";
import { createChatWindow, placeChat } from "./chat-window.js";
import { showTyping, trackTyping } from "./chat-typing.js";

const clock = new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit" });
let panel = null, chatWindow = null;
export function prepareRoomChat(notify){
  chatWindow=createChatWindow(notify);
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function messageNode(message) {
  const row = element("li", "chat-message");
  const meta = element("div", "chat-message-meta");
  const name = element("span", message.isReader ? "chat-name chat-reader" : "chat-name",
    message.isReader ? "[리더] " + message.nickname : message.nickname);
  const time = element("time", "chat-time", clock.format(new Date(message.sentAt)));
  time.dateTime = message.sentAt;
  if(message.system){
    row.classList.add("chat-event");
    row.append(name,element("span","chat-event-action",message.text),time);
    return {row,name};
  }
  meta.append(name, time);
  row.append(meta, element("p", "chat-message-text", message.text));
  return { row, name };
}

function mount(root, room, acceptRoom) {
  root.hidden = false;
  const header = element("header", "chat-header");
  const tabs = element("div", "chat-tabs");
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "채팅방 선택");
  const channels = {};
  for (const [key, name] of [["reading","리딩"],["waiting","대기실"]]) {
    const button = element("button", "chat-tab", name);
    button.type = "button";
    const badge = element("span","chat-unread");
    badge.hidden = true;
    button.append(badge);
    tabs.append(button);
    channels[key] = {button,badge,name,unread:0,seen:null,draft:"",scroll:0,following:true};
  }
  const guide = element("button","chat-macro","안내 매크로");
  guide.setAttribute("aria-expanded","false");
  guide.type="button";
  
  const audience = element("div", "chat-audience");
  const typing = element("span", "chat-typing");
  typing.setAttribute("role", "status");
  header.append(tabs, typing, audience);
  const empty = element("p", "chat-empty", "메시지가 없습니다.");
  const log = element("ol", "chat-log");
  log.setAttribute("role", "log");
  log.setAttribute("aria-relevant", "additions");
  log.tabIndex = 0;
  const form = element("form", "chat-form");
  const input = element("textarea", "chat-draft");
  input.rows = 2;
  input.maxLength = 500;
  input.enterKeyHint = "send";
  const send = element("button", "primary", "보내기");
  send.type = "submit";
  send.title="보내기 (Enter)";send.setAttribute("aria-label","보내기");
  input.title="Enter로 보내기, Shift + Enter로 줄바꿈";
  const pop=element("button","chat-detach","새 창");
  pop.type="button";pop.title="채팅을 새 창으로 열기";pop.setAttribute("aria-label",pop.title);
  pop.onclick=()=>chatWindow?.open();
  const hint=element("span","chat-key","Shift + Enter 줄바꿈");
  const feedback=element("div","macro-feedback");
  feedback.setAttribute("role","status");
  send.disabled = true;
  const error = element("div", "chat-error");
  error.setAttribute("role", "status");
  error.hidden = true;
  const problem = element("span", "chat-problem");
  const retry = element("button", "outline", "다시 보내기");
  const discard = element("button", "quiet", "전송 취소");
  retry.type = discard.type = "button";
  error.append(problem, retry, discard);
  tabs.append(pop);
  form.append(input, send, hint);
  root.replaceChildren(header, empty, log, error, guide, form, feedback);

  let current = room, tab = room.readingChat ? "reading" : "waiting";
  let thread = room.readingChat?.id;
  let composing = false;
  let activity = [], updatedAt = 0;
  const scope = () => tab === "reading" ? {channel:"reading", threadId:thread} : {channel:"waiting"};
  const tracker = trackTyping(room.id, input, scope);
  const nodes = new Map();
  const outbox = [];
  let inFlight = null, failed = null;
  const updateButton = () => { send.disabled = !input.value.trim(); };
  const atBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 28;
  log.addEventListener("scroll", () => {
    if (log.clientHeight) channels[tab].following = atBottom();
  });
  const resize = new ResizeObserver(() => {
    if (channels[tab].following && log.clientHeight) log.scrollTop = log.scrollHeight;
  });
  resize.observe(log);
  function paintTyping() {
    state.clearTyping?.();
    const elapsed = performance.now() - updatedAt;
    const target = tab === "reading" ? thread : undefined;
    const live = activity.filter(a => a.threadId === target)
      .map(a => ({...a,remainingMs:a.remainingMs-elapsed}));
    state.clearTyping = showTyping(typing,current,live);
  }
  function changeTab(key, reset = false) {
    if (!reset && (key === tab || (key === "reading" && !thread))) return;
    if (reset && tab === "reading") tracker.cancel();
    else tracker.stop();
    feedback.textContent="";
    channels[tab].draft = input.value;
    channels[tab].scroll = log.scrollTop;
    if (reset) Object.assign(channels.reading,{unread:0,seen:null,draft:"",scroll:0,following:true});
    guide.closeMacros?.();
    tab = key;
    input.value = channels[key].draft;
    composing = false;
    updateButton();
    log.replaceChildren();
    nodes.clear();
    paintTyping();
  }
  function update(next, memberColor) {
    const nextId = next.readingChat?.id;
    if (thread !== nextId) {
      // Never forward a previous reading's drafts, failed sends or typing
      // to the waiting room or to a new group of participants.
      // Opening a detached chat focuses the empty box. Only a real draft or
      // in-progress IME composition should keep the reader in the public channel.
      const nextTab = nextId && !(tab === "waiting" && (input.value || composing))
        ? "reading" : "waiting";
      changeTab(nextTab, true);
      thread = nextId;
      activity = [];
      if (failed?.channel === "reading") { failed = null; error.hidden = true; }
      for (let i=outbox.length-1; i>=0; i--) {
        if (outbox[i].channel === "reading") outbox.splice(i,1);
      }
      if (outbox.length && !inFlight && !failed) flush();
    }
    current = next;
    const isReading = tab === "reading";
    guide.hidden = !next.me.isReader || !isReading || !next.readingChat;
    const insert=isReading && !!next.readingChat;
    guide.setAttribute("data-mode",insert?"insert":"edit");
    const labelMacro=insert?"매크로 삽입":"매크로 편집";
    if(guide.textContent!==labelMacro)guide.textContent=labelMacro;
    guide.title=insert?"리딩 채팅에 넣을 문구 선택":"안내 매크로 편집";
    const members = next.members.filter(m => next.readingChat?.members.includes(m.id));
    const others = members.filter(m => m.id !== next.me.id);
    const recipient = others.length === 1 ? others[0].nickname : "리딩 참여자";
    const label = isReading ? (members.length === 2 ?
      "리더와 " + (members.find(m=>!m.isReader)?.nickname || "질문자") + "만" : "리더와 참여자 " + (members.length-1) + "명만")
      : next.offlineGuestIds?.length ? "방 전체" : "방 전체 " + next.members.length + "명";
    const context = isReading ? members.map(m => m.nickname).join(", ") : label;
    if (audience.textContent !== label) audience.textContent = label;
    audience.title = context;
    audience.setAttribute("aria-label", context);
    audience.className = "chat-audience" + (isReading ? " chat-private" : "");
    input.placeholder = isReading ? recipient + "에게 메시지" : "모두에게 메시지";
    input.setAttribute("aria-label", input.placeholder + " (최대 500자)");
    const messages = {waiting:next.messages || [],reading:next.readingChat?.messages || []};
    const keyFor = m => m.senderId + "/" + m.id;
    for (const [key, channel] of Object.entries(channels)) {
      const {button,badge,name} = channel;
      const list = messages[key];
      const selected = key === tab;
      button.hidden = key === "reading" && !nextId;
      button.setAttribute("aria-pressed",String(selected));
      if (selected) channel.unread = 0;
      else if (channel.seen !== null && list.length) {
        const since = list.findIndex(m => keyFor(m) === channel.seen);
        channel.unread += list.slice(since+1).filter(m=>m.senderId !== next.me.id).length;
      }
      channel.seen = list.length ? keyFor(list.at(-1)) : "";
      badge.hidden = channel.unread === 0;
      const count = channel.unread > 99 ? "99+" : String(channel.unread);
      if (badge.textContent !== count) badge.textContent = count;
      button.setAttribute("aria-label",name+(channel.unread?" 읽지 않은 메시지 "+count+"개":""));
    }
    log.setAttribute("aria-label",channels[tab].name + " 채팅 메시지");
    const activeKeys = new Set();
    for (const message of messages[tab]) {
      const key = keyFor(message);
      activeKeys.add(key);
      let item = nodes.get(key);
      if (!item) {
        item = messageNode(message);
        nodes.set(key,item);
        log.append(item.row);
      }
      const index = message.colorIndex;
      const color = message.isReader ? "" : Number.isInteger(index) && index >= 0 && index < 8
        ? "var(--participant-" + index + ")" : memberColor(message.senderId) || "var(--muted)";
      if (item.color !== color) {
        item.name.style.color = color;
        item.color = color;
      }
    }
    for (const [key, item] of nodes) {
      if (activeKeys.has(key)) continue;
      item.row.remove();
      nodes.delete(key);
    }
    empty.hidden = messages[tab].length > 0;
    log.hidden = !empty.hidden;
    if (channels[tab].following) log.scrollTop = log.scrollHeight;
    const latest = messages[tab].at(-1);
    empty.textContent = latest ? "[" + latest.nickname + "] " + latest.text : "메시지가 없습니다.";
    empty.className = "chat-empty" + (latest ? " chat-latest" : "");
    paintTyping();
  }
  const state = {roomId:room.id, me:room.me.id, acceptRoom, update,
    setActivity(list) { activity = list; updatedAt = performance.now(); paintTyping(); },
    dispose() { guide.closeMacros?.(); tracker.dispose(); resize.disconnect(); state.clearTyping?.(); } };
  for (const [key, channel] of Object.entries(channels)) {
    channel.button.addEventListener("click", () => {
      changeTab(key);
      update(current, state.memberColor);
      if (!channels[key].following) log.scrollTop = channels[key].scroll;
      input.focus({preventScroll:true});
    });
  }
  input.addEventListener("input", ()=>{feedback.textContent="";updateButton();});
  guide.addEventListener("click",()=>{feedback.textContent="";});
  input.addEventListener("compositionstart", () => { composing = true; });
  input.addEventListener("compositionend", () => { composing = false; updateButton(); });
  input.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.shiftKey || composing || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (!event.repeat && !send.disabled) form.requestSubmit();
  });
  function showFailure() {
    const waiting = outbox.length > 1 ? " (" + (outbox.length - 1) + "건 대기)" : "";
    problem.textContent = channels[failed.channel].name + " 전송 실패" + waiting + "  " + failed.text;
    problem.title = problem.textContent;
    error.hidden = false;
  }
  // Snapshot the audience before clearing the input. A late response cannot
  // overwrite a new draft, send to another tab, or advance another queue item.
  async function flush() {
    if (inFlight || !outbox.length || panel !== state) return;
    if (failed) return showFailure();
    while (outbox.length && panel === state && !failed) {
      const sent = inFlight = outbox[0];
      try {
        const reply = await guestRequest(roomApi(state.roomId) + "/chat", sent);
        if (panel !== state) return;
        state.acceptRoom(reply.room);
        if (outbox[0] === sent) outbox.shift();
        if (sent.channel === tab && sent.threadId === scope().threadId) {
          channels[tab].following = true;
          log.scrollTop = log.scrollHeight;
        }
      } catch (failure) {
        if (panel !== state) return;
        if (failure.room) state.acceptRoom(failure.room);
        if (outbox[0] === sent) { failed = sent; showFailure(); }
      } finally { inFlight = null; }
    }
  }
  function resume(cancel) {
    if (!failed) return;
    if (cancel) outbox.shift();
    failed = null;
    error.hidden = true;
    input.focus({preventScroll:true});
    flush();
  }
  retry.addEventListener("click", () => resume(false));
  discard.addEventListener("click", () => resume(true));
  form.addEventListener("submit", event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || composing) return;
    outbox.push({ text, actionId:actionId(), ...scope() });
    input.value = channels[tab].draft = "";
    updateButton();
    tracker.stop();
    input.focus({preventScroll:true});
    flush();
  });
  return state;
}

export function refreshTyping(room, activity) {
  if (panel?.roomId !== room.id || panel.me !== room.me.id) return;
  panel.setActivity(activity);
}

export function renderRoomChat(room, acceptRoom, memberColor) {
  const root = chatWindow?.root || document.getElementById("room-chat");
  if (!root) return;
  if (!room?.joined) {
    chatWindow?.close();
    panel?.dispose();
    root.hidden = true;
    root.replaceChildren();
    panel = null;
    return;
  }
  // Keep the same log, draft, focus and outbox across question changes.
  if(chatWindow)chatWindow.update(room.active);
  else placeChat(root,room.active);
  if (!panel || panel.roomId !== room.id || panel.me !== room.me.id) {
    panel?.dispose();
    panel = mount(root, room, acceptRoom);
  }
  panel.acceptRoom = acceptRoom;
  panel.memberColor = memberColor;
  panel.update(room, memberColor);
}
