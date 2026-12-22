import test from "node:test";
import assert from "node:assert/strict";
import { createNoteSync,bindNoteEditor } from "../src/note-sync.js";
import { memoTarget } from "../src/reading-desk.js";

function fixture(t){
  const room={id:"room",active:{roundId:"r1"},me:{isReader:true},table:{id:"t",fieldId:"field",revision:3,
    cards:[{number:3,image:"cups.webp",slot:0,note:""}],spread:"five-flow",slots:[{name:"과거",note:""}]}};
  const target=(kind="card")=>memoTarget(room.table,room.table.cards[0],kind);
  const writes=[],messages=[];
  const network={before:async()=>{}};
  const notes=createNoteSync({current:()=>room,notify:m=>messages.push(m),write:async data=>{
    writes.push(data);
    await network.before(data);
    const {entry}=target(data.target);
    if(data.fieldId!==room.table.fieldId || data.baseText!==entry.note)throw Error("conflict");
    entry.note=data.text;
    room.table.revision++;
    notes.observe();
  }});
  t.after(()=>{room.active=null;notes.observe();});
  return {room,target,writes,notes,network,messages};
}

test("debounce both note surfaces and flush a blur without splitting Korean input",async t=>{
  t.mock.timers.enable({apis:["setTimeout","Date"]});
  const {notes,writes,target}=fixture(t);
  const previous=Object.getOwnPropertyDescriptor(globalThis,"document");
  Object.defineProperty(globalThis,"document",{value:{},configurable:true});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,"document",previous);else delete globalThis.document;});
  const editor=()=>{
    const area={value:""},indicator={},retry={};
    const display=bindNoteEditor(notes,{area,indicator,retry,reload:{},status:{}});
    return {area,indicator,retry,render:()=>display(target(),true)};
  };
  const a=editor(),b=editor();
  const render=()=>{a.render();b.render();};
  notes.setRefresh(render);render();
  document.activeElement=a.area;
  a.area.oncompositionstart();
  a.area.value="ㅎ";a.area.oninput({isComposing:true});
  t.mock.timers.tick(500);
  a.area.value="하";a.area.oninput({isComposing:true});
  t.mock.timers.tick(500);
  a.area.value="한";a.area.oninput({isComposing:true});
  t.mock.timers.tick(450);
  assert.equal(writes.length,0);
  a.area.value="한";a.area.oncompositionend();
  a.area.value="한 장 ";a.area.oninput();
  assert.equal(b.area.value,"한 장 ");
  t.mock.timers.tick(300);
  assert.equal(writes.length,1);
  assert.equal(await notes.flushAll(),true);
  assert.equal(a.area.value,"한 장 ");
  assert.equal(b.area.value,"한 장");
  assert.equal(a.indicator.textContent,"저장됨");
  document.activeElement=b.area;
  b.area.value="한 장 더";b.area.oninput();
  assert.equal(a.area.value,"한 장 더");
  await b.area.onblur();
  assert.deepEqual(writes.map(w=>[w.baseText,w.text]),[["","한 장"],["한 장","한 장 더"]]);
  b.area.value="";b.area.oninput();
  await b.area.onblur();
  assert.equal(target().entry.note,"");
});

test("the final Korean syllable saves without compositionend, another keystroke or blur",async t=>{
  t.mock.timers.enable({apis:["setTimeout","Date"]});
  const {notes,writes,target}=fixture(t);
  const previous=Object.getOwnPropertyDescriptor(globalThis,"document");
  const area={value:""},indicator={};
  Object.defineProperty(globalThis,"document",{value:{activeElement:area},configurable:true});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,"document",previous);else delete globalThis.document;});
  const display=bindNoteEditor(notes,{area,indicator,retry:{},reload:{},status:{}});
  for(const kind of ["card","slot"]){
    const render=()=>display(target(kind),true);
    notes.setRefresh(render);
    render();
    const baseline=writes.length;
    area.oncompositionstart();
    area.value="새로운 기회";area.oninput({isComposing:true});
    assert.equal(indicator.textContent,"입력 중");
    t.mock.timers.tick(599);
    assert.equal(writes.length,baseline);
    t.mock.timers.tick(1);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(target(kind).entry.note,"새로운 기회");
    assert.equal(indicator.textContent,"저장됨");
    assert.equal(notes.hasPending(),false);
    assert.equal(area.value,"새로운 기회");
    area.oncompositionend();area.oninput({isComposing:false});
    t.mock.timers.tick(2000);
    assert.equal(writes.length,baseline+1);
  }
});

