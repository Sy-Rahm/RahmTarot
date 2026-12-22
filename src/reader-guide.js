import { manageMacros, showMacros } from "./macros.js";
import { actionId, guestRequest, roomApi } from "./profile.js";
const el=(tag,text="")=>{const n=document.createElement(tag);n.textContent=text;return n;};
const key=(nickname,id)=>JSON.stringify(["rahmtarot.guide.v1",nickname.normalize("NFC"),id]);
export function savedGuide(nickname,id){
  try{return localStorage.getItem(key(nickname,id))||"";}catch{return "";}
}
export function saveGuide(nickname,id,text){
  try{
    if(text.trim())localStorage.setItem(key(nickname,id),text.trim());
    else localStorage.removeItem(key(nickname,id));
    return true;
  }catch{return false;}
}
export function suggestedGuide(room){
  const table=room.table;
  const preset=table?.spreads.find(s=>s.id===table.spread);
  const saved=(preset && savedGuide(room.me.nickname,preset.id)) || savedGuide(room.me.nickname,"");
  if(saved)return saved;
  if(!preset)return "덱을 펼치고 마음이 가는 카드를 한 장씩 뽑아 주세요.";
  return preset.name+" · "+preset.count+"장\n"+table.slots.slice(0,preset.count).map(s=>s.name).join(" → ")+
    "\n덱을 펼치고 마음이 가는 카드를 순서대로 뽑아 주세요.";
}
export function setupReaderGuide({current,selectedCard,modal,notify,acceptRoom,request=guestRequest}){
  const settings=document.getElementById("reader-settings");
  const manage=(host=document)=>manageMacros({current,modal,legacy:()=>open(true),host});
  settings.onclick=()=>manage();
  document.getElementById("room-chat").addEventListener("click",e=>{
    if(e.target.closest(".chat-guide")){if(e.target.ownerDocument&&e.target.ownerDocument!==document)document.defaultView?.focus();open(false);return;}
    const trigger=e.target.closest(".chat-macro");
    if(!trigger)return;
    if(trigger.dataset.mode==="edit")return manage(trigger.ownerDocument);
    showMacros({current,selectedCard,trigger,manage,notify:message=>{
      if(trigger.ownerDocument===document)return notify(message);
      const feedback=trigger.closest("#room-chat").querySelector(".macro-feedback");
      if(feedback)feedback.textContent=message;
    }});
  });
  function open(config){
    const room=current(),threadId=room?.readingChat?.id;
    if(!room?.me.isReader || (!config && !threadId))return;
    const nickname=room.me.nickname,table=room.table;
    const scope=el("select"),area=el("textarea"),row=el("div"),feedback=el("p");
    const intro=el("p",config ? "이 브라우저에서 ‘"+nickname+"’ 이름으로 저장됩니다. 배열별 안내문을 공통 안내문보다 먼저 불러옵니다." :
      "받는 사람 · "+room.members.filter(m=>!m.isReader && room.readingChat.members.includes(m.id)).map(m=>m.nickname).join(", "));
    const cancel=el("button","취소"),save=el("button","안내문 저장"),send=el("button","리딩 채팅에 보내기");
    const form=el("div");
    form.className="guide-editor";
    row.className="modal-actions";
    cancel.className="outline";save.className=config?"primary":"outline";send.className="primary";
    for(const btn of [cancel,save,send])btn.type="button";
    feedback.setAttribute("role","status");
    scope.setAttribute("aria-label","안내문 적용 범위");
    scope.append(new Option("공통 안내문",""));
    for(const spec of table?.spreads||[]){
      if(!spec.archived && (config || spec.id===table.spread))scope.append(new Option((spec.participantCount?spec.participantCount+"인 · ":"")+spec.count+"장 · "+spec.name,spec.id));
    }
    area.rows=6;area.maxLength=500;area.placeholder="리딩 순서나 카드 뽑는 방법을 입력하세요. (최대 500자)";
    area.setAttribute("aria-label","안내문 내용");
    const drafts=new Map();
    let selected=config?"":table?.spread||"";
    scope.value=selected;
    if(scope.selectedIndex<0){selected="";scope.value="";}
    area.value=config?savedGuide(nickname,selected):suggestedGuide(room);
    function update(){
      send.disabled=!area.value.trim();
      save.textContent=area.value.trim()?"안내문 저장":"저장된 안내문 삭제";
      save.disabled=!area.value.trim()&&!savedGuide(nickname,selected);
    }
    scope.onchange=()=>{
      drafts.set(selected,area.value);selected=scope.value;
      area.value=drafts.get(selected)??savedGuide(nickname,selected);
      feedback.textContent="";update();
    };
    area.oninput=()=>{feedback.textContent="";update();};
    save.onclick=()=>{
      const ok=saveGuide(nickname,selected,area.value);
      feedback.textContent=ok?(area.value.trim()?"이 브라우저에 저장했어요.":"안내문을 삭제했어요."):"브라우저 저장 공간을 확인해 주세요.";
      update();
    };
    const dialog=document.getElementById("dialog");
    cancel.onclick=()=>dialog.close();
    let previous,pending=false;
    send.onclick=async()=>{
      const latest=current(),text=area.value.trim();
      if(!text||pending)return;
      if(latest?.readingChat?.id!==threadId || !latest.me.isReader ||
         latest.table?.fieldId!==table.fieldId || latest.table?.spread!==table.spread){
        feedback.textContent="리딩이 바뀌었어요. 안내문을 다시 열어 주세요.";return;
      }
      pending=true;area.disabled=scope.disabled=save.disabled=send.disabled=true;
      if(previous?.text!==text)previous={actionId:actionId(),channel:"reading",threadId,text};
      try{
        const result=await request(roomApi(room.id)+"/chat",previous);
        acceptRoom(result.room);
        if(form.isConnected && dialog.open)dialog.close();
        notify("리딩 채팅에 안내문을 보냈어요.");
      } catch(error) {
        if(error.room)acceptRoom(error.room);
        feedback.textContent=error.message;
        pending=false;area.disabled=scope.disabled=false;update();
      }
    };
    row.append(cancel,save);
    if(!config)row.append(send);
    form.append(intro,scope,area,feedback,row);
    modal(config?"리더 설정 · 안내문":"안내문",form);
    update();area.focus();
  }
}
