import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bindNoteEditor,createNoteSync } from "../public/note-sync.js";
import { memoTarget,deskWidths } from "../public/reading-desk.js";

import {canReadMemos,notebookEntries,floatingBounds} from "../public/memo-panel.js";

const makeTable = () => ({id:"first",spread:"five-flow",fieldId:"board",
  cards:[{number:1,image:"m09.webp",slot:0,name:"은둔자"},{number:2,image:"p03.webp",slot:1,name:"펜타클 3"}],
  slots:[{name:"과거"},{name:"연결"}]});

test("desk memo drafts follow the physical card or the position; clarifiers use the parent's slot",()=>{
  const table = makeTable();
  const [first,second] = table.cards;
  const key = memoTarget(table,first,"card").key;
  const place = memoTarget(table,first,"slot").key;
  first.slot=1; second.slot=0;
  assert.equal(memoTarget(table,first,"card").key,key);
  assert.equal(memoTarget(table,second,"slot").key,place);
  assert.equal(memoTarget(table,{number:3,parent:1},"slot").params.slot,1);
  assert.equal(memoTarget(table,{number:4,slot:null},"slot"),null);
});

function editor(notes){
  const area={value:"",ownerDocument:{activeElement:null}},indicator={},reload={},retry={},status={};
  const show=bindNoteEditor(notes,{area,indicator,reload,retry,status});
  return {area,indicator,reload,retry,status,show};
}

test("one editable row per card and position, even with no card selected",()=>{
  const table=makeTable();
  table.cards.push({parent:1,number:3,image:"m08.webp",name:"힘"});
  table.slots.push({name:"비어 있는 자리"},{extra:true,name:"미사용"});
  const cards=notebookEntries(table,"card"),slots=notebookEntries(table,"slot");
  assert.deepEqual(cards.map(x=>x.target.key),["card/m09.webp","card/m08.webp","card/p03.webp"]);
  assert.deepEqual(slots.map(x=>x.target.params.slot),[0,1,2]);
  assert.equal(slots[2].card,undefined);
  assert.equal(notebookEntries({...table,cards:[]},"card").length,0);
  assert.equal(notebookEntries({...table,cards:[]},"summary")[0].target.key,"summary");
  table.cards[0].slot=1;table.cards[1].slot=0;
  assert.deepEqual(notebookEntries(table,"card").map(x=>x.card.number),[2,1,3]);
  table.cards[0].faceUp=false;
  assert.ok(!notebookEntries(table,"card")[1].title.includes("은둔자"));
});

test("the reader and active participants can see notes, spectators cannot",()=>{
  const room={joined:true,me:{id:"guest"},active:{roundId:"r"},table:makeTable(),readingChat:{members:["a"]}};
  assert.equal(canReadMemos(room),false);
  room.readingChat.members.push("guest");
  assert.equal(canReadMemos(room),true);
  room.readingChat=null; room.me.isReader=true;
  assert.equal(canReadMemos(room),true);
  for(const field of ["active","table","joined"])assert.equal(canReadMemos({...room,[field]:null}),false);
});

test("inline edits, simultaneous drafts, concurrent changes, read-only guests and switching fields",async()=>{
  const room={me:{isReader:true},active:{roundId:"test"},table:{...makeTable(),revision:4}};
  const [one,two]=room.table.cards,writes=[];
  const notes=createNoteSync({current:()=>room,write:async data=>{
    writes.push(data);await Promise.resolve();
    const target=data.target==="card"?room.table.cards.find(c=>c.number===data.number):room.table.slots[data.slot];
    target.note=data.text;room.table.revision++;
  }});
  const card=editor(notes),slot=editor(notes);
  const refresh=()=>{
    notes.observe();
    card.show(memoTarget(room.table,one,"card"),room.me.isReader);
    slot.show(memoTarget(room.table,{slot:0},"slot"),room.me.isReader);
  };
  notes.setRefresh(refresh);refresh();
  card.area.value="카드 풀이";card.area.oninput();
  slot.area.value="자리 해석";slot.area.oninput();
  one.slot=1;two.slot=0;refresh();
  assert.equal(card.area.value,"카드 풀이");
  assert.equal(slot.area.value,"자리 해석");
  assert.equal(await notes.flushAll(),true);
  assert.deepEqual(writes.map(x=>[x.target,x.number??x.slot,x.text,x.baseText,x.fieldId]),[
    ["card",1,"카드 풀이","","board"],["slot",0,"자리 해석","","board"]
  ]);
  assert.equal(card.indicator.textContent,"저장됨");
  card.area.value="내가 입력 중";card.area.oninput();one.note="다른 창";refresh();
  assert.equal(card.indicator.hidden,true);
  assert.equal(card.area.value,"내가 입력 중");
  assert.equal(card.reload.hidden,false);
  card.reload.onclick();assert.equal(card.area.value,"다른 창");
  room.me.isReader=false;refresh();assert.ok(card.area.readOnly && card.indicator.hidden);
  room.table=null;refresh();assert.equal(card.area.value,"");assert.equal(notes.hasPending(),false);
});

