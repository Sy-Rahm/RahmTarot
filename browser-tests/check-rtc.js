import {Host,Guest,answerOffer} from "./peer-session.js";
import {createRoom} from "./engine/room.js";

const waitFor=async(check,ms=15000)=>{
  const start=Date.now();
  while(!check()){
    if(Date.now()-start>ms)throw Error("기다리는 중 시간 초과");
    await new Promise(resolve=>setTimeout(resolve,60));
  }
};
const data=options=>({actionId:crypto.randomUUID(),...options});
const log=s=>document.querySelector("pre").textContent+=s+"\n";
async function run(){
  const host=new Host(await createRoom({name:"브라우저 점검",nickname:"리더"}));
  const guests=[];
  const board=async(client,changes)=>{
    const {room}=await client.request("");
    return client.request("board",data({roundId:room.active.roundId,revision:room.table.revision,fieldId:room.table.fieldId,...changes}));
  };
  async function connect(i,resume){
    const offer=await host.invite();
    const answer=await answerOffer(offer.code);
    if(answer.id!==host.room.id)throw Error("방 식별자 불일치");
    const guest=new Guest(answer.line);
    guest.resume=resume;
    let open=false;
    answer.line.opened=()=>{open=true;};
    await host.answer(answer.code);
    await waitFor(()=>open);
    const welcome=await guest.request("join",data({nickname:"게스트 "+i}));
    if(!welcome.room?.joined||welcome.room.me.isReader)throw Error("권한 오류");
    guests.push(guest);
    return guest;
  }
  try{
    log("WebRTC · 외부 주소 확인 및 중계 서비스 없음");
    for(let i=1;i<=8;i++){
      await connect(i);
      log("게스트 "+i+" 입장");
    }
    const a=guests[0],b=guests[1];
    await a.request("queue",data({question:"테스트 질문"}));
    await host.request("next",data({memberId:a.cache.room.me.id,privateField:true}));
    await waitFor(()=>!!a.cache.room.table&&b.cache.room.privateReading);
    const t=a.cache.room.table;
    await board(a,{type:"draw-slot",slot:0,choice:t.deckChoices[2],spread:null});
    await board(host,{type:"note",target:"summary",baseText:"",text:"카드 메모"});
    await a.request("chat",data({channel:"reading",threadId:a.cache.room.readingChat.id,text:"비공개 테스트"}));
    if(JSON.stringify(b.cache).includes("비공개 테스트")||b.cache.room.table)throw Error("비공개 처리 오류");
    log("질문 · 게스트 뽑기 · 메모 · 비공개 채팅");
    await host.request("visibility",data({roundId:a.cache.room.active.roundId,privateField:false,shareMemos:true}));
    await waitFor(()=>guests.every(g=>g.cache.room.table?.summary==="카드 메모"&&g.cache.room.table?.cards?.length===1));
    if(guests.some(g=>g.cache.room.table.cards[0].name!==a.cache.room.table.cards[0].name))throw Error("카드 불일치");
    log("8명 동기화 · 공개 전환");
    const resumedId=b.cache.room.me.id;b.line.close();
    await waitFor(()=>host.room.online.size===7);
    const replacement=await connect(2,b.resume);
    if(replacement.cache.room.me.id!==resumedId||replacement.cache.room.members.length!==9)throw Error("자리 복귀 실패");
    log("끊긴 게스트 동일 좌석 복귀");
    await host.request("close",data());
    await waitFor(()=>guests.every(g=>g===b||g.cache.closed));
    log("PASS · 8개 동시 연결과 방 종료");
  }catch(e){log("FAIL · "+e.name+" · "+e.message);}
  finally{host.shutdown();for(const g of guests)g.line.close();}
}
if(typeof document!=="undefined")document.querySelector("button").onclick=async event=>{
  event.target.disabled=true;
  document.querySelector("pre").textContent="";
  try{await run();}finally{event.target.disabled=false;}
};
