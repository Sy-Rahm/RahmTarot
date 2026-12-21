import {Host, Guest, localGuest, answerOffer} from "./peer-session.js";
import {bindRoom,siteRoot} from "./transport.js";

const get=id=>document.getElementById(id);
const uuid=()=>crypto.randomUUID();
const store=sessionStorage;
export const hostKey=id=>"p2p.rahm.host."+id;
export const joinKey=id=>"p2p.rahm.entry."+id;
const resumeKey=id=>"p2p.rahm.seat."+id;
const localKey=id=>"p2p.rahm.local."+id;
let host,guest,offer,initTask,stopping=false;
const updated=()=>window.dispatchEvent(new Event("rahm-update"));
const webLobby=new URL(siteRoot,location.origin).href+"#join=";
const publicStun="stun:stun.cloudflare.com:3478";
const privacy="직접 연결하는 사람에게 IP가 보일 수 있어요. 초대는 신뢰하는 한 명에게만 보내세요.";
const failed="직접 연결하지 못했어요. ‘인터넷 초대’와 ‘인터넷 응답 만들기’를 선택했는지 확인하고 새 링크로 시도해 주세요.";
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
  function output(label,text,copyLabel,primary=true){
    const field=area(label,text);
    action(copyLabel,async()=>{
      try{await navigator.clipboard.writeText(text);status.textContent="복사했어요.";}
      catch{field.focus();field.select();status.textContent="선택한 내용을 복사해 주세요.";}
    },primary,body);
  }
  box.oncancel=null;
  box.showModal();
  return {el,box,body,note,status,actions,action,closeButton,output,area};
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
  d.note.textContent="다른 인터넷을 쓰는 지인은 ‘인터넷 초대’를 선택하세요.";
  d.el("p",privacy,d.body).className="peer-warn";
  d.el("p","인터넷 초대를 누르면 Cloudflare STUN에 접속 IP를 보내 주소를 확인해요. 카드와 대화는 참여자끼리 직접 주고받아요.",d.body);
  async function make(internet){
    for(const node of d.actions.children)node.disabled=true;
    d.status.textContent="연결 주소를 확인하고 있어요…";
    try{
      const item=await host.invite(internet?publicStun:"");
      if(!d.box.open||!d.box.contains(d.status)){host.cancel(item.ticket);return}
      item.internet=internet;offer=item;pendingDialog();
    }finally{for(const node of d.actions.children)node.disabled=false}
  }
  d.action("외부 조회 없이",()=>make(false));
  d.action("인터넷 초대",()=>make(true),true);
}
function pendingDialog(){
  const item=offer;
  const d=modal("게스트 초대");
  const text=webLobby+item.code;
  const end=new Date(item.until).toLocaleTimeString("ko-KR",{hour:"2-digit",minute:"2-digit"});
  d.note.textContent="한 명 전용 · "+end+"까지 유효해요. 응답을 받을 때까지 이 탭을 열어 두세요.";
  if(item.internet&&!item.outside)d.el("p","외부 주소 확인 결과가 없어요. 상대의 회선에 따라 연결이 제한될 수 있어요.",d.body).className="peer-warn";
  d.output("1. 게스트에게 보낼 링크",text,item.internet?"링크만 복사":"초대 링크 복사",!item.internet);
  if(item.internet){
    const msg="람타로 초대 · 5분 안에 연결해 줘!\n1. 아래 링크를 Chrome이나 Edge로 열고 닉네임 입력 → 방 입장\n2. 인터넷 응답 만들기 → 응답 코드 복사 → 나한테 보내기\n연결될 때까지 탭을 열어 둬. 주소 확인 때 Cloudflare에 IP가 전달되고 서로 IP가 보일 수 있어.\n\n"+text;
    d.action("게스트 안내와 링크 함께 복사",async()=>{
      try{await navigator.clipboard.writeText(msg);d.status.textContent="안내와 링크를 복사했어요."}
      catch{const x=d.area("전체 안내문",msg);x.focus();x.select()}
    },true,d.body).classList.add("copy-invite");
    d.el("p","게스트는 링크에서 방 입장 → 인터넷 응답 만들기 → 응답 코드 복사를 눌러요.",d.body);
  }
  const input=d.area("2. 게스트가 보낸 응답 코드");
  d.action("초대 취소",()=>{offer=null;host.cancel(item.ticket);d.box.close()});
  const accept=d.action("연결",async()=>{
    await host.answer(input.value);item.waiting=true;
    if(offer===item)pendingDialog();
  },true);
  if(item.waiting){
    accept.hidden=input.hidden=true;input.parentElement.hidden=true;
    d.status.textContent="응답을 받았어요. 연결을 기다리는 중입니다.";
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
          if(!entry.code&&guest.resume)store.setItem(resumeKey(id),guest.resume);
          if(!entry.code)store.setItem(localKey(id),result.room.me.nickname);
          else store.removeItem(localKey(id));
          started=true;
          get("peer-dialog").close();
          bindRoom(id,guest);trackRoom(guest,result.room,!!entry.password);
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
    d.el("p","다른 인터넷을 쓰고 있다면 ‘인터넷 응답 만들기’를 누르세요. 응답 코드를 리더에게 보내고 이 탭에서 기다리세요.",d.body);
    d.el("p","인터넷 응답은 Cloudflare STUN에 접속 IP를 전달해 연결 주소를 확인해요.",d.body);
    async function respond(address){
      if(d.busy)return;
      d.busy=true;
      try{
      d.status.textContent="연결 주소를 준비하고 있어요…";
      const answer=await answerOffer(entry.code,address);
      if(answer.id!==id){answer.line.close();throw Error("다른 방의 초대예요.");}
      useLine(answer.line);
      d.body.replaceChildren();d.actions.replaceChildren();
      d.output("리더에게 보낼 응답 코드",answer.code,"응답 코드 복사");
      d.status.textContent="리더의 연결을 기다리는 중";
      }finally{d.busy=false}
    }
    d.action("외부 조회 없이",()=>respond(""));
    d.action("인터넷 응답 만들기",()=>respond(publicStun),true);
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
      // Only explicit WebRTC invitations are accepted in this build.
      bindRoom(id,host);trackRoom(host,host.room.snapshot(host.room.reader).room,!!host.room.info().locked);
    }
    window.addEventListener("pagehide",()=>{
      stopping=true;host?.shutdown();guest?.line.close();
    },{once:true});
    window.addEventListener("pageshow",event=>{if(event.persisted)location.reload();});
  })().catch(e=>{errorScreen(e.message,id);throw e;});
  return initTask;
}