test("composition, blur saving and caret whitespace follow the editor in its own window",async()=>{
  const room={me:{isReader:true},active:{roundId:"r1"},table:{...makeTable(),revision:1}};
  const [one,two]=room.table.cards,writes=[];
  const gate=Promise.withResolvers();
  const notes=createNoteSync({current:()=>room,write:async data=>{
    writes.push(data);await gate.promise;
    room.table.cards.find(c=>c.number===data.number).note=data.text;
  }});
  const first=editor(notes),second=editor(notes),area=first.area;
  const show=()=>{
    first.show(memoTarget(room.table,one,"card"),true);
    second.show(memoTarget(room.table,two,"card"),true);
  };
  notes.setRefresh(show);show();
  area.ownerDocument.activeElement=area;
  area.oncompositionstart();area.value="첫 장 풀이";area.oninput({isComposing:true});
  area.ownerDocument.activeElement=null;
  const saving=area.onblur();assert.equal(writes.length,1);
  gate.resolve();await saving;await notes.flushAll();show();
  assert.equal(second.area.value,"");assert.equal(one.note,"첫 장 풀이");assert.equal(two.note,undefined);
  area.ownerDocument={activeElement:area};area.value+="\n";show();
  assert.equal(area.value,"첫 장 풀이\n");
  area.ownerDocument.activeElement=null;show();assert.equal(area.value,one.note);
});

test("all reading desk elements and scripts are present once in the public table",()=>{
  const html=readFileSync(new URL("../public/table.html",import.meta.url),"utf8").replaceAll("\r\n","\n");
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  for(const id of ["wide-fan","desk-remaining","wide-chat","desk-menu","wide-draw","cards-private","cards-public","chat-show","chat-attach","back-home","queue-toggle","desk-divider","desk-note","desk-note-empty","memo-toggle","memo-attach","memo-return","memo-enlarge","memo-detach","memo-close","memo-drag","field-visibility","room-chat","note-card","note-slot","note-summary","field-lock","reversal-switch","direction-badge","rotate-90","rotate","reader-settings"])assert.ok(ids.includes(id),id);
  assert.doesNotMatch(html,/id="deck-menu"|덱 펼쳐서 고르기/);
  assert.match(html,/id="wide-fan".*\n\s*<button id="wide-draw"[^>]+>한 장 뽑기/);
  assert.match(html,/id="cards-public"[^>]+aria-pressed="true"/);
  assert.match(html.match(/<details id="room-management"[\s\S]+?<\/details>/)[0],/id="invite-room"/);
  assert.match(html.match(/<header class="board-head">[\s\S]+?<\/header>/)[0],/id="reversal-switch"/);
  assert.match(html,/id="rotate-90".*90° 회전.*\n.*id="rotate".*180° 회전/);
  assert.doesNotMatch(readFileSync(new URL("../public/client.js",import.meta.url),"utf8"),/정·역 전환/);
  assert.match(html,/reading-desk\.css/);
  assert.match(html,/<button [^>]*id="back-home"[^>]*aria-haspopup="dialog"/);
  assert.doesNotMatch(html,/목록 · 도구|id="move"|id="point-card"|Shift \+ 클릭/);
  assert.match(html,/id="reversal-switch"[^>]+role="switch"[^>]+aria-label="역방향 사용"/);
  for(const f of ["client.js","room-panel.js","room-chat.js","reading-desk.js","memo-panel.js"]){
    const source=readFileSync(new URL("../public/"+f,import.meta.url),"utf8");
    for(const m of source.matchAll(/\$\("([\w-]+)"\)/g)){
      if(["wide-draw","desk-extras"].includes(m[1]))continue;
      assert.ok(ids.includes(m[1]),f+": "+m[1]);
    }
  }
});
test("desktop chat leaves space for cards and the floating notebook stays in the field",()=>{
  for(const width of [1030,1200,1366,1536,1920,2560]){
    const {max,min,normal}=deskWidths(width);
    assert.ok(width-max-16>=560);
    assert.ok(min<=normal && normal<=max);
  }
  for(const [width,height] of [[300,280],[600,360],[980,620],[1600,1050]]){
    const start=floatingBounds(width,height,50,null);
    assert.equal(Math.round(start.x+start.w),width-(width<500?4:10));
    for(const expanded of [true,false]){
      const box=floatingBounds(width,height,50,{x:9999,y:9999,w:720,h:900},expanded);
      assert.ok(box.x>=0&&box.y>=50&&box.x+box.w<=width&&box.y+box.h<=height);
    }
  }
});
