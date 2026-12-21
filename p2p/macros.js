// Reader phrases belong to this browser and nickname. Only a submitted message
// travels to the reading group. The templates themselves never leave the device.
const key = nickname => JSON.stringify(["p2p.rahmtarot.macros.v1", nickname.normalize("NFC")]);
// A saved empty array stays empty.
const examples = [
  ["예시 · 카드 리딩 시작", "{n}번 카드 리딩 시작해 볼게요."],
  ["예시 · 질문 확인", "궁금하거나 더 이야기하고 싶은 부분이 있으신가요?"]
];
export function loadMacros(nickname) {
  try {
    const rows=JSON.parse(localStorage.getItem(key(nickname)));
    if (Array.isArray(rows) && rows.every(m=>typeof m?.title==="string" && typeof m.text==="string"))return rows;
  } catch {}
  return examples.map(([title,text])=>({title,text}));
}
export function saveMacros(nickname,rows) {
  if(!rows.every(m=>m.title.trim() && m.text.trim() && m.text.length<=500))return false;
  try {localStorage.setItem(key(nickname),JSON.stringify(rows));return true;} catch{return false;}
}
export function expandMacro(template,room,card){
  const board=room.table;
  const preset=board?.spreads.find(p=>p.id===board.spread);
  const main=card?.parent ? board.cards.find(c=>c.number===card.parent) : card;
  const values={
    n:card?.displayNumber??card?.number,카드명:card?.name,자리:board?.slots[main?.slot]?.name,
    질문자:room.active?.nickname,배열:preset?.name,장수:preset?.count,
    자리순서:preset && board.slots.slice(0,preset.count).map(s=>s.name).join(" → ")
  };
  const text=template.replace(/\{(n|카드명|자리|질문자|배열|장수|자리순서)\}|[nN](?=번)/g,(_,token)=>{
    const name=token||"n";
    if(values[name]==null || values[name]===""){
      if(name==="질문자")throw new Error("현재 질문자가 없어요.");
      if(["장수","배열","자리순서"].includes(name))throw new Error("스프레드를 먼저 선택해 주세요.");
      throw new Error(name==="자리"?"자리에 놓인 카드를 선택해 주세요.":"필드에서 카드를 먼저 선택해 주세요.");
    }
    return String(values[name]);
  });
  return text.trim();
}
const el=(tag,text="")=>{const node=document.createElement(tag);node.textContent=text;return node;};
function button(text,fn,style="outline"){
  const b=el("button",text);b.type="button";b.className=style;b.onclick=fn;return b;
}
// A reader can edit the same profile from the lobby or a second window.
function unchanged(nickname,rows){
  return JSON.stringify(loadMacros(nickname))===JSON.stringify(rows);
}
function deleteControl(onConfirm) {
  const group=el("div");
  group.className="macro-delete";
  const ask=button("삭제",()=>{setConfirm(true);cancel.focus();},"macro-remove");
  const cancel=button("취소",()=>{setConfirm(false);ask.focus();},"quiet");
  const confirm=button("삭제 확인",()=>{setConfirm(false);onConfirm();},"macro-remove");
  function setConfirm(active){
    ask.hidden=active;
    confirm.hidden=cancel.hidden=!active;
  }
  group.append(ask,cancel,confirm);
  group.resetFor=title=>{
    setConfirm(false);
    ask.setAttribute("aria-label",title+" 삭제");
    confirm.setAttribute("aria-label",title+" 삭제 확인");
  };
  group.resetFor("");
  return group;
}
export function manageMacros({current,modal,legacy,host=document}){
  const me=current()?.me;
  if(!me?.isReader)return;
  if(host!==document)return openMacroSettings({host,nickname:me.nickname});
  editMacros({nickname:me.nickname,modal,legacy,dialog:document.getElementById("dialog")});
}

