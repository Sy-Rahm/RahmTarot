import test from "node:test";
import assert from "node:assert/strict";
import { Room,createRoom } from "../src/engine/room.js";
import { applyReading, newReadingBoard, readingView } from "../src/engine/reading.js";
import { markDownload,missingDownloads,previousMissing } from "../src/download-history.js";
import { exportNotes,previousText,readingText } from "../src/export-reading.js";
import { spreadLabel,findFamilies } from "../src/spread-families.js";
import { findLayouts } from "../src/catalogue.js";
import { numberedCard } from "../src/card-search.js";
import { atlasCards } from "../src/atlas-data.js";

async function setup(){
  const r=new Room(await createRoom({name:"리딩",nickname:"리더"}));
  const guest=crypto.randomUUID(),watcher=crypto.randomUUID();
  const run=async(key,op,data)=>(await r.run(key,op,{actionId:crypto.randomUUID(),...data})).room;
  const me=key=>r.snapshot(key).room;
  const reader=()=>me(r.reader);
  const a=await run(guest,"join",{nickname:"여름"});
  await run(watcher,"join",{nickname:"겨울"});
  await run(guest,"queue",{question:"질문 A"});
  await run(r.reader,"next",{memberId:a.me.id,privateField:false,shareMemos:true});
  const board=fields=>{
    const {active,table}=reader();
    return run(r.reader,"board",{roundId:active.roundId,revision:table.revision,fieldId:table.fieldId,...fields});
  };
  return {r,guest,watcher,run,me,reader,board};
}

test("question-only edits invalidate TXT, keep board actions valid and distinguish the file name",async()=>{
  const {r,run,reader,guest,me,watcher}=await setup();
  const first=me(guest),[file]=exportNotes(first,first.table);
  const req={kind:"txt",roundId:first.active.roundId,fieldId:first.table.fieldId,revision:first.table.revision,question:"질문 A"};
  await run(guest,"download",req);
  assert.equal(reader().downloads.txt,true);
  await run(r.reader,"edit-question",{roundId:req.roundId,baseQuestion:"질문 A",question:"질문 B"});
  const after=me(guest),[fresh]=exportNotes(after,after.table);
  assert.equal(after.table.revision,first.table.revision);
  assert.notEqual(file.filename,fresh.filename);
  assert.ok((await fresh.blob.text()).startsWith("질문 B"));
  assert.equal(reader().downloads?.txt,undefined);
  assert.equal(me(watcher).active.questionRevision,undefined);
  await assert.rejects(run(guest,"download",req),e=>e.status===409);
});

test("only the reader can back up retired slots and returned cards, outside shared TXT and its download flag",async()=>{
  const {reader,board,guest,watcher,me,run}=await setup();
  await board({type:"arrange",spread:"timeline"});
  await board({type:"note",target:"slot",slot:0,spread:"timeline",baseText:"",text:"첫 배열 풀이"});
  await board({type:"draw-slot",slot:0,spread:"timeline",choice:reader().table.deckChoices[0]});
  const card=reader().table.cards[0];
  await board({type:"note",target:"card",number:card.number,baseText:"",text:"덱에 있는 풀이"});
  await board({type:"return-card",number:card.number,drawChoice:card.drawChoice,children:[]});
  const result=await board({type:"arrange",spread:"five-flow"});
  for(const view of [me(guest),me(watcher)]){
    assert.doesNotMatch(JSON.stringify(view),/첫 배열 풀이|덱에 있는 풀이|previousNotes/);
    assert.equal(exportNotes(view,view.table).length,1);
    assert.equal(previousText(view,result.table),"");
  }
  const [main,archive]=exportNotes(result,result.table);
  assert.doesNotMatch(await main.blob.text(),/첫 배열 풀이|덱에 있는 풀이/);
  const text=await archive.blob.text();
  for(const s of ["과거","첫 배열 풀이",card.name,"덱에 있는 풀이"])assert.ok(text.includes(s));
  assert.doesNotMatch(text,/choice|fieldId|drawChoice/);
  assert.ok(archive.filename.endsWith("-reader.txt"));
  await run(guest,"download",{kind:"txt",roundId:result.active.roundId,fieldId:result.table.fieldId,
    revision:result.table.revision,question:result.active.question});
  assert.ok(previousMissing(reader()));
  assert.ok(missingDownloads(reader()).length);
  assert.ok(missingDownloads(reader(),true).length);
  markDownload(reader(),"previous");
  assert.deepEqual(missingDownloads(reader()),[]);
  const back=await board({type:"arrange",spread:"timeline"});
  assert.equal(back.table.slots[0].note,"첫 배열 풀이");
  assert.doesNotMatch(previousText(back),/첫 배열 풀이/);
  const clean=await board({type:"reset"});
  assert.equal(previousText(clean),"");
  assert.deepEqual(clean.table.previousNotes,[]);
});

