import test from "node:test";
import assert from "node:assert/strict";
import {applyReading, newReadingBoard, readingView} from "../src/engine/reading.js";
import {familyOf, findFamilies, preferredMode, participantDefaults} from "../src/spread-families.js";
import {readingText} from "../src/export-reading.js";

const guests=Array.from({length:8},(_,i)=>({id:"guest-"+i,nickname:"손님 "+i,colorIndex:i}));
const reader={isReader:true,actor:{id:"reader",nickname:"리더"},guests};
const view=b=>readingView("test",1,b);
const menu=view(newReadingBoard()).spreads;
const presets=new Map(menu.map(s=>[s.id,s]));
const act=(b,type,data={})=>applyReading(b,{...data,type},false,reader);
function arrange(b,spread,reposition=false) {
  const n=presets.get(spread)?.participantCount||0;
  act(b,"arrange",{spread,reposition,memberIds:guests.slice(0,n).map(m=>m.id)});
}
function draw(b) {
  const t=view(b);
  act(b,"draw-slot",{slot:t.nextSlot,spread:t.spread,choice:t.deckChoices[0]});
}
function replace(b,slot) {
  const c=b.laid.find(c=>c.slot===slot);
  act(b,"return-card",{fieldId:b.fieldId,number:c.number,drawChoice:c.choice,children:[]});
  draw(b);
  assert.equal(b.laid.at(-1).slot,slot);
}
const seats=b=>b.laid.filter(c=>!c.parent).map(c=>[c.number,c.slot,c.id]);

test("every replaced seat survives all ordinary layout changes and return trips",()=>{
  const modes=menu.filter(s=>s.id!=="marseille-cross"&&!s.majorOnly);
  for(const from of modes) {
    const original=newReadingBoard();
    arrange(original,from.id);
    for(let i=0;i<from.count;i++)draw(original);
    for(let pos=0;pos<from.count;pos++){
      const b=structuredClone(original);
      replace(b,pos);
      const expected=seats(b);
      for(const to of modes){
        if(from.id===to.id)continue;
        const label=from.id+" #"+(pos+1)+" → "+to.id;
        arrange(b,to.id);
        assert.deepEqual(seats(b),expected,label);
        arrange(b,from.id);
        assert.deepEqual(seats(b),expected,label+" → "+from.id);
      }
    }
  }
});

test("a custom slot drawn out of turn keeps its card until explicit draw-order sorting",()=>{
  const b=newReadingBoard();
  arrange(b,"timeline");draw(b);
  act(b,"add-slot",{x:.14,y:.02,name:"별도 질문",fieldId:b.fieldId});
  draw(b);draw(b);draw(b);
  assert.deepEqual(b.laid.map(c=>c.slot),[0,3,1,2]);
  act(b,"note",{target:"slot",slot:3,text:"추가 풀이"});
  const old=seats(b);
  for(const id of ["five-flow","order","timeline"]){
    arrange(b,id);assert.deepEqual(seats(b),old);
  }
  assert.equal(view(b).slots[3].note,"추가 풀이");
  assert.equal(b.laid[1].x,.14);
  arrange(b,"timeline",true);
  assert.deepEqual(b.laid.map(c=>c.slot),[0,1,2,3]);
});

test("Marseille reserves majors and restores earlier slots without overwriting new draws",()=>{
  const b=newReadingBoard();arrange(b,"timeline");
  for(const id of [25,2,54])act(b,"draw-slot",{slot:view(b).nextSlot,spread:b.spread,choice:b.deck.find(c=>c.id===id).choice});
  const old=seats(b);
  arrange(b,"marseille-cross");
  assert.deepEqual(b.laid.map(c=>c.slot),[4,0,5]);
  draw(b);
  arrange(b,"timeline");
  assert.deepEqual(seats(b).slice(0,3),old);
  assert.equal(b.laid[3].slot,3);
  assert.equal(new Set(view(b).cards.map(c=>c.displayNumber)).size,4);
});

test("expanding two positions keeps matching notes without overwriting separate edits",()=>{
  const b=newReadingBoard();arrange(b,"two-side");draw(b);draw(b);replace(b,0);
  const set=(slot,text)=>act(b,"note",{target:"slot",slot,text});
  set(0,"현재");set(1,"문제");
  arrange(b,"three-advice");
  assert.deepEqual(view(b).slots.slice(0,3).map(s=>s.note),["현재","문제",""]);
  set(0,"수정");set(1,"");
  arrange(b,"two-side");arrange(b,"three-advice");
  assert.deepEqual(view(b).slots.slice(0,2).map(s=>s.note),["수정",""]);
  arrange(b,"relation");assert.equal(view(b).slots[0].note,"");
  arrange(b,"two-side");assert.equal(view(b).slots[0].note,"현재");
  const named=readingText({active:{question:"질문"},reader:reader.actor},view(b));
  act(b,"position-numbers",{enabled:true,fieldId:b.fieldId,spread:b.spread});
  const text=readingText({active:{question:"질문"},reader:reader.actor},view(b));
  assert.equal(view(b).slots[0].name,"1번 자리");
  assert.equal(text,named);
  assert.match(text,/1번 자리 현재 상황 \(#1\)/);assert.doesNotMatch(text,/1번 자리 1번 자리/);
});

test("choosing the active family respects all 55 modes as well as list and count filters",()=>{
  for(const s of menu){
    const b=newReadingBoard();arrange(b,s.id);
    const family=familyOf(s.id);
    for(const count of ["",String(s.count)]){
      const rows=findFamilies(menu,family.scope,"",count);
      const row=rows.find(r=>r.root===family.id);
      assert.equal(preferredMode(row,view(b)).id,s.id);
    }
  }
  const b=newReadingBoard();arrange(b,"group-2-mutual");
  const row=findFamilies(menu).find(s=>s.id==="infinity");
  assert.equal(preferredMode(row,view(b)).id,"group-2-infinity");
  const personal=findFamilies(menu,"personal").find(s=>s.id==="infinity");
  assert.equal(preferredMode(personal,view(b)).id,"infinity");
});

test("a guest leaving never shifts another seat and sorting does not rejoin the departed guest",()=>{
  const b=newReadingBoard();arrange(b,"group-2-mutual");draw(b);draw(b);replace(b,0);
  const original=structuredClone(b.participants);
  const other={...reader,guests:guests.slice(1)};
  assert.deepEqual(participantDefaults(b.participants,other.guests,2),["",guests[1].id]);
  assert.deepEqual(participantDefaults(guests,guests.filter((_,i)=>i!==4),8),guests.map((g,i)=>i===4?"":g.id));
  const request={type:"arrange",reposition:true,spread:b.spread,memberIds:original.map(p=>p.id)};
  applyReading(b,request,false,other);
  assert.deepEqual(b.participants,original);
  assert.deepEqual(b.laid.map(c=>c.slot),[0,1]);
  assert.throws(()=>applyReading(b,{...request,spread:"timeline"},false,other),e=>e.status===409);
  assert.throws(()=>applyReading(b,{...request,reposition:false},false,other),e=>e.status===409);
});