// The lobby and detached chat share the room editor and its nickname-specific storage.
export function openMacroSettings({host=document,nickname="",selectProfile}){
  const dialog=host.createElement("dialog");
  dialog.className="macro-dialog";dialog.setAttribute("aria-labelledby","macro-dialog-title");
  const head=el("div"),title=el("h2"),content=el("div");
  head.className="dialog-heading";title.id="macro-dialog-title";
  const dismiss=button("×",()=>dialog.close(),"macro-dismiss");
  dismiss.setAttribute("aria-label","창 닫기");head.append(title,dismiss);
  dialog.append(head,content);host.body.append(dialog);
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});
  function modal(text,box){
    title.textContent=text;content.replaceChildren(box);
    if(!dialog.open)dialog.showModal();
  }
  function pick(){
    const form=el("form"),label=el("label","리더 닉네임"),field=el("input");
    form.className="guide-editor macro-editor";
    field.value=nickname;field.required=true;field.maxLength=22;field.autocomplete="nickname";
    field.placeholder="방을 만들 때 사용할 닉네임";
    label.append(field);
    const next=button("매크로 편집",null,"primary");next.type="submit";
    form.append(label,el("p","같은 브라우저에서 이 닉네임으로 방을 만들면 저장한 문구를 사용할 수 있어요."),next);
    form.onsubmit=event=>{
      event.preventDefault();
      const name=field.value.trim().normalize("NFC");
      if(!name){field.focus();return}
      nickname=name;selectProfile?.(name);show();
    };
    modal("안내 매크로",form);field.focus();field.select();
  }
  function show(){
    editMacros({nickname,dialog,modal,changeName:selectProfile?pick:null});
  }
  if(nickname)show();else pick();
}