test("previous group slot labels keep their original lineup and never become visible to the new lineup",async()=>{
  const {board,me,guest,watcher}=await setup();
  const ids=[me(guest).me.id,me(watcher).me.id];
  await board({type:"arrange",spread:"group-2-mutual",memberIds:ids});
  await board({type:"note",target:"slot",slot:0,spread:"group-2-mutual",baseText:"",text:"첫 번째 조합"});
  const next=await board({type:"arrange",spread:"group-2-mutual",memberIds:ids.reverse()});
  assert.match(previousText(next),/여름, 겨울.*\s+첫 번째 조합/);
  assert.equal(next.table.slots[0].note,"");
  assert.doesNotMatch(JSON.stringify(me(watcher)),/첫 번째 조합/);
});

test("numbered board display preserves the same exported slot labels in all modes",()=>{
  const b=newReadingBoard();
  const guestList=Array.from({length:8},(_,i)=>({nickname:"손님"+i,id:String(i)}));
  const reader={isReader:true,guests:guestList};
  const room={active:{question:"질문"},reader:{nickname:"리더"}};
  for(const s of readingView("b",0,b).spreads){
    applyReading(b,{type:"arrange",spread:s.id,memberIds:guestList.slice(0,s.participantCount).map(g=>g.id)},false,reader);
    applyReading(b,{type:"note",target:"slot",slot:0,text:"확인"},false,reader);
    const view=enabled=>{
      applyReading(b,{type:"position-numbers",fieldId:b.fieldId,spread:s.id,enabled},false,reader);
      return readingView("b",1,b);
    };
    const plain=view(false),numbered=view(true);
    assert.equal(numbered.slots[0].name,"1번 자리");
    assert.equal(readingText(room,plain),readingText(room,numbered),s.id);
  }
});

test("every displayed reading mode can be found by pasting its label in both searches",()=>{
  const menu=readingView("r",0,newReadingBoard()).spreads;
  assert.equal(menu.length,55);
  for(const s of menu){
    const q=spreadLabel(s);
    for(const rows of [findFamilies(menu,"all",q),findLayouts("all",q,"")]){
      assert.ok(rows.some(row=>row.options.some(option=>option.id===s.id)),q);
    }
  }
});

test("number searches match exactly, including aces and all four suits",()=>{
  const byId=new Map(atlasCards.map(card=>[card.id,card.name]));
  for(let n=0;n<22;n++){
    assert.ok(byId.get(numberedCard(n+"번")).startsWith(n+"번 "));
    assert.equal(numberedCard(String(n)),numberedCard(n+"번"));
  }
  for(const suit of ["컵","완드","펜타클","소드"]){
    assert.equal(byId.get(numberedCard(suit+"1")),suit+" 에이스");
    for(let n=2;n<=10;n++)assert.equal(byId.get(numberedCard(suit+n)),suit+" "+n);
  }
  assert.equal(numberedCard("cups1"),"c01");
  for(const original of ["1번마법사","사랑","pentacles","심판",""])assert.equal(numberedCard(original),null);
});
