import { chatOutbox } from "./chat-outbox.js";
import { actionId, guestRequest, roomApi } from "./profile.js";
import { createChatWindow, placeChat } from "./chat-window.js";
import { showTyping, trackTyping } from "./chat-typing.js";

const clock = new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit" });
let panel = null, chatWindow = null;
export function prepareRoomChat(notify){
  chatWindow=createChatWindow(notify);
  window.addEventListener("rahm-chat",({detail})=>{
    if(panel && detail?.id===panel.roomId && detail.member===panel.me)panel.receive(detail.chat);
  });
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function messageNode(message) {
  const row = element("li", "chat-message");
  if(message.boundary){
    row.classList.add("chat-boundary");
    row.append(element("span",message.private?"chat-private":"",message.text));
    return {row};
  }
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
  meta.append(name);
  if(message.private){
    row.classList.add("chat-restricted");
    meta.append(element("span","chat-private","비공개"));
  }
  meta.append(time);
  row.append(meta, element("p", "chat-message-text", message.text));
  return { row, name, time };
}

function mount(root, room, acceptRoom) {
  root.hidden = false;
  const header = element("header", "chat-header");
  const tabs = element("div", "chat-tabs");
  const audience=element("strong","chat-target");
  audience.setAttribute("aria-live","polite");
  tabs.append(audience);
  const guide = element("button","chat-macro","안내 매크로");
  guide.setAttribute("aria-expanded","false");
  guide.type="button";

  const typing = element("span", "chat-typing");
  typing.setAttribute("role", "status");
  header.append(tabs, typing);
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

  const pageRow=element("li","chat-page"),more=element("button","quiet","이전 대화");
  more.type="button";pageRow.append(more);pageRow.hidden=true;log.append(pageRow);
  const confirmed=new Map(),nodes=new Map();
  const keyFor=m=>(m.senderId||"system")+"/"+m.id;
  let current=room,composing=false,following=true,older=false,loading=false;
  let activity=[],updatedAt=0,clearTyping,warningTimer,disposed=false;
  let lastSnapshot,historyVersion=0,firstIncluded=0;
  let previousThread,previousPrivate,shownFailure;
  const privateChat=()=>Boolean(current.readingChat && (current.active?.privateField || !current.chatVersion));
  function scope(){
    const id=current.readingChat?.id || "";
    const target=privateChat()?{channel:"reading",threadId:id}:{channel:"waiting"};
    return current.chatVersion ? {...target,audienceId:id,instant:true} : target;
  }
  const tracker=trackTyping(room.id,input,scope);
  const updateButton=()=>{send.disabled=input.disabled || !input.value.trim()};
  const outbox=chatOutbox({
    send:async payload=>{
      try{return await guestRequest(roomApi(room.id)+"/chat",payload)}
      catch(error){
        if(!disposed&&error.room)state.acceptRoom(error.room);
        throw error;
      }
    },
    changed:force=>{if(force)following=true;paint()},
    delivered:reply=>{
      if(disposed)return;
      if(reply.room)state.acceptRoom(reply.room);
      if(reply.chat)receive(reply.chat);
      else paint();
    }
  });
  function paintTyping(){
    clearTyping?.();
    const elapsed=performance.now()-updatedAt;
    const live=activity.filter(a=>!a.threadId || a.threadId===current.readingChat?.id)
      .map(a=>({...a,remainingMs:a.remainingMs-elapsed}));
    clearTyping=showTyping(typing,current,live);
  }
  function merge(messages) {
    let changed=false;
    for(const message of messages){
      if(message.senderId===room.me.id)changed=outbox.confirm(message.id)||changed;
      const key=keyFor(message);
      if(confirmed.has(key))continue;
      confirmed.set(key,message);changed=true;
    }
    return changed;
  }
  function receive(message) {
    if(disposed || !message?.id || !Number.isSafeInteger(message.seq))return;
    if(message.seq<firstIncluded){
      if(message.senderId===room.me.id && outbox.confirm(message.id))paint();
      return;
    }
    if(merge([message]))paint();
    activity=activity.filter(m=>m.id!==message.senderId);
    paintTyping();
  }
  function paint(){
    if(disposed)return;
    let ordered=Array.from(confirmed.values()).sort((a,b)=>
      a.seq!=null && b.seq!=null ? a.seq-b.seq : Date.parse(a.sentAt)-Date.parse(b.sentAt));
    // Keep the live DOM bounded. Older pages stay available in the reader's room.
    if(following && !loading && current.chatVersion && ordered.length>100){
      for(const message of ordered.splice(0,ordered.length-100))confirmed.delete(keyFor(message));
      firstIncluded=ordered[0].seq;older=true;
    }
    pageRow.hidden=!older;
    const pending=outbox.pending;
    const tracked=new Set();
    let previous=pageRow;
    function place(message,status){
      const key=keyFor(message);
      tracked.add(key);
      let item=nodes.get(key);
      if(!item){
        item=messageNode(message);nodes.set(key,item);
        if(item.name&&!message.isReader){
          const index=message.colorIndex;
          item.name.style.color=Number.isInteger(index)&&index>=0&&index<8
            ? "var(--participant-"+index+")":state.memberColor?.(message.senderId)||"var(--muted)";
        }
      }
      if(item.time && item.status!==status){
        item.status=status;
        item.time.textContent=status || clock.format(new Date(message.sentAt));
        item.time.dateTime=message.sentAt;
        item.row.classList.toggle("chat-pending",!!status);
        item.row.classList.toggle("chat-failed",status==="전송 실패");
      }
      if(previous.nextSibling!==item.row)log.insertBefore(item.row,previous.nextSibling);
      previous=item.row;
    }
    for(const message of ordered)place(message,"");
    for(const entry of pending)place(entry.row,entry.failed?"전송 실패":entry.attempts?"재전송 중":"전송 중");
    for(const [key,item] of nodes)if(!tracked.has(key)){item.row.remove();nodes.delete(key)}
    shownFailure=pending.find(item=>item.failed);
    error.hidden=!shownFailure;
    if(shownFailure){
      retry.hidden=!!shownFailure.stale;
      problem.textContent=(shownFailure.stale?"전송 대상이 바뀌었습니다. ":"전송 실패  ")+shownFailure.row.text;
      problem.title=problem.textContent;
    }
    const latest=pending.at(-1)?.row || ordered.at(-1);
    empty.hidden=!!latest;log.hidden=!latest;
    empty.textContent=latest?(latest.private?"[비공개] ":"")+(latest.nickname?"["+latest.nickname+"] ":"")+latest.text:"메시지가 없습니다.";
    empty.className="chat-empty"+(latest?" chat-latest":"");
    if(following)log.scrollTop=log.scrollHeight;
  }
  function warn(text){
    feedback.textContent=text;
    clearTimeout(warningTimer);
    warningTimer=setTimeout(()=>{if(feedback.textContent===text)feedback.textContent=""},5000);
  }
  async function earlier(fill=false){
    if(!older||loading||disposed)return;
    const first=Array.from(confirmed.values()).reduce((a,b)=>a.seq<b.seq?a:b);
    const version=historyVersion;
    loading=true;more.disabled=true;
    try{
      const result=await guestRequest(roomApi(room.id)+"/history",{before:first.seq});
      if(disposed||version!==historyVersion)return;
      const top=log.scrollTop,height=log.scrollHeight;
      if(!fill)following=false;
      const {messages,older:hasMore}=result.history;
      firstIncluded=messages[0]?.seq??first.seq;
      merge(messages);older=hasMore;
      loading=false;
      paint();
      if(!following)log.scrollTop=top+log.scrollHeight-height;
    }catch{if(!disposed&&version===historyVersion)warn("이전 대화를 불러오지 못했습니다.")}
    finally{if(version===historyVersion){more.disabled=false;loading=false}}
  }
  more.onclick=()=>earlier();
  log.addEventListener("scroll",()=>{
    if(!log.clientHeight)return;
    following=log.scrollHeight-log.scrollTop-log.clientHeight<28;
    if(!following && log.scrollTop<12 && older)void earlier();
  });
  const resize=new ResizeObserver(()=>{
    if(following && log.clientHeight)log.scrollTop=log.scrollHeight;
  });
  resize.observe(log);

  function update(next){
    const thread=next.readingChat?.id||"";
    const restricted=Boolean(next.readingChat && (next.active?.privateField || !next.chatVersion));
    const blocked=!!(next.active?.privateField && next.me.isReader && !next.readingChat);
    if(previousThread!==undefined &&
       (previousThread!==thread || previousPrivate!==restricted || input.disabled!==blocked)){
      tracker.cancel();guide.closeMacros?.();activity=[];
      // Never reuse a private draft, failed send, IME composition or scheduled
      // retry for a new audience. A committed reply retains its original scope.
      const cancelled=outbox.scopeChanged();
      const discardDraft=previousPrivate || restricted || blocked;
      if(cancelled || (discardDraft && input.value))warn("전송 대상이 바뀌어 작성 중인 메시지를 취소했습니다.");
      if(discardDraft){
        if(composing)input.blur();
        input.value="";composing=false;
      }
    }
    previousThread=thread;previousPrivate=restricted;current=next;
    const others=next.members.filter(m=>!m.isReader&&next.readingChat?.members.includes(m.id));
    const names=["리더",...others.map(m=>m.nickname)].join(", ");
    const label=blocked?"참여자 대기 중":restricted?
      (others.length===1?"비공개 / "+(next.me.isReader?others[0].nickname:"리더"):"비공개 / "+(others.length+1)+"명"):"방 전체";
    audience.textContent=label;
    audience.title=restricted?names:label;
    audience.classList.toggle("chat-private",restricted || blocked);
    input.disabled=blocked;
    input.placeholder=blocked?"참여자가 없습니다.":restricted?"참여자에게만 보내기":"모두에게 메시지";
    input.setAttribute("aria-label",input.placeholder+" (최대 500자)");
    updateButton();
    guide.hidden=!next.me.isReader;
    guide.dataset.mode=thread?"insert":"edit";
    guide.textContent=thread?"매크로 삽입":"매크로 편집";
    guide.title=thread?"채팅에 넣을 문구 선택":"안내 매크로 편집";
    const recent=next.messages || [];
    // Pushes can be sparse in a full room. A single overlapping push does
    // not prove that every message since the last snapshot was received.
    // Re-anchor at a complete page and immediately fetch its predecessor.
    const gap=next.older && lastSnapshot!==undefined && recent.length &&
      recent[0].seq>lastSnapshot+1;
    if(gap){
      historyVersion++;loading=false;more.disabled=false;
      firstIncluded=recent[0].seq;
      for(const [key,line] of confirmed)if(line.seq<firstIncluded)confirmed.delete(key);
      older=true;following=true;
    }else if(!confirmed.size){
      older=!!next.older;firstIncluded=recent[0]?.seq||0;
    }
    if(next.chatVersion)lastSnapshot=recent.at(-1)?.seq??0;
    merge(recent);
    if(!next.chatVersion)merge((next.readingChat?.messages||[]).map(m=>({...m,private:true})));
    paint();paintTyping();
    if(gap)void earlier(true);
  }
  const state={roomId:room.id,me:room.me.id,acceptRoom,update,receive,
    setActivity(list){activity=list;updatedAt=performance.now();paintTyping()},
    dispose(){disposed=true;guide.closeMacros?.();tracker.dispose();resize.disconnect();
      outbox.dispose();clearTyping?.();clearTimeout(warningTimer)}
  };
  input.addEventListener("input",()=>{feedback.textContent="";updateButton()});
  input.addEventListener("compositionstart",()=>{composing=true});
  input.addEventListener("compositionend",()=>{composing=false;updateButton()});
  input.addEventListener("keydown",event=>{
    if(event.key!=="Enter"||event.shiftKey||composing||event.isComposing||event.keyCode===229)return;
    event.preventDefault();
    if(!event.repeat&&!send.disabled)form.requestSubmit();
  });
  retry.onclick=()=>{if(shownFailure)outbox.retry(shownFailure);input.focus({preventScroll:true})};
  discard.onclick=()=>{if(shownFailure)outbox.discard(shownFailure);input.focus({preventScroll:true})};
  form.addEventListener("submit",event=>{
    event.preventDefault();
    const text=input.value.trim();
    if(!text||composing||input.disabled)return;
    const id=actionId();
    const payload={text,actionId:id,...scope()};
    const me=current.me;
    input.value="";updateButton();tracker.cancel();input.focus({preventScroll:true});
    outbox.submit(payload,{text,id,senderId:me.id,nickname:me.nickname,isReader:me.isReader,
      colorIndex:me.colorIndex,private:privateChat(),sentAt:new Date().toISOString()});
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
