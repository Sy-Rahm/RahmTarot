import {bindRoom,dispatch} from "../src/guest/transport.js";
import { loadMacros,saveMacros,expandMacro,showMacros } from "../src/macros.js";
import { memoGroups } from "../src/memo-panel.js";
import { weekFit } from "../src/card-layout.js";
import { clearDownloadHistory,addSaveWarning,refreshSaveWarning } from "../src/download-history.js";
import test from "node:test";
import assert from "node:assert/strict";
import { savedGuide,saveGuide,suggestedGuide } from "../src/reader-guide.js";
import { preferences,toggleFavorite,rememberSpread,rankSpreads } from "../src/spread-preferences.js";
import { markDownload,missingDownloads } from "../src/download-history.js";

function storage(t){
  const prev=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  const store=new Map();
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{
    getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)
  }});
  t.after(()=>{if(prev)Object.defineProperty(globalThis,"localStorage",prev);else delete globalThis.localStorage;});
}
const sample=()=>({id:"deadbeef",me:{isReader:true,nickname:"시람"},reader:{nickname:"시람"},
  active:{roundId:"first",question:"오늘의 조언"},table:{spread:"one",spreads:[{id:"one",count:1,name:"한 장 조언"}],
    cards:[{number:1,slot:0,image:"a",name:"달",x:0.5,y:0.5,faceUp:true}],slots:[{name:"조언"}]}});

test("guide text stays local to each reader and chooses the selected spread before common text",t=>{
  storage(t);
  const room=sample();
  assert.match(suggestedGuide(room),/한 장 조언/);
  assert.equal(saveGuide("시람","","인사말"),true);
  assert.equal(suggestedGuide(room),"인사말");
  saveGuide("시람","one","한 장만 뽑아 주세요.");
  assert.equal(suggestedGuide(room),"한 장만 뽑아 주세요.");
  assert.equal(savedGuide("다른 리더","one"),"");
  saveGuide("시람","one","");
  assert.equal(suggestedGuide(room),"인사말");
});
test("only manual favorites affect ranking, the recent filter retains its own history",t=>{
  storage(t);
  ["a","b","c","d","b","order"].forEach(rememberSpread);
  toggleFavorite("c");toggleFavorite("a");
  const items=["e","d","c","a","b"].map(id=>({id}));
  assert.deepEqual(preferences().recent,["b","d","c"]);
  assert.deepEqual(rankSpreads(items,preferences()).map(s=>s.id),["a","c","e","d","b"]);
  rememberSpread("e");rememberSpread("b");
  assert.deepEqual(rankSpreads(items,preferences()).map(s=>s.id),["a","c","e","d","b"]);
  toggleFavorite("c");
  assert.deepEqual(preferences().favorites,["a"]);
});
test("only downloaded and unchanged file contents count; field reset preserves question and summary",()=>{
  const room=sample();
  assert.deepEqual(missingDownloads(room),["PNG","TXT"]);
  assert.deepEqual(missingDownloads(room,true),["PNG"]);
  markDownload(room,"png");markDownload(room,"txt");
  room.table.locked=true;room.table.revision=10;room.highlight=1;
  assert.deepEqual(missingDownloads(room),[]);
  room.table.summary="총평";
  assert.deepEqual(missingDownloads(room),["TXT"]);
  assert.deepEqual(missingDownloads(room,true),[]);
  room.table.cards[0].note="달의 의미";
  assert.deepEqual(missingDownloads(room,true),["TXT"]);
  markDownload(room,"txt");
  room.table.cards[0].x=0.3;
  assert.deepEqual(missingDownloads(room),["PNG"]);
  markDownload(room,"png");
  room.table.cards[0].note="";
  assert.deepEqual(missingDownloads(room),["TXT"]);
  room.me.isReader=false;assert.deepEqual(missingDownloads(room),[]);
});

import { setupReaderGuide } from "../src/reader-guide.js";
import { setupHighlight } from "../src/pointing.js";

function mockGlobals(t,props){
  for(const [key,value] of Object.entries(props)){
    const prev=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>{if(prev)Object.defineProperty(globalThis,key,prev);else delete globalThis[key];});
  }
}

