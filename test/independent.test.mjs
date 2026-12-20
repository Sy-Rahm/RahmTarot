import test from "node:test";
import assert from "node:assert/strict";
import {Room,createRoom} from "../public/engine/room.js";
import {Host,Guest,localGuest} from "../public/peer-session.js";
import {encodeSignal,decodeSignal,iceSettings,wire} from "../public/peer-wire.js";
import {readFile,readdir} from "node:fs/promises";
const uid=()=>crypto.randomUUID();
const data=(fields={})=>({actionId:uid(),...fields});
const create=(password)=>createRoom({name:"테스트",nickname:"리더",password});
const blocked=status=>error=>error.status===status;
function pick(room,fields){
  return data({roundId:room.active.roundId,revision:room.table.revision,fieldId:room.table.fieldId,...fields});
}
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
test("local discovery and separate connections stop when the reader closes", {timeout:5000},async t=>{
  const h=new Host(await create());
  t.after(()=>h.shutdown());
  h.listen();
  const line=localGuest(h.room.id);
  t.after(()=>line.close());
  const g=new Guest(line);
  await new Promise(resolve=>{line.opened=resolve;});
  const result=await g.request("join",data({nickname:"local"}));
  assert.equal(result.room.me.isReader,false);
  const msg=data({text:"안녕"});
  await g.request("chat",msg);
  assert.equal((await h.request("")).room.messages[0].text,"안녕");
  const event=new Promise(resolve=>{const timer=setInterval(()=>{if(g.cache?.closed){clearInterval(timer);resolve();}},10);timer.unref();});
  await h.request("close",data());await event;
});
test("connection identity stays bound to the guest, removing a guest revokes it",async t=>{
  const h=new Host(await create());t.after(()=>h.shutdown());
  const connect=()=>{
    const line={send:m=>queueMicrotask(()=>other.receive(m)),close:()=>line.ended?.()};
    const other={send:m=>queueMicrotask(()=>line.receive(m)),close:()=>line.close()};
    h.attach(line);return new Guest(other);
  };
  const g=connect();g.resume=h.room.reader;
  const a=await g.request("join",data({nickname:"게스트",key:h.room.reader,isReader:true}));
  assert.equal(a.room.me.isReader,false);
  const resumer=connect();resumer.resume=g.resume;
  const b=await resumer.request("join",data({nickname:"new"}));
  assert.equal(a.room.me.id,b.room.me.id);
  await h.request("remove-guest",data({memberId:b.room.me.id,roundId:null}));
  assert.equal(resumer.cache.closed,true);
  assert.equal(h.room.has(g.resume),false);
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
test("invites are typed, bounded and time-limited, direct connections have no default servers",async()=>{
  const packet={v:1,id:uid(),ticket:uid(),expires:Date.now()+300000,sdp:"v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n",type:"offer",name:"모임",locked:false};
  const code=await encodeSignal(packet);
  assert.deepEqual(await decodeSignal("https://example.org/#join="+code,"offer"),packet);
  await assert.rejects(decodeSignal(code,"answer"));
  await assert.rejects(decodeSignal(await encodeSignal({...packet,expires:1}),"offer"),/만료/);
  await assert.rejects(decodeSignal(code.slice(1),"offer"));
  assert.deepEqual(iceSettings(),{iceServers:[]});
  assert.throws(()=>iceSettings("https://example.org"));
});
test("chunked channel reassembles Korean text and disconnects for a malformed frame",()=>{
  let ended=false,decoded;
  const receiver={close(){ended=true;}};
  const dest=wire(receiver);dest.receive=value=>{decoded=value;};
  const source=wire({readyState:"open",close(){},send:data=>receiver.onmessage({data:typeof data==="string"?data:data.buffer})});
  const msg={text:"긴 문장과 카드 ✨".repeat(19000)};
  source.send(msg);assert.deepEqual(decoded,msg);
  receiver.onmessage({data:"90000000"});assert.ok(ended);
});
test("the shipped client never calls the old backend or a signaling server",async()=>{
  for(const path of await readdir("public",{recursive:true})){
    if(!/\.(?:js|html|css)$/.test(path))continue;
    const body=await readFile("public/"+path,"utf8");
    assert.doesNotMatch(body,/chatgpt\.site|\bfetch\s*\(|sendBeacon\(|new WebSocket\s*\(|\/api\/lobbies/,path);
  }
});

test("local guest can resume a protected seat without duplicating it, but cannot restore a removed seat",async t=>{
  const host=new Host(await create("0134"));
  t.after(()=>host.shutdown());
  function connect(resume){
    const line={send:m=>queueMicrotask(()=>remote.receive(m)),close:()=>line.ended?.()};
    const remote={send:m=>queueMicrotask(()=>line.receive(m)),close:()=>line.close()};
    host.attach(line);
    const g=new Guest(remote);
    g.resume=resume;
    return g;
  }
  const first=connect();
  const joined=await first.request("join",data({nickname:"가",password:"0134"}));
  const seat=first.resume;
  first.line.close();
  const second=connect(seat);
  const form=data({nickname:"가",restoreOnly:true});
  const restored=await second.request("join",form);
  assert.equal(restored.room.me.id,joined.room.me.id);
  assert.equal(host.room.info().guestCount,1);
  await host.request("remove-guest",data({memberId:joined.room.me.id,roundId:null}));
  await assert.rejects(connect(seat).request("join",form),blocked(409));
  assert.equal(host.room.info().guestCount,0);
});
test("a typing indicator cannot be kept alive just by refreshing the guest cache",async()=>{
  const line={},g=new Guest(line);
  line.receive({state:{room:{revision:1,joined:true},typing:[]}});
  line.receive({typing:[{id:"test",remainingMs:5000}]});
  assert.equal((await g.request("")).typing.length,1);
  g.receivedAt-=5001;
  assert.deepEqual((await g.request("")).typing,[]);
});
test("a large reading and two long Korean chat histories fit in one framed update",()=>{
  let result;
  const receiver={close(){throw Error("unexpected close");}};
  const dest=wire(receiver);dest.receive=value=>{result=value;};
  const source=wire({readyState:"open",bufferedAmount:0,close(){throw Error("too large");},
    send:data=>receiver.onmessage({data:typeof data==="string"?data:data.buffer})});
  const payload={notes:Array(157).fill("가".repeat(1800)),messages:Array(200).fill("라".repeat(500))};
  source.send(payload);
  assert.deepEqual(result,payload);
});
test("a failed local save leaves the previous state unchanged",async()=>{
  const r=new Room(await create(),()=>{throw Error("storage full");});
  const before=JSON.stringify(r.state);
  await assert.rejects(r.run(r.reader,"start-reader",data()),/storage full/);
  assert.equal(JSON.stringify(r.state),before);
});
