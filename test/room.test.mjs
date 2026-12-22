import test from "node:test";
import assert from "node:assert/strict";
import {Room,createRoom} from "../src/engine/room.js";
import {Authority} from "../src/room/authority.mjs";
const uid=()=>crypto.randomUUID();
const data=(fields={})=>({actionId:uid(),...fields});
const create=(password)=>createRoom({name:"테스트",nickname:"리더",password});
const blocked=status=>error=>error.status===status;
function pick(room,fields){
  return data({roundId:room.active.roundId,revision:room.table.revision,fieldId:room.table.fieldId,...fields});
}
test("a blank name and an overlong name have distinct guidance",async()=>{
  await assert.rejects(createRoom({name:"   ",nickname:"리더"}),{status:400,message:"방 이름을 입력해 주세요."});
  await assert.rejects(createRoom({name:"가".repeat(49),nickname:"리더"}),{status:400,message:"방 이름은 48자까지 입력할 수 있습니다."});
});
test("board permissions reflect preparation, the questioner and assigned guests",async()=>{
  const r=new Room(await create()),a=uid(),b=uid(),c=uid();
  const ids=[];
  for(const [key,nickname] of [[a,"가"],[b,"나"],[c,"다"]])ids.push((await r.run(key,"join",data({nickname}))).room.me.id);
  const denied=(key,room,message)=>assert.rejects(r.run(key,"board",pick(room,{type:"draw-slot"})),{status:403,message});
  const prepared=(await r.run(r.reader,"start-reader",data())).room;
  await denied(a,prepared,"사전 배치 중에는 리더만 카드를 조작할 수 있습니다.");
  await r.run(a,"queue",data({question:"질문"}));
  const solo=(await r.run(r.reader,"next",data({memberId:ids[0]}))).room;
  await denied(b,solo,"리더와 질문자만 카드를 조작할 수 있습니다.");
  const group=(await r.run(r.reader,"board",pick(solo,{type:"arrange",spread:"group-2-mutual",memberIds:ids.slice(1)}))).room;
  assert.ok(r.snapshot(a).room.readingChat);
  await denied(a,group,"다인 리딩에서는 리더와 지정된 게스트만 카드를 조작할 수 있습니다.");
});
test("automatic pauses expire and never use the reader's manual gate message",async()=>{
  let now=1000;
  const auth=new Authority({now:()=>now});
  const owner=auth.claim(auth.mint());
  const {token,room}=await auth.create(owner.token,{name:"리딩",nickname:"리더"},"reader");
  const rec=auth.rooms.get(room.id);
  const join=()=>auth.run(room.id,"join",null,data({nickname:"손님"}),"guest");
  rec.autoUntil=now+60_000;
  await assert.rejects(join(),{status:423,message:"비밀번호 입력 실패가 누적되어 1분간 신규 입장이 제한됩니다."});
  now=rec.autoUntil;
  assert.equal(auth.paused(rec),false);
  await auth.run(room.id,"gate",token,data({paused:true}),"reader");
  await assert.rejects(join(),{status:423,message:"리더가 신규 입장을 제한했습니다."});
  await auth.run(room.id,"gate",token,data({paused:false}),"reader");
  assert.equal((await join()).room.joined,true);
});
test("private field and chat do not reach a waiting guest, even in the raw packets",async()=>{
  const r=new Room(await create("0012"));
  const a=uid(),b=uid();
  await assert.rejects(r.run(a,"join",data({nickname:"가",password:"0100"})),blocked(403));
  for(const [k,nickname] of [[a,"가"],[b,"나"]])await r.run(k,"join",data({nickname,password:"0012"}));
  const guest=r.snapshot(a).room.me;
  await r.run(a,"queue",data({question:"공개 금지 질문"}));
  const {room}=await r.run(r.reader,"next",data({memberId:guest.id,privateField:true}));
  await r.run(a,"chat",data({threadId:room.readingChat.id,channel:"reading",text:"개인 리딩 메시지"}));
  await r.run(a,"board",pick(room,{type:"draw-slot",slot:0,choice:room.table.deckChoices[5],spread:null}));
  const after=r.snapshot(a).room;
  assert.equal(after.table.cards[0].drawnBy.nickname,"가");
  const note=pick(after,{type:"note",target:"summary",text:"숨긴 풀이",baseText:""});
  await assert.rejects(r.run(b,"board",note),blocked(403));
  await assert.rejects(r.run(a,"board",note),blocked(403));
  await r.run(r.reader,"board",note);
  assert.equal(r.snapshot(b).room.table,null);
  assert.doesNotMatch(JSON.stringify(r.snapshot(b)),/공개 금지 질문|숨긴 풀이|개인 리딩 메시지|deckChoices|password|salt|hash/);
  await r.run(r.reader,"visibility",data({roundId:room.active.roundId,privateField:false,shareMemos:true}));
  assert.equal(r.snapshot(b).room.table.summary,"숨긴 풀이");
  assert.doesNotMatch(JSON.stringify(r.snapshot(b)),/개인 리딩 메시지|공개 금지 질문|deckChoices|drawChoice/);
});
test("writer serializes simultaneous draws and replays safely, restoration preserves picks",async()=>{
  let persisted;
  const r=new Room(await create(),state=>{persisted=JSON.stringify(state);});
  const a=uid();
  const {room:g}=await r.run(a,"join",data({nickname:"게스트"}));
  await r.run(a,"queue",data({question:"질문"}));
  let {room}=await r.run(r.reader,"next",data({memberId:g.me.id}));
  ({room}=await r.run(r.reader,"board",pick(room,{type:"arrange",spread:"timeline"})));
  const act=pick(room,{type:"draw-slot",slot:0,choice:room.table.deckChoices[2],spread:"timeline"});
  const results=await Promise.allSettled([r.run(a,"board",act),r.run(a,"board",act),r.run(r.reader,"board",{...act,actionId:uid()})]);
  assert.deepEqual(results.map(x=>x.status),["fulfilled","fulfilled","rejected"]);
  const recovered=new Room(JSON.parse(persisted));
  assert.equal(recovered.snapshot(a).room.table.cards[0].drawChoice,act.choice);
  assert.equal(recovered.snapshot(a).room.table.remaining,77);
  await assert.rejects(r.run(a,"close",data()),blocked(403));
  assert.deepEqual(await r.run(r.reader,"close",data()),{closed:true});
  assert.equal(persisted,"null");
  await assert.rejects(r.run(a,""),blocked(404));
});
test("guest capacity and privacy remain separate for all eight seats",async()=>{
  const r=new Room(await create());
  const participants=Array.from({length:8},uid);
  await Promise.all(participants.map(key=>r.run(key,"join",data({nickname:"게스트"}))));
  await assert.rejects(r.run(uid(),"join",data({nickname:"9"})),blocked(409));
  assert.equal(r.info().guestCount,8);
  const {room}=await r.run(r.reader,"start-reader",data());
  const memberIds=room.members.slice(1).map(m=>m.id);
  assert.equal(new Set(room.members.map(m=>m.nickname)).size,9);
  const {room:group}=await r.run(r.reader,"board",pick(room,{type:"arrange",spread:"group-8-basic",memberIds}));
  assert.equal(group.table.participants.length,8);
  for(const key of participants)assert.ok(r.snapshot(key).room.me.canEdit);
});
test("a failed local save leaves the previous state unchanged",async()=>{
  const r=new Room(await create(),()=>{throw Error("storage full");});
  const before=JSON.stringify(r.state);
  await assert.rejects(r.run(r.reader,"start-reader",data()),/storage full/);
  assert.equal(JSON.stringify(r.state),before);
});

