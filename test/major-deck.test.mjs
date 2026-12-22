import {test} from "node:test";
import assert from "node:assert/strict";
import {applyReading,readingView,newReadingBoard} from "../src/engine/reading.js";

const ids=["major-bond","major-turn","major-circle"];
const reader={isReader:true,actor:{id:"r",nickname:"리더"},guests:[]};
const guest={isReader:false,actor:{id:"g",nickname:"질문자"}};
const view=b=>readingView("test",1,b);
const act=(b,type,data={},who=reader)=>applyReading(b,{type,...data},false,who);
const arrange=(b,spread,data={})=>act(b,"arrange",{spread,...data});
const pick=(b,choice=view(b).deckChoices[0],who=guest)=>act(b,"draw-slot",{choice,slot:view(b).nextSlot,spread:b.spread||null},who);
function check(b){
 const v=view(b),deck=b.deck.filter(c=>c.id<22);
 assert.equal(v.remaining,deck.length);
 assert.equal(readingView("test",1,b,false).remaining,deck.length);
 assert.deepEqual(v.deckChoices,deck.map(c=>c.choice));
 assert.ok(b.laid.every(c=>c.id<22));
 assert.ok(!b.hand||b.hand.id<22);
 assert.equal(new Set([...b.deck,...b.laid,...b.hand?[b.hand]:[]].map(c=>c.id)).size,78);
 assert.equal(new Set(v.cards.map(c=>c.displayNumber)).size,v.cards.length);
 assert.equal(v.cards.length+v.remaining+Number(v.holding),22);
}
for(const [i,id] of ids.entries())test(id+" restricts the entire reading, including extra and attached cards",()=>{
 const b=newReadingBoard();
 const prev=view(b).deckChoices;
 assert.throws(()=>act(b,"arrange",{spread:id},guest),e=>e.status===403);
 arrange(b,id);
 assert.equal(view(b).slots.length,[3,5,8][i]);
 assert.equal(view(b).remaining,22);
 assert.equal(view(b).spreads.find(s=>s.id===id).majorOnly,true);
 assert.throws(()=>pick(b,prev[0]));
 assert.throws(()=>pick(b,b.deck.find(c=>c.id>=22).choice));
 assert.throws(()=>act(b,"draw",{index:b.deck.findIndex(c=>c.id>=22)}));
 act(b,"draw");check(b);act(b,"cancel");check(b);
 act(b,"shuffle");check(b);
 pick(b);check(b);
 act(b,"clarifier",{number:b.laid[0].number});check(b);
 act(b,"draw-place",{x:.3,y:.5});check(b);
 act(b,"draw");act(b,"place",{x:.4,y:.6});check(b);
 for(let n=4;n<22;n++){
   if(n===21)assert.throws(()=>act(b,"shuffle"));
   if(n%2)pick(b);else act(b,"draw-slot",{slot:view(b).nextSlot});
   check(b);
 }
 assert.equal(view(b).remaining,0);
 assert.equal(view(b).slots.length,21); // One of 22 is attached to the first card.
 assert.equal(view(b).deckChoices.length,0);
 assert.throws(()=>act(b,"draw"));
 assert.throws(()=>act(b,"draw-slot",{slot:view(b).nextSlot}));
 assert.throws(()=>act(b,"draw-place",{x:.4,y:.5}));
 assert.throws(()=>act(b,"clarifier",{number:b.laid[0].number}));
 check(b);
 const parent=b.laid[0];
 act(b,"return-card",{number:parent.number,fieldId:b.fieldId,drawChoice:parent.choice});
 assert.equal(view(b).remaining,1);check(b);
 pick(b);check(b);
 arrange(b,"five-flow");assert.equal(view(b).remaining,56);
 assert.equal(view(b).deckChoices.length,56);
 assert.ok(b.deck.every(c=>c.id>=22));
});
test("a switch needs the reader's confirmation for these exact minors, preserving notes and attached majors",()=>{
 const b=newReadingBoard();
 arrange(b,"timeline");
 pick(b,b.deck.find(c=>c.id===41).choice);
 b.laid[0].note="남겨 둔 메모";
 const k=b.deck.findIndex(c=>c.id===7);b.deck.push(b.deck.splice(k,1)[0]);
 act(b,"clarifier",{number:b.laid[0].number});
 pick(b,b.deck.find(c=>c.id===6).choice);
 const prev=structuredClone(b);
 for(const data of [{},{fieldId:"other",returnMinors:[1]},{fieldId:b.fieldId,returnMinors:[2]}]){
  assert.throws(()=>arrange(b,ids[1],data));assert.deepEqual(b,prev);
 }
 arrange(b,ids[1],{fieldId:b.fieldId,returnMinors:[b.laid[0].number]});
 check(b);
 assert.ok(!b.laid.some(c=>c.parent));
 assert.equal(b.deck.find(c=>c.id===41).note,"남겨 둔 메모");
 assert.equal(view(b).remaining,20);
 arrange(b,ids[2]);check(b);
 arrange(b,"order");assert.equal(view(b).remaining,76);
 pick(b,b.deck.find(c=>c.id===41).choice);
 assert.equal(b.laid.at(-1).note,"남겨 둔 메모");
});
test("all 78 cards including the ninth of the High Priestess remain available outside dedicated spreads",()=>{
 const b=newReadingBoard();
 assert.deepEqual(view(b).spreads.filter(s=>s.majorOnly).map(s=>s.id),ids);
 arrange(b,ids[2]);arrange(b,"priestess");
 for(let i=0;i<8;i++)pick(b);
 assert.equal(view(b).deckChoices.length,70);
 pick(b,b.deck.find(c=>c.id>=22).choice);
 assert.equal(view(b).slots[8].name,"마이너 · 해석 생략");
});