function editMacros({nickname,modal,legacy,dialog,changeName}){
  const rows=loadMacros(nickname), box=el("div"), select=el("select"), title=el("input"), body=el("textarea");
  box.className="guide-editor macro-editor";
  const status=el("p"),actions=el("div");
  status.setAttribute("role","status"); actions.className="modal-actions";
  select.setAttribute("aria-label","등록한 매크로");
  title.setAttribute("aria-label","매크로 이름"); title.placeholder="매크로 이름";
  body.setAttribute("aria-label","매크로 내용");body.rows=5;body.maxLength=500;
  body.placeholder="예) {n}번 카드 리딩 시작해 볼게요.";
  let index=0;
  const drafts=new Map();
  function show(i){
    index=i;select.value=String(i);
    const item=drafts.get(i)||rows[i];
    title.value=item?.title||"";body.value=item?.text||"";
    remove.hidden=!rows[i];remove.resetFor(rows[i]?.title||"");status.textContent="";
  }
  function options(i){
    select.replaceChildren(...rows.map((r,j)=>new Option(r.title,j)),new Option("＋ 새 매크로",rows.length));
    show(i);
  }
  select.onchange=()=>{drafts.set(index,{title:title.value,text:body.value});show(Number(select.value));};
  const remove=deleteControl(()=>{
    if(!rows[index])return;
    if(!unchanged(nickname,rows)){status.textContent="다른 창에서 매크로가 바뀌었어요. 편집 창을 다시 열어 주세요.";return;}
    const next=rows.filter((_,i)=>i!==index);
    if(!saveMacros(nickname,next)){status.textContent="브라우저에 저장할 수 없어요.";return;}
    rows.splice(index,1);
    for(let j=index;j<=rows.length;j++){
      if(drafts.has(j+1))drafts.set(j,drafts.get(j+1));else drafts.delete(j);
    }
    drafts.delete(rows.length+1);
    options(Math.min(index,Math.max(0,rows.length-1)));status.textContent="매크로를 삭제했어요.";
    select.focus();
  });
  const save=button("저장",()=>{
    const item={title:title.value.trim(),text:body.value.trim()};
    if(!item.title||!item.text){status.textContent="이름과 내용을 모두 입력해 주세요.";return;}
    if(!unchanged(nickname,rows)){status.textContent="다른 창에서 매크로가 바뀌었어요. 편집 창을 다시 열어 주세요.";return;}
    const next=rows.slice();next[index]=item;
    if(!saveMacros(nickname,next)){status.textContent="브라우저에 저장할 수 없어요.";return;}
    rows[index]=item;drafts.delete(index);options(index);status.textContent="매크로를 저장했어요.";
  },"primary");
  const add=button("새 매크로",()=>{select.value=String(rows.length);select.onchange();title.focus();});
  const bar=el("div");bar.className="macro-select";bar.append(select,remove);
  actions.append(add,button("닫기",()=>dialog.close()),save);
  const profile=el("div");profile.className="macro-profile";
  profile.append(el("span",nickname+" · 이 브라우저에 저장"));
  if(changeName)profile.append(button("닉네임 변경",changeName,"quiet"));
  box.append(profile,bar,title,body,el("p","{n}은 선택한 카드 번호로 바뀝니다. {카드명} {자리} {질문자} {배열} {장수} {자리순서}도 쓸 수 있어요."),status,actions);
  if(legacy)box.append(button("기존 공통·배열별 안내문 관리",legacy,"quiet"));
  options(0);modal("안내 매크로 편집",box);
}
export function showMacros({current,selectedCard,trigger,manage,notify}){
  const room=current(),thread=room?.readingChat?.id;
  if(!room?.me.isReader || !thread || trigger.hidden)return;
  if(trigger.closeMacros){trigger.closeMacros();return;}
  const root=trigger.closest("#room-chat"),input=root.querySelector(".chat-draft");
  const owner=trigger.ownerDocument||document;
  const menu=el("div"),list=el("div"),head=el("div");
  menu.className="macro-menu";list.className="macro-options";head.className="macro-heading";
  function close(){
    menu.remove();trigger.setAttribute("aria-expanded","false");delete trigger.closeMacros;
    owner.removeEventListener("pointerdown",outside,true);
    owner.removeEventListener("keydown",escape,true);
    owner.removeEventListener("focusin",outside,true);
  }
  function outside(e){if(!menu.contains(e.target)&&!trigger.contains(e.target))close();}
  function escape(e){if(e.key==="Escape"){e.preventDefault();e.stopPropagation();close();trigger.focus();}}
  const card=selectedCard();
  head.append(el("strong",card?(card.displayNumber??card.number)+"번 · "+card.name:"매크로"),button("편집",()=>{close();manage(owner);}));
  const items=loadMacros(room.me.nickname);
  if(!items.length)list.append(el("p","편집에서 매크로를 등록하세요."));
  for(const m of items){
    const row=el("div");row.className="macro-row";
    const b=button(m.title,()=>{
      const live=current();
      if(!live?.me.isReader || live.readingChat?.id!==thread || trigger.hidden || !input.isConnected ||
         live.table?.fieldId!==room.table?.fieldId || live.table?.spread!==room.table?.spread){
        close();notify("리딩이 바뀌었어요. 매크로를 다시 열어 주세요.");return;
      }
      try {
        const text=expandMacro(m.text,live,selectedCard());
        const draft=input.value ? input.value+"\n"+text : text;
        if(draft.length>input.maxLength)throw new Error("입력 중인 내용과 합쳐 500자를 넘어요.");
        close();input.value=draft;input.dispatchEvent(new Event("input",{bubbles:true}));
        input.focus({preventScroll:true});input.setSelectionRange(draft.length,draft.length);
        input.scrollTop=input.scrollHeight;
      }catch(error){close();notify(error.message);}
    },"macro-option");
    try{b.title=expandMacro(m.text,room,card);}catch{b.title=m.text;}
    const remove=deleteControl(()=>{
      const live=current();
      if(!live?.me.isReader || live.me.nickname!==room.me.nickname || live.readingChat?.id!==thread ||
          !unchanged(room.me.nickname,items)){
        close();notify("목록이 바뀌었어요. 매크로를 다시 열어 주세요.");return;
      }
      const next=items.filter(item=>item!==m);
      if(!saveMacros(room.me.nickname,next)){notify("브라우저에 저장할 수 없어요.");return;}
      items.splice(items.indexOf(m),1);
      row.remove();
      if(!items.length)list.append(el("p","편집에서 매크로를 등록하세요."));
      (list.querySelector(".macro-option")||head.querySelector("button")).focus({preventScroll:true});
    });
    remove.resetFor(m.title);
    row.append(b,remove);
    list.append(row);
  }
  const legacy=button("기존 안내문",()=>close(),"chat-guide quiet");
  menu.append(head,list,legacy);root.append(menu);
  trigger.closeMacros=close;trigger.setAttribute("aria-expanded","true");
  owner.addEventListener("pointerdown",outside,true);
  owner.addEventListener("keydown",escape,true);
  owner.addEventListener("focusin",outside,true);
  (list.querySelector("button")||head.querySelector("button")).focus({preventScroll:true});
}
