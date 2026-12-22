import test from "node:test";
import assert from "node:assert/strict";
import {Room,createRoom} from "../src/engine/room.js";
import {visibleMessage} from "../src/engine/chat.js";
import {Authority} from "../src/room/authority.mjs";
import {chatOutbox} from "../src/chat-outbox.js";

const data=(fields={})=>({actionId:crypto.randomUUID(),...fields});
async function setup(){
  const room=new Room(await createRoom({name:"연습",nickname:"리더",capacity:6}));
  const join=async nickname=>{
    const key=crypto.randomUUID();
    const {room:view}=await room.run(key,"join",data({nickname}));
    return {key,id:view.me.id};
  };
  const reader={key:room.reader,id:room.snapshot(room.reader).room.me.id};
  const [a,b,c]=await Promise.all(["가","나","다"].map(join));
  const view=who=>room.snapshot(who.key).room;
  const run=(who,op,args)=>room.run(who.key,op,data(args));
  const payload=(who,text)=>{
    const {active,readingChat}=view(who);
    const id=readingChat?.id||"";
    return data({text,audienceId:id,instant:true,...(id&&active.privateField
      ?{channel:"reading",threadId:id}:{channel:"waiting"})});
  };
  const send=(who,text)=>room.run(who.key,"chat",payload(who,text));
  const start=async(privateField=true)=>{
    await run(a,"queue",{question:"숨긴 질문"});
    await run(reader,"next",{memberId:a.id,privateField});
  };
  const action=()=>{
    const {active,table}=view(reader);
    return {roundId:active.roundId,revision:table.revision,fieldId:table.fieldId};
  };
  return {room,reader,a,b,c,join,view,run,send,payload,start,action};
}

test("public and private rows survive a finish, a later round and a reconnect, with the original audience",async()=>{
  const {room,reader,a,b,join,view,run,send,payload,start,action}=await setup();
  await send(b,"시작 전");
  const stale=payload(a,"전환 직전");
  await start();
  await assert.rejects(room.run(a.key,"chat",stale),{status:409});
  await assert.rejects(run(a,"chat",{channel:"waiting",text:"잘못된 전송"}),{status:409});
  await run(a,"typing",{...payload(a,""),typing:true});
  assert.equal(room.snapshot(b.key).typing.length,0);
  assert.equal(room.snapshot(reader.key).typing.length,1);
  const old=payload(a,"이전 전송 대상");
  const pushed=[];
  room.onMessage=msg=>pushed.push(msg);
  const request=payload(a,"비공개 답변"),rev=view(a).screenRevision;
  const receipt=await room.run(a.key,"chat",request);
  assert.deepEqual(await room.run(a.key,"chat",request),receipt);
  assert.equal(pushed.length,1);
  assert.equal(visibleMessage(pushed[0],b.id),null);
  assert.equal(receipt.chat.private,true);
  assert.equal("recipients" in receipt.chat,false);
  assert.equal(view(a).screenRevision,rev);
  assert.equal(room.snapshot(reader.key).typing.length,0);
  await send(b,"대기자 메시지");
  await run(reader,"visibility",{...action(),privateField:false,shareMemos:true});
  await assert.rejects(room.run(a.key,"chat",old),{status:409});
  await send(reader,"공개 답변");
  await run(reader,"finish",action());
  await room.resumed(a.id);
  await start(false);
  await send(a,"두 번째 질문 중");
  assert.deepEqual(view(a).messages.filter(m=>!m.system).map(m=>m.text),
    ["시작 전","비공개 답변","대기자 메시지","공개 답변","두 번째 질문 중"]);
  assert.deepEqual(view(a).messages.filter(m=>m.boundary).map(m=>m.text),["질문 시작","질문 종료","질문 시작"]);
  assert.doesNotMatch(JSON.stringify(view(b)),/숨긴 질문|비공개 답변|recipients/);
  assert.deepEqual(view(b).messages.filter(m=>!m.system).map(m=>m.text),
    ["시작 전","대기자 메시지","공개 답변","두 번째 질문 중"]);
  await run(reader,"finish",action());
  await run(a,"leave",{memberId:a.id,roundId:null});
  const newA=await join("가");
  assert.notEqual(newA.id,a.id);
  assert.doesNotMatch(JSON.stringify(view(newA)),/비공개 답변/);
  assert.throws(()=>room.history(a.key,999),{status:403});
});

test("replacing a group participant only changes access to future rows",async()=>{
  const {room,reader,a,b,c,view,run,send,payload,start,action}=await setup();
  await start();
  await send(a,"둘만");
  const assign=memberIds=>run(reader,"board",{...action(),type:"arrange",spread:"group-2-mutual",memberIds});
  await assign([a.id,b.id]);
  await send(b,"첫 조합");
  const stale=payload(b,"보내지 않음");
  await assign([b.id,c.id]);
  await assert.rejects(room.run(b.key,"chat",stale),{status:409});
  await send(c,"둘째 조합");
  await assign([a.id,c.id]);
  await send(reader,"셋째 조합");
  await run(reader,"finish",action());
  const lines=who=>view(who).messages.filter(m=>!m.system).map(m=>m.text);
  assert.deepEqual(lines(a),["둘만","첫 조합","둘째 조합","셋째 조합"]);
  assert.deepEqual(lines(b),["첫 조합","둘째 조합"]);
  assert.deepEqual(lines(c),["둘째 조합","셋째 조합"]);
});