test("composition without an end event survives either order of the previous response and the idle deadline",async t=>{
  t.mock.timers.enable({apis:["setTimeout","Date"]});
  for(const firstResponse of [100,900]){
    const {notes,network,writes,target}=fixture(t);
    const gate=Promise.withResolvers();
    network.before=()=>gate.promise;
    notes.input(target(),"과거");
    t.mock.timers.tick(300);
    assert.equal(writes.length,1);
    notes.input(target(),"과거와 현재",true);
    t.mock.timers.tick(firstResponse);
    gate.resolve();
    await new Promise(resolve=>setImmediate(resolve));
    if(firstResponse<600){
      assert.equal(writes.length,1);
      assert.equal(notes.view(target()).text,"과거와 현재");
      t.mock.timers.tick(600-firstResponse);
      await new Promise(resolve=>setImmediate(resolve));
    }
    assert.deepEqual(writes.map(w=>[w.baseText,w.text]),[["","과거"],["과거","과거와 현재"]]);
    assert.equal(notes.view(target()).label,"저장됨");
    assert.equal(notes.hasPending(),false);
  }
});

test("a missing compositionend cannot prevent a forced save before export or hide",async t=>{
  t.mock.timers.enable({apis:["setTimeout","Date"]});
  const {notes,writes,target}=fixture(t);
  notes.input(target("slot"),"마지막 풀이",true);
  assert.equal(await notes.flushAll(),true);
  assert.equal(target("slot").entry.note,"마지막 풀이");
  t.mock.timers.tick(3000);
  assert.equal(writes.length,1);
  notes.input(target("slot"),"",true);
  t.mock.timers.tick(600);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(target("slot").entry.note,"");
  assert.equal(notes.hasPending(),false);
});

test("rapid edits are coalesced at 300 ms and delivered within a continuous typing run",async t=>{
  t.mock.timers.enable({apis:["setTimeout","Date"]});
  const {notes,target,writes}=fixture(t);
  notes.input(target(),"첫");
  t.mock.timers.tick(220);
  notes.input(target(),"첫 줄");
  t.mock.timers.tick(299);
  assert.equal(writes.length,0);
  t.mock.timers.tick(1);
  assert.equal(writes.length,1);
  await notes.flushAll();
  for(let n=0;n<6;n++){notes.input(target(),"계속 입력 "+n);t.mock.timers.tick(200);}
  assert.equal(writes.length,2);
  await notes.flushAll();
  assert.equal(target().entry.note,"계속 입력 5");
});

test("editing or undoing during an in-flight save always commits the last text in order",async t=>{
  for(const final of ["처음 입력 후 계속",""]){
    const {notes,writes,target,network}=fixture(t);
    const gate=Promise.withResolvers();
    network.before=()=>gate.promise;
    notes.input(target(),"처음 입력");
    const first=notes.flushAll();
    notes.input(target(),"처음 입력 후");
    notes.input(target(),final);
    assert.equal(notes.view(target()).text,final);
    const second=notes.flushAll();
    assert.equal(writes.length,1);
    gate.resolve();
    assert.deepEqual(await Promise.all([first,second]),[true,true]);
    assert.deepEqual(writes.map(w=>[w.revision,w.baseText,w.text]),[[3,"","처음 입력"],[4,"처음 입력",final]]);
    assert.equal(target().entry.note,final);
    assert.equal(notes.hasPending(),false);
  }
});