test("voluntary departure preserves a private, exportable result until the reader finishes", async()=>{
  const r=new Room(await create());
  const guest=uid(),waiting=uid(),later=uid();
  const {room:g}=await r.run(guest,"join",data({nickname:"질문자"}));
  await r.run(waiting,"join",data({nickname:"대기자"}));
  await r.run(guest,"queue",data({question:"첫 질문"}));
  let {room}=await r.run(r.reader,"next",data({memberId:g.me.id,shareMemos:true}));
  await r.run(guest,"chat",data({threadId:room.readingChat.id,channel:"reading",text:"이전 채팅"}));
  ({room}=await r.run(guest,"board",pick(room,{type:"draw-slot",slot:0,choice:room.table.deckChoices[0],spread:null})));
  const draw=room.table.cards[0];
  const memo=pick(room,{type:"note",target:"summary",text:"마지막 메모",baseText:""});
  assert.equal(r.snapshot(waiting).room.table.cards.length,1);
  const leaving=pick(room,{memberId:g.me.id});
  await r.run(r.reader,"board",pick(room,{type:"note",target:"card",number:draw.number,text:"추가 풀이",baseText:""}));
  await assert.rejects(r.run(r.reader,"remove-guest",{...leaving,actionId:uid()}),blocked(409));
  await assert.rejects(r.run(guest,"leave",{...leaving,actionId:uid(),roundId:uid()}),blocked(409));
  await r.run(guest,"leave",leaving);
  assert.equal(r.has(guest),false);
  assert.equal(r.info().guestCount,1);
  // A write queued while the guest was leaving must still reach the reader.
  ({room}=await r.run(r.reader,"board",memo));
  assert.equal(room.active.pendingSave,true);
  assert.equal(room.active.nickname,"질문자");
  assert.equal(room.active.question,"첫 질문");
  assert.equal(room.table.summary,"마지막 메모");
  assert.equal(room.table.cards[0].name,draw.name);
  assert.equal(room.table.cards[0].note,"추가 풀이");
  assert.equal(room.table.locked,true);
  assert.ok(!room.readingChat);
  await r.run(later,"join",data({nickname:"질문자"}));
  for(const key of [waiting,later]){
    const view=r.snapshot(key).room;
    assert.equal(view.active,null);
    assert.equal(view.table,null);
    assert.doesNotMatch(JSON.stringify(view),/첫 질문|마지막 메모|이전 채팅|pendingSave|deckChoices/);
  }
  await r.run(waiting,"queue",data({question:"다음 질문"}));
  const next={memberId:r.snapshot(waiting).room.me.id};
  for(const [op,fields] of [["visibility",{privateField:false,shareMemos:true}],["lock",{locked:false}],
      ["board",{type:"reset"}],["edit-question",{question:"변경"}],["next",next],["start-reader",{}]]){
    await assert.rejects(r.run(r.reader,op,pick(room,fields)),blocked(409));
  }
  await r.run(r.reader,"download",pick(room,{kind:"txt",question:room.active.question}));
  await r.run(r.reader,"download",pick(room,{kind:"png"}));
  const latest=r.snapshot(r.reader).room;
  assert.ok(latest.downloads.txt && latest.downloads.png);
  await r.run(r.reader,"finish",pick(latest,{baseQuestion:latest.active.question}));
  assert.equal(r.snapshot(r.reader).room.active,null);
  const fresh=(await r.run(r.reader,"next",data(next))).room;
  assert.equal(fresh.table.cards.length,0);
  assert.equal(fresh.table.summary,"");
  assert.equal(fresh.active.question,"다음 질문");
  assert.notEqual(fresh.active.roundId,room.active.roundId);
  assert.ok(!fresh.table.locked && !fresh.active.privateField && !fresh.downloads);
});