test("previewing and saving never sends a guide; only a matching reading thread receives explicit sends", async t=>{
  storage(t);
  const room=sample();
  room.readingChat={id:"initial",members:["reader","participant"]};
  room.members=[{isReader:true,id:"reader"},{id:"participant",nickname:"별"},{id:"waiting",nickname:"달"}];
  const calls=[],root={addEventListener(type,fn){root[type]=fn;}},dialog={open:true,close(){this.open=false;}};
  const node=()=>({children:[],append(...items){this.children.push(...items);},setAttribute(){},focus(){},isConnected:true});
  mockGlobals(t,{
    document:{getElementById:id=>id==="dialog"?dialog:root,createElement:node},
    Option:class {},
  });
  bindRoom(room.id,{request:async(op,data)=>{assert.equal(op,"chat");calls.push(data);return {room};}});
  let preview;
  setupReaderGuide({request:dispatch,current:()=>room,modal:(title,form)=>{preview=form;},acceptRoom:()=>{},notify:()=>{}});
  const open=()=>root.click({target:{closest:()=>true}});
  open();
  const [intro,,area,,actions]=preview.children;
  assert.match(intro.textContent,/별/);assert.doesNotMatch(intro.textContent,/달/);
  area.value="안내";area.oninput();actions.children[1].onclick();
  assert.equal(calls.length,0);
  room.readingChat.id="new";
  await actions.children[2].onclick();
  assert.equal(calls.length,0);
  open();await preview.children[4].children[2].onclick();
  assert.equal(calls.length,1);assert.equal(calls[0].channel,"reading");
  assert.equal(calls[0].threadId,"new");assert.equal(calls[0].text,"안내");
});
test("reader highlight coalesces rapid clicks and ignores guest selections",async t=>{
  const room=sample(), requests=[], pending=[];
  room.table.locked=true;room.table.fieldId="f";room.table.cards.push({number:2},{number:3});
  bindRoom(room.id,{request:async(op,data)=>{
    requests.push([op,data]);
    return new Promise(resolve=>pending.push(()=>resolve({room:{...room,highlight:data.number}})));
  }});
  const select=setupHighlight({request:dispatch,current:()=>room,acceptRoom:next=>Object.assign(room,next),notify:assert.fail});
  const first=select(1);
  select(2);select(3);
  assert.equal(requests.length,1);
  assert.equal(requests[0][0],"highlight");
  pending.shift()();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(requests.map(r=>r[1].number),[1,3]);
  pending.shift()();await first;
  assert.equal(room.highlight,3);
  const clear=select(null);pending.shift()();await clear;
  assert.equal(room.highlight,null);
  room.me.isReader=false;await select(2);
  assert.equal(requests.length,3);
});