test("page history after hundreds of interleaved lines without exposing private entries",async()=>{
  const {room,reader,a,b,view,run,start,action}=await setup();
  await start();
  const threadId=view(a).readingChat.id;
  for(let i=0;i<264;i++){
    const pub=i%2===0;
    await run(pub?b:a,"chat",{instant:true,text:(pub?"공개":"숨김")+i,
      ...(pub?{audienceId:"",channel:"waiting"}:{channel:"reading",threadId,audienceId:threadId})});
  }
  await run(reader,"finish",action());
  for(const [who,total] of [[reader,264],[a,264],[b,132]]){
    let {messages,older}=view(who);
    assert.equal(messages.length,50);
    while(older){
      const {history}=room.history(who.key,messages[0].seq);
      assert.ok(history.messages.length>0&&history.messages.length<=50);
      messages=[...history.messages,...messages];
      older=history.older;
    }
    assert.ok(messages.every((m,i)=>!i||m.seq>messages[i-1].seq));
    assert.equal(messages.filter(m=>!m.system).length,total);
    if(who===b)assert.doesNotMatch(JSON.stringify(messages),/숨김|recipients|질문 시작|질문 종료/);
  }
  assert.throws(()=>room.history(b.key,-1),{status:400});
});

test("seven quick messages pass and a rate-limited send can retry with its original ID",async()=>{
  let now=1000;
  const auth=new Authority({now:()=>now}),owner=auth.claim(auth.mint());
  const {token,room}=await auth.create(owner.token,{name:"채팅",nickname:"리더"},"local");
  const send=d=>auth.run(room.id,"chat",token,d,"local");
  const messages=Array.from({length:11},(_,i)=>data({instant:true,channel:"waiting",audienceId:"",text:String(i)}));
  for(const m of messages.slice(0,10)){await send(m);now+=80;}
  await assert.rejects(send(messages[10]),{status:429,retryAfter:2200});
  now+=2250;
  const sent=await send(messages[10]);
  assert.deepEqual(await send(messages[10]),sent);
  assert.equal(sent.chat.seq,11);
  assert.equal((await auth.run(room.id,"history",token,{before:12},"local")).history.messages.length,11);
  await auth.run(room.id,"close",token,data(),"local");
  await assert.rejects(auth.run(room.id,"history",token,{before:12},"local"),{status:404});
});

test("local echo precedes the request and retries stop when the audience changes",async()=>{
  let now=0,wake,order=[];
  const out=chatOutbox({
    now:()=>now,set:(fn,delay)=>{wake=()=>{now+=delay;fn()};return 1},clear:t=>{if(t)wake=undefined},
    changed:force=>{if(force)order.push("shown")},
    send:async d=>{order.push(d.actionId);if(order.length<3)throw Object.assign(Error(),{status:503});return {chat:d}},
    delivered:()=>order.push("confirmed")
  });
  const m=data({text:"한 줄"});
  out.submit(m,m);
  await Promise.resolve();
  assert.deepEqual(order,["shown",m.actionId]);
  wake();
  await Promise.resolve();
  assert.deepEqual(order,["shown",m.actionId,m.actionId,"confirmed"]);
  assert.equal(out.pending.length,0);
  out.submit(data(),data());
  assert.equal(typeof wake,"function");
  assert.ok(out.scopeChanged());
  assert.equal(wake,undefined);
  assert.equal(out.pending.length,0);
  out.dispose();
});

import {encodeUpdates,decodeUpdates} from "../src/relay/updates.js";
test("a sliding page only retransmits new rows of the same authorized view",()=>{
  const encode=encodeUpdates(),decode=decodeUpdates();
  const page=(revision,seqs,who="one")=>({state:{room:{id:"room",me:{id:who},revision,
    messages:seqs.map(seq=>({seq,text:"내용 "+seq+"x".repeat(64)}))}}});
  const initial=page(1,[1,3,7]);
  decode(encode(initial,true));
  const delta=encode(page(2,[3,7,9]),true);
  assert.deepEqual(delta.state.diff.rows,{skip:1,add:page(2,[9]).state.room.messages});
  assert.doesNotMatch(JSON.stringify(delta),/내용 3|내용 7/);
  assert.deepEqual(decode(delta),page(2,[3,7,9]));
  assert.deepEqual(decode(encode(page(3,[9,11,13]),true)),page(3,[9,11,13]));
  assert.deepEqual(decode(encode(page(4,[11,13,14]))),page(4,[11,13,14]));
  const other=encode(page(5,[2,9,11],"other"),true);
  assert.ok(!other.state.diff);
  assert.deepEqual(decode(other),page(5,[2,9,11],"other"));
});
