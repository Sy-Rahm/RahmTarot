import {Host, Guest, localGuest, answerOffer} from "./peer-session.js";
import {bindRoom,siteRoot} from "./transport.js";

const get=id=>document.getElementById(id);
const uuid=()=>crypto.randomUUID();
const store=sessionStorage;
export const hostKey=id=>"rahm.host."+id;
export const joinKey=id=>"rahm.entry."+id;
const resumeKey=id=>"rahm.seat."+id;
const localKey=id=>"rahm.local."+id;
let host,guest,offer,initTask,stopping=false;
const updated=()=>window.dispatchEvent(new Event("rahm-update"));
const codeOnly=location.protocol==="file:" || ["127.0.0.1","localhost","[::1]"].includes(location.hostname) || import.meta.url.startsWith("blob:");
const invitation=codeOnly?"초대 코드":"초대 링크";
const privacy="직접 연결 시 상대방에게 접속 IP가 보일 수 있어요. 신뢰하는 사람과만 코드를 주고받으세요.";
const failed="직접 연결되지 않았어요. 같은 네트워크에서 새 초대로 시도하거나 네트워크 설정을 확인해 주세요.";
function closeSelf(){
  stopping=true;
  guest?.line.close();
  location.replace(siteRoot);
}
function modal(title){
  const box=get("peer-dialog");
  if(box.open)box.close();
  box.replaceChildren();
  const el=(tag,text,parent=box)=>{
    const node=document.createElement(tag);
    if(text)node.textContent=text;
    parent.append(node);return node;
  };
  const row=el("div");
  row.className="peer-head";
  el("h2",title,row).id="peer-title";
  const closeButton=el("button","닫기",row);closeButton.className="bare";
  closeButton.onclick=()=>box.close();
  const note=el("p"),body=el("div");body.className="peer-body";
  const status=el("p");status.setAttribute("role","status");status.className="peer-status";
  const actions=el("div");actions.className="peer-actions";
  function action(label,run,primary=false,parent=actions){
    const btn=el("button",label,parent);btn.type="button";btn.className=primary?"primary":"outline";
    btn.onclick=async()=>{
      btn.disabled=true;
      try{await run(btn);}catch(error){status.textContent=error.message;}
      finally{btn.disabled=false;}
    };
    return btn;
  }
  function area(label,value=""){
    const field=el("label",label,body);
    const input=el("textarea","",field);input.rows=2;input.maxLength=24000;
    input.spellcheck=false;input.autocomplete="off";input.value=value;
    if(value){input.readOnly=true;input.onclick=()=>input.select();}
    else input.placeholder="여기에 붙여넣기";
    return input;
  }
  function output(label,text,copyLabel){
    const field=area(label,text);
    action(copyLabel,async()=>{
      try{await navigator.clipboard.writeText(text);status.textContent="복사했어요.";}
      catch{field.focus();field.select();status.textContent="선택한 내용을 복사해 주세요.";}
    },true,body);
  }
  function stunField(){
    const extra=el("details","",body);
    el("summary","다른 네트워크 연결 설정 (선택)",extra);
    el("p","기본 설정은 외부 서버를 사용하지 않아요. 직접 지정한 STUN 서비스는 공인 주소 확인에만 사용하며, 해당 서비스에 IP가 전달돼요. 양쪽에서 각자 설정하세요.",extra);
    const input=el("input","",extra);input.placeholder="stun:호스트:포트";input.maxLength=200;
    input.setAttribute("aria-label","STUN 주소");input.autocomplete="off";input.spellcheck=false;
    return input;
  }
  box.oncancel=null;
  box.showModal();
  return {el,box,body,note,status,actions,action,closeButton,output,area,stunField};
}
function stay(d){
  d.closeButton.textContent="로비로";
  d.closeButton.onclick=closeSelf;
  d.box.oncancel=e=>e.preventDefault();
}
function errorScreen(message,id){
  if(stopping)return;
  const d=modal("다시 연결하기");stay(d);
  d.note.textContent=message;
  d.el("p","리더가 방을 유지하고 있다면 새 초대 코드나 링크를 받아 이 탭에 붙여넣으세요.",d.body);
  if(id&&store.getItem(localKey(id)))d.action("같은 브라우저에서 다시 연결",()=>location.reload());
  const field=d.area("새 초대 링크 또는 코드");
  d.action("초대 열기",async()=>{
    const {decodeSignal}=await import("./peer-wire.js");
    await decodeSignal(field.value,"offer");
    location.replace(siteRoot+"#join="+field.value.trim().split("#join=").at(-1));
  },true);
}
function linkDialog(){
  const d=modal("게스트 초대");
  d.note.textContent="한 번에 한 명씩 초대할 수 있어요. 같은 브라우저라면 새 탭의 로비에서 바로 입장하세요.";
  d.el("p",privacy,d.body).className="peer-warn";
  const settings=d.stunField();
  d.action(invitation+" 만들기",async()=>{
    d.status.textContent="연결 주소를 준비하고 있어요…";
    offer=await host.invite(settings.value);
    if(d.box.open)pendingDialog();
  },true);
}
function pendingDialog(){
  const item=offer;
  const d=modal("게스트 초대");
  d.note.textContent=codeOnly?"게스트가 같은 버전의 로비에서 ‘초대로 입장’을 누르고 초대 코드를 입력하면 응답 코드를 받을 수 있어요.":"링크를 한 명에게만 보내고 상대가 보내온 응답 코드를 아래에 붙여넣으세요.";
  const text=codeOnly?item.code:new URL(siteRoot+"#join="+item.code,location.origin).href;
  d.output("1. "+invitation+" · 5분간 유효",text,invitation+" 복사");
  const input=d.area("2. 게스트 응답 코드");
  d.action("초대 취소",()=>{
    offer=null;host.cancel(item.ticket);d.box.close();
  });
  const accept=d.action("연결",async()=>{
    await host.answer(input.value);
    item.waiting=true;
    if(offer===item)pendingDialog();
  },true);
  if(item.waiting){
    accept.hidden=input.hidden=true;input.parentElement.hidden=true;
    d.status.textContent="응답을 받았어요. 직접 연결을 기다리고 있어요…";
  }
  item.watch(state=>{
    if(offer!==item)return;
    offer=null;
    if(!d.box.contains(d.status))return;
    if(state==="open")d.box.close();
    else{
      d.body.replaceChildren();d.actions.replaceChildren();
      d.note.textContent=item.waiting?failed:"초대가 만료됐어요.";
      d.status.textContent="";
      d.action("새 초대",()=>linkDialog(),true);
    }
  });
}
export function openInvite(){
  if(!host)return;
  if(offer&&!host.invites.has(offer.ticket))offer=null;
  if(offer)pendingDialog();else linkDialog();
}
function readHost(id){
  const value=store.getItem(hostKey(id));
  if(!value)return;
  const state=JSON.parse(value);
  if(state.id===id&&state.room?.members?.length)return state;
}
async function claimTab(id){
  if(!navigator.locks)return;
  const owned=await new Promise((resolve,reject)=>{
    navigator.locks.request("rahm-reader-"+id,{ifAvailable:true},lock=>{
      resolve(!!lock);
      if(lock)return new Promise(done=>window.addEventListener("pagehide",done,{once:true}));
    }).catch(reject);
  });
  if(!owned)throw Error("리더 탭이 이미 열려 있어요. 새 탭의 로비에서 게스트로 입장하세요.");
}
function waitForGuest(id,entry){
  return new Promise((resolve,reject)=>{
    let timer, started=false;
    const onEnd=()=>{
      clearTimeout(timer);
      if(stopping)return;
      if(!started)reject(disconnected());
      else errorScreen("리더와 연결이 끊어졌어요.",id);
    };
    const disconnected=()=>Error(entry.code?failed:"열린 방을 찾지 못했어요. 로비에서 새로고침해 주세요.");
    function useLine(line){
      guest=new Guest(line,()=>{
        if(guest.cache?.closed){
          store.removeItem(resumeKey(id));
          store.removeItem(localKey(id));
        }
        updated();
      },onEnd);
      guest.resume=store.getItem(resumeKey(id));
      line.opened=async()=>{
        clearTimeout(timer);
        try{
          const result=await guest.request("join",{nickname:entry.nickname,password:entry.password,restoreOnly:!!entry.restoreOnly,actionId:uuid()});
          if(!result?.room?.joined)throw Error("입장 정보를 확인해 주세요.");
          if(guest.resume)store.setItem(resumeKey(id),guest.resume);
          if(!entry.code)store.setItem(localKey(id),result.room.me.nickname);
          else store.removeItem(localKey(id));
          started=true;
          get("peer-dialog").close();
          bindRoom(id,guest);
          resolve();
        }catch(error){
          if(error.status===403){
            const d=modal("방 비밀번호");stay(d);d.note.textContent=error.message;
            const pin=d.el("input","",d.body);pin.inputMode="numeric";pin.type="password";pin.maxLength=4;
            pin.setAttribute("aria-label","방 비밀번호");
            d.action("다시 입장",()=>{entry.password=pin.value;return line.opened();},true);
            pin.focus();
          }else{
            if(entry.restoreOnly)store.removeItem(localKey(id));
            reject(error);
            line.close();
          }
        }
      };
      timer=setTimeout(()=>{line.close();},entry.code?320000:6000);
    }
    if(!entry.code){useLine(localGuest(id));return;}
    const d=modal("직접 연결");stay(d);
    d.note.textContent=privacy;
    d.el("p","응답 코드를 리더에게 보내면 이 탭에서 리딩을 시작해요.",d.body);
    const settings=d.stunField();
    d.action("응답 코드 만들기",async()=>{
      d.status.textContent="연결 주소를 준비하고 있어요…";
      const answer=await answerOffer(entry.code,settings.value);
      if(answer.id!==id){answer.line.close();throw Error("다른 방의 초대예요.");}
      useLine(answer.line);
      d.body.replaceChildren();d.actions.replaceChildren();
      d.output("리더에게 보낼 응답 코드",answer.code,"응답 코드 복사");
      d.status.textContent="리더의 연결을 기다리는 중";
    },true);
  });
}
export function joinTable(id){
  if(initTask)return initTask;
  initTask=(async()=>{
    const intent=store.getItem(joinKey(id));
    store.removeItem(joinKey(id));
    if(intent){
      const entry=JSON.parse(intent);
      await waitForGuest(id,entry);
    }else if(store.getItem(localKey(id)) && store.getItem(resumeKey(id))){
      await waitForGuest(id,{nickname:store.getItem(localKey(id)),restoreOnly:true});
    }else{
      const state=readHost(id);
      if(!state)throw Error("리더에게 새 초대를 요청해 주세요.");
      await claimTab(id);
      host=new Host(state,next=>{
        if(!next)store.removeItem(hostKey(id));
        else{
          try{store.setItem(hostKey(id),JSON.stringify(next));}
          catch{throw Error("브라우저 저장 공간이 부족해요. 리딩을 파일로 저장하고 여유 공간을 확인해 주세요.");}
        }
      },updated);
      host.listen();
      bindRoom(id,host);
    }
    window.addEventListener("pagehide",()=>{
      stopping=true;host?.shutdown();guest?.line.close();
    },{once:true});
    window.addEventListener("pageshow",event=>{if(event.persisted)location.reload();});
  })().catch(e=>{errorScreen(e.message,id);throw e;});
  return initTask;
}