// Advertise only the existence of a tab. No credentials, nicknames or invite data.
export function trackRoom(visitor,first,locked){
 let bus;
 try{bus=new BroadcastChannel("rahm.browser.open.v3")}catch{return}
 const uid=crypto.randomUUID();
 let active=true,room=first;
 function stop(){
   if(!active)return;
   active=false;
   bus.postMessage({remove:uid});bus.close();
 }
 function announce(){
   if(visitor.closed||visitor.expired||visitor.stopped||!room?.joined)return stop();
   const count=(room.members||[]).filter(m=>!m.isReader&&m.id!==room.reader?.id).length;
   bus.postMessage({tab:{uid,name:locked?"비밀방":room.name,locked:!!locked,count,capacity:room.capacity}});
 }
 const request=visitor.request.bind(visitor);
 visitor.request=async(op,...rest)=>{
  const res=await request(op,...rest);
  if(active){
   if(res.closed||op==="leave")stop();
   else if(res.room)room=res.room;
  }
  return res;
 };
 if(visitor.line){const oldEnd=visitor.line.ended;
 visitor.line.ended=()=>{stop();oldEnd?.()};}
 bus.onmessage=({data})=>{
   if(data?.list===true)announce();
   if(data?.focus===uid&&active){
    window.focus();
    if(!document.hasFocus()){
      const title=document.title;
      if(!title.startsWith("● ")){
       document.title="● "+title;
       window.addEventListener("focus",()=>{document.title=title},{once:true});
      }
    }
   }
 };
 window.addEventListener("pagehide",stop,{once:true});announce();
}

