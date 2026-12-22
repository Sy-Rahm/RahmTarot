import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CAP,policy,Meter,throttled} from '../relay/policy.mjs';
import {channel,identity,secret} from '../src/relay/protocol.js';
import {limitViews} from '../src/relay/views.js';
function fixture(){
 const data=new Map();let count=0;
 const kv={get:key=>structuredClone(data.get(key)),put:(key,val)=>{count++;data.set(key,structuredClone(val))}};
 let now=Date.UTC(2026,11,21,23,59,58);
 const open=()=>new Meter(kv,()=>now);
 return {open,advance:()=>now+=3000,rows:()=>count};
}
for(const key of Object.keys(CAP)){
 test('Exact policy thresholds, including equality and independent limit on '+key,()=>{
  for(const [pct,live,canCreate,canJoin,canSend] of [[0,'open',true,true,true],[69,'open',true,true,true],[70,'warn',true,true,true],[89,'warn',true,true,true],[90,'hold',false,true,true],[94,'hold',false,true,true],[95,'drain',false,false,true],[99,'drain',false,false,true],[100,'off',false,false,false]]){
   const p=policy({opens:0,messages:0,bytes:0,[key]:Math.ceil(CAP[key]*pct/100)});
   assert.deepEqual([p.live,p.canCreate,p.canJoin,p.canSend],[live,canCreate,canJoin,canSend]);
  }
  const m=fixture().open();m.change('open');
  assert.ok(m.take({[key]:CAP[key]-1}));
  assert.equal(m.take({[key]:2}),false);
  assert.equal(m.status().counted[key],CAP[key]-1);
  assert.ok(m.take({[key]:1}));assert.equal(m.status().live,'off');
  m.change('open');assert.equal(m.status().live,'off');
 });
}
test('Off by default. Hold, drain, off do not silently reopen at 09:00 KST',()=>{
 const {open,advance}=fixture(),m=open();
 assert.equal(m.status().live,'off');m.change('open');m.take({messages:580000});
 assert.equal(m.status().live,'drain');
 m.change('hold');advance();assert.equal(m.status().counted.messages,0);assert.equal(m.status().live,'hold');
 m.change('drain');assert.equal(m.status().canJoin,false);assert.ok(m.status().canSend);
 m.change('off');assert.equal(open().status().canSend,false);assert.throws(()=>m.change('unknown'));
});
test('Durable reservation cannot return credit after hibernation or crash',()=>{
 const {open}=fixture(),m=open();m.change("open");m.take({messages:111,bytes:1875,opens:21});
 const s=m.status(),next=open().status();
 for(const k of Object.keys(CAP)){assert.ok(next.counted[k]>=s.counted[k]);assert.equal(next.counted[k],s.reserved[k])}
 assert.throws(()=>m.take({bytes:-1}));assert.throws(()=>m.take({fake:5000}));
});
test('Block reservation reduces SQLite writes on 600,000 incoming frames',()=>{
 const {open,rows}=fixture(),m=open();m.change('open');
 for(let i=0;i<600000;i++)assert.ok(m.take({messages:1,bytes:256}));
 assert.ok(rows()<5000);assert.equal(m.status().live,"off");assert.ok(!m.take({messages:1}));
});
test('Message bursts and byte bursts throttled independently, reset by minute',()=>{
 const c={role:'guest'};for(let i=0;i<150;i++)assert.ok(!throttled(c,400,1));
 assert.ok(throttled(c,1,1));assert.ok(!throttled(c,1,60001));assert.ok(throttled(c,1048576,60002));
});
test('HPKE preserves per-peer messages; receiver rejects a tampered frame',async()=>{
 const g=await identity(),r=await identity(),nonce=secret();
 const sender=await channel(g,r.pub,nonce,'guest'),reader=await channel(r,g.pub,nonce,'reader');
 const first=await sender.seal({x:"테스트 메시지"});
 assert.ok(!first.includes('테스트'));assert.deepEqual(await reader.open(first),{x:"테스트 메시지"});
 const msg=await reader.seal({room:'a'.repeat(150000)});
 assert.equal((await sender.open(msg)).room.length,150000);
 const changed=await sender.seal({x:2});
 await assert.rejects(reader.open((changed[0]==='x'?'y':'x')+changed.slice(1)));
});
test('The idle view is cached for at most 3.5 seconds, writes are sent immediately',async()=>{
 let current=0,calls=0;const v={request:async(op,data)=>{calls++;if(op==="view")assert.equal(data.revision,3);return {same:true,offlineGuestIds:[]}}};
 limitViews(v,{revision:3},()=>current);
 current=21000;await v.request('view');current+=1200;assert.equal((await v.request('view')).room.revision,3);assert.equal(calls,1);
 current+=2600;await v.request('view');assert.equal(calls,2);await v.request('chat',{text:'예시'});assert.equal(calls,3);
});
import {encodeUpdates,decodeUpdates} from '../src/relay/updates.js';
test('Diff sends only changed projected fields and removes hidden notes; sessions never reuse a cached projection',()=>{
 const encode=encodeUpdates(),restore=decodeUpdates(),me={id:'guest',isReader:false},pad='x'.repeat(800);
 const before={id:'room',revision:1,me,pad,notes:'visible'};
 const after={id:'room',revision:2,me,pad,position:2};
 const first=restore(encode({state:{room:before}}));assert.deepEqual(first.state.room,before);
 first.state.room.pad='mutated locally';
 const msg=encode({state:{room:after}});assert.ok(msg.state.diff);
 assert.equal(JSON.stringify(msg).includes('visible'),false);assert.equal(JSON.stringify(msg).includes(pad),false);
 assert.throws(()=>decodeUpdates()(structuredClone(msg)));
 assert.deepEqual(restore(msg).state.room,after);
 assert.throws(()=>encode({state:{room:{...after,me:{isReader:true}}}}));
});
test("Final byte and oversized last frame stop all relaying, including after sleep",()=>{
 for(const size of [12,13,5000]){
  const f=fixture(),m=f.open();m.change("open");
  m.take({bytes:CAP.bytes-13});assert.ok(m.takeBody(1));
  assert.equal(m.takeBody(size),false);assert.equal(m.status().counted.bytes,CAP.bytes);
  assert.equal(f.open().status().live,"off");
  f.advance();assert.equal(m.status().live,"open");assert.ok(m.takeBody(size));
 }
});