test("room action errors distinguish permissions, note limits, and locked fields",async()=>{
  const r=new Room(await create()),a=uid();
  const {room:guest}=await r.run(a,"join",data({nickname:"가"}));
  const memberId=guest.me.id;
  await r.run(a,"queue",data({question:"질문"}));
  const {room}=await r.run(r.reader,"next",data({memberId}));
  await assert.rejects(r.run(a,"board",pick(room,{type:"arrange",spread:"timeline"})),
    {status:403,message:"스프레드는 리더만 변경할 수 있습니다."});
  await assert.rejects(r.run(a,"remove-guest",pick(room,{memberId})),
    {status:403,message:"리더만 게스트를 내보낼 수 있습니다."});
  for(const target of ["summary","card","slot"]){
    const note=pick(room,{type:"note",target,text:"가".repeat(1801),baseText:""});
    await assert.rejects(r.run(r.reader,"board",note),
      {status:400,message:(target==="summary"?"종합 ":"")+"메모는 1,800자까지 입력할 수 있습니다."});
  }
  const {room:locked}=await r.run(r.reader,"lock",pick(room,{locked:true}));
  await assert.rejects(r.run(a,"board",pick(locked,{type:"draw"})),
    {status:409,message:"필드가 잠겨 있습니다."});
  assert.equal(r.snapshot(a).room.table.remaining,78);
});

test("removing the questioner by reader action still completes the confirmed exit",async()=>{
  const r=new Room(await create()),a=uid();
  const {room:guest}=await r.run(a,"join",data({nickname:"가"}));
  const memberId=guest.me.id;
  await r.run(a,"queue",data({question:"질문"}));
  const {room}=await r.run(r.reader,"next",data({memberId}));
  await r.run(r.reader,"remove-guest",pick(room,{memberId}));
  assert.equal(r.snapshot(r.reader).room.active,null);
});

test("a departing questioner does not end an assigned group reading",async()=>{
  const r=new Room(await create()),a=uid(),b=uid();
  const ga=(await r.run(a,"join",data({nickname:"가"}))).room.me;
  const gb=(await r.run(b,"join",data({nickname:"나"}))).room.me;
  await r.run(a,"queue",data({question:"두 사람의 질문"}));
  const {room}=await r.run(r.reader,"next",data({memberId:ga.id}));
  const arranged=(await r.run(r.reader,"board",pick(room,{type:"arrange",spread:"group-2-mutual",memberIds:[ga.id,gb.id]}))).room;
  await r.run(a,"leave",pick(arranged,{memberId:ga.id}));
  const current=r.snapshot(b).room;
  assert.equal(current.active.roundId,room.active.roundId);
  assert.ok(!current.active.pendingSave && !current.table.locked);
  assert.equal(current.active.nickname,"가");
  assert.ok(current.me.canEdit);
  const draw=pick(current,{type:"draw-slot",slot:0,choice:current.table.deckChoices[0],spread:current.table.spread});
  assert.equal((await r.run(b,"board",draw)).room.table.cards.length,1);
});