test("a competing edit wins and network failure leaves a retryable draft",async t=>{
  const {notes,writes,target,network,messages}=fixture(t);
  notes.input(target(),"내 초안");
  network.before=async()=>{throw Error("offline");};
  assert.equal(await notes.flushAll(),false);
  assert.equal(notes.view(target()).text,"내 초안");
  assert.ok(notes.view(target()).failed);
  assert.deepEqual(messages,["메모 저장에 실패했습니다. 작성한 내용은 현재 탭에 남아 있습니다."]);
  network.before=async()=>{};
  assert.ok(await notes.flushAll());
  notes.input(target(),"다음 초안");
  network.before=async()=>{target().entry.note="다른 창";};
  assert.equal(await notes.flushAll(),false);
  assert.equal(notes.view(target()).conflict,true);
  assert.equal(notes.view(target()).text,"다음 초안");
  assert.equal(await notes.flushAll(),false);
  assert.equal(writes.length,3);
  notes.discard(target().key);
  assert.equal(notes.view(target()).text,"다른 창");
});

test("an interrupted note can be restored only for the same participant seats by its author",async t=>{
  const {notes,room,writes,target,messages}=fixture(t);
  const pair=[{id:"a"},{id:"b"}];
  room.table.participants=pair;
  notes.input(target("slot"),"소금별의 기록");
  room.table.participants=[{id:"a"},{id:"c"}];
  room.table.fieldId="new-field";notes.observe();
  const [item]=notes.recovered();
  assert.equal(item.text,"소금별의 기록");
  assert.equal(notes.view(target("slot")).text,"");
  assert.ok(messages.at(-1).includes("초안"));
  assert.equal(notes.recover(item),false);
  await notes.flushAll();
  assert.equal(writes.length,0);
  room.table.participants=pair;
  room.table.fieldId="back";
  room.table.slots[0].note="다른 탭";
  notes.observe();
  assert.equal(notes.recover(item),false);
  room.table.slots[0].note="";
  assert.equal(notes.recover(item),true);
  assert.equal(await notes.flushAll(),true);
  assert.equal(writes[0].fieldId,"back");assert.equal(writes[0].text,"소금별의 기록");
  assert.equal(notes.recovered().length,0);
});

test("changing reader or question clears local recovery and never resubmits the previous text",async t=>{
  for(const end of ["reader","round"]){
    const {notes,room,writes,target}=fixture(t);
    notes.input(target(),"탭 안에만 남는 기록");
    room.table.fieldId="other";notes.observe();
    const [item]=notes.recovered();
    assert.ok(item);
    if(end==="reader")room.me.isReader=false;else room.active.roundId="new";
    notes.observe();
    assert.deepEqual(notes.recovered(),[]);
    assert.equal(notes.recover(item),false);
    assert.equal(writes.length,0);
  }
});

test("changing spread, drawing again, changing field or reader cannot redirect a pending note",async t=>{
  const {notes,writes,room,target}=fixture(t);
  const original=room.table.cards[0];
  notes.input(target(),"따라가는 풀이");notes.input(target("slot"),"그 자리에 남는 풀이");
  room.table.cards=[];room.table.spread="other";notes.observe();
  assert.ok(await notes.flushAll());
  assert.equal(writes.length,0);
  room.table.cards=[{...original,number:7}];notes.observe();
  assert.ok(await notes.flushAll());
  assert.deepEqual(writes.map(w=>w.number),[7]);
  assert.equal(target("slot").entry.note,"");
  room.table.spread="five-flow";notes.observe();
  assert.ok(await notes.flushAll());
  assert.equal(target("slot").entry.note,"그 자리에 남는 풀이");
  notes.input(target(),"수정 중");
  room.table.fieldId="new";notes.observe();
  assert.ok(await notes.flushAll());
  notes.input(target(),"다른 필드");
  room.me.isReader=false;notes.observe();
  notes.input(target(),"권한 없음");
  assert.ok(await notes.flushAll());
  assert.equal(writes.length,2);
});