test("reader presets support custom numbering, spread lists and the main position of a clarifier",t=>{
  storage(t);
  const room=sample(), card=room.table.cards[0];
  room.active.nickname="달빛";
  const custom=[{title:"리딩",text:"{질문자}님, n번 카드 {카드명} \u00b7 {자리}"}];
  assert.equal(saveMacros("시람",custom),true);
  assert.deepEqual(loadMacros("시람".normalize("NFD")),custom);
  assert.match(loadMacros("손님")[0].text,/\{n\}/);
  assert.equal(expandMacro(custom[0].text,room,card),"달빛님, 1번 카드 달 \u00b7 조언");
  assert.equal(expandMacro("{n}번 {자리}",room,{number:4,parent:1}),"4번 조언");
  room.table.slots.push({name:"추가 카드"});
  assert.equal(expandMacro("{배열} {장수}장 {자리순서}",room,null),"한 장 조언 1장 조언");
  assert.throws(()=>expandMacro("n번 카드",room,null),/카드를 먼저 선택/);
  assert.equal(saveMacros("시람",[{title:"초과",text:"가".repeat(501)}]),false);
  assert.deepEqual(loadMacros("시람"),custom);
  assert.equal(saveMacros("시람",[]),true);
  assert.deepEqual(loadMacros("시람"),[]);
});
test("a macro appends editable text without submitting and cannot cross reading threads",t=>{
  storage(t);
  let room={...sample(),readingChat:{id:"first"}},selected=room.table.cards[0];
  const events=[],notices=[];
  const node=()=>({children:[],append(...items){this.children.push(...items);},
    querySelector(){return this.children[0];},focus(){},remove(){},setAttribute(){}});
  const input={isConnected:true,value:"반갑습니다.",maxLength:500,focus(){},setSelectionRange(){},
    dispatchEvent(e){events.push(e.type);}};
  const root={...node(),querySelector:()=>input},trigger={...node(),closest:()=>root};
  mockGlobals(t,{document:{createElement:node,addEventListener(){},removeEventListener(){}}});
  const menu=()=>{
    showMacros({current:()=>room,selectedCard:()=>selected,trigger,notify:msg=>notices.push(msg)});
    return root.children.at(-1).children[1].children[0].children[0];
  };
  menu().onclick();
  assert.equal(input.value,"반갑습니다.\n1번 카드 리딩 시작해 볼게요.");
  assert.deepEqual(events,["input"]);
  const stale=menu();
  room={...room,readingChat:{id:"next"}};
  stale.onclick();
  assert.match(notices.pop(),/리딩이 바뀌었어요/);
  selected=null;
  menu().onclick();
  assert.match(notices.pop(),/먼저 선택/);
  selected=room.table.cards[0];input.value="가".repeat(499);
  menu().onclick();
  assert.match(notices.pop(),/500자/);
  assert.equal(input.value.length,499);
  assert.deepEqual(events,["input"]);
});
test("reader deletes macros from the menu only after confirmation, preserving drafts and other profiles",t=>{
  storage(t);
  const room={...sample(),readingChat:{id:"one"}};
  const node=()=>({children:[],append(...items){this.children.push(...items);},
    querySelector(){return this.children[0];},focus(){},remove(){},setAttribute(){}});
  const input={value:"전송 전 초안",isConnected:true};
  const root={...node(),querySelector:()=>input},trigger={...node(),closest:()=>root};
  mockGlobals(t,{document:{createElement:node,addEventListener(){},removeEventListener(){}}});
  const notices=[];
  function open(){
    showMacros({current:()=>room,selectedCard:()=>null,trigger,notify:text=>notices.push(text)});
    return root.children.at(-1).children[1].children[0].children[1].children;
  }
  const initial=loadMacros("시람");
  const [del,cancel,confirm]=open();
  assert.equal(confirm.hidden,true);
  del.onclick();assert.equal(confirm.hidden,false);
  cancel.onclick();assert.equal(confirm.hidden,true);
  assert.deepEqual(loadMacros("시람"),initial);
  del.onclick();confirm.onclick();
  assert.deepEqual(loadMacros("시람"),initial.slice(1));
  trigger.closeMacros();
  const last=open();last[0].onclick();last[2].onclick();
  assert.deepEqual(loadMacros("시람"),[]);
  assert.deepEqual(loadMacros("다른 리더"),initial);
  assert.equal(input.value,"전송 전 초안");
  assert.deepEqual(notices,[]);
  trigger.closeMacros();
  saveMacros("시람",initial);
  const stale=open();stale[0].onclick();
  saveMacros("시람",initial.slice(0,1));
  stale[2].onclick();
  assert.deepEqual(loadMacros("시람"),initial.slice(0,1));
  assert.match(notices[0],/바뀌었어요/);
});
test("only filled notes are grouped by position, including optional slot and supplementary notes",()=>{
  const table=sample().table;
  assert.deepEqual(memoGroups(table),[]);
  table.slots.push({name:"관계"},{name:"조언2",note:"자리만 작성"});
  table.cards.push({number:3,slot:1,name:"태양",note:"밝게"},{number:2,parent:1,name:"별",note:"덧붙임"});
  table.cards[0].note="천천히";
  table.slots[0].note="전체 흐름";table.summary="마무리";
  const rows=memoGroups(table);
  assert.deepEqual(rows.map(r=>r.title),["1. 달 / 조언","3. 태양 / 관계","조언2","종합 메모"]);
  assert.deepEqual(rows[0].notes.map(n=>n.text),["천천히","전체 흐름","덧붙임"]);
  assert.deepEqual(rows[1].notes.map(n=>n.label),["카드 메모"]);
});
test("the seven-card straight spread fits the field and falls back for manual positions or extra cards",()=>{
  const table={spread:"week",slots:Array.from({length:7},(_,i)=>({x:.045+i*.91/6})),
    cards:Array.from({length:7},(_,slot)=>({slot}))};
  table.slots.push({extra:true});
  for (const [width,height] of [[1154,734],[940,570],[805,540],[709,431],[510,315],[360,285]]){
    const fit=weekFit(table,{width,height});
    const gap=(1-2*fit.to)*(width-fit.width-8)/6-fit.width;
    assert.ok(gap>=9.99 && 1.72*fit.width+33<=height+.001);
    if(width===1154)assert.equal(Math.round(fit.width),150);
    if(width===709)assert.equal(Math.round(fit.width),92);
  }
  assert.equal(weekFit({...table,spread:"timeline"},{}),null);
  assert.equal(weekFit({...table,cards:[...table.cards,{parent:1}]},{}),null);
  table.slots[2].custom=true;
  assert.equal(weekFit(table,{}),null);
});
test("download warning refreshes while the reader's confirmation is still visible",t=>{
  const room=sample(),row={isConnected:true,items:[],classList:{add(){},remove(){}},
    prepend(n){this.items.unshift(n);},append(n){this.items.push(n);},contains(n){return this.items.includes(n);}};
  mockGlobals(t,{document:{createElement:()=>({remove(){row.items=row.items.filter(n=>n!==this);}})}});
  const confirm={className:"danger",textContent:"종료"};
  clearDownloadHistory();
  addSaveWarning(room,false,row,confirm);
  assert.match(row.items[0].textContent,/PNG \/ TXT/);
  refreshSaveWarning({...room,downloads:{png:true}});
  assert.match(row.items[0].textContent,/TXT/);assert.doesNotMatch(row.items[0].textContent,/PNG/);
  refreshSaveWarning({...room,downloads:{png:true,txt:true,field:true}});
  assert.equal(row.items.length,0);assert.deepEqual(confirm,{className:"danger",textContent:"종료"});
});

test("only two removable examples are offered and saved user lists stay intact",t=>{
  storage(t);
  const rows=loadMacros("새 리더");
  assert.equal(rows.length,2);
  assert.equal(rows[1].text,"더 궁금한 점 있으신가요?");
  assert.ok(rows.every(row=>row.title.startsWith("[예시] ")));
  const custom=Array.from({length:11},(_,i)=>({title:"내 안내 "+i,text:"원문 "+i}));
  assert.equal(saveMacros("기존",custom),true);
  assert.deepEqual(loadMacros("기존"),custom);
  assert.equal(saveMacros("새 리더",[]),true);
  assert.deepEqual(loadMacros("새 리더"),[]);
});
