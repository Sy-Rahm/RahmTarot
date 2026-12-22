import test from "node:test";
import assert from "node:assert/strict";
import { applyReading, newReadingBoard, readingView } from "../src/engine/reading.js";
import { families, findFamilies, spreadLabel } from "../src/spread-families.js";
import { findLayouts } from "../src/catalogue.js";
import { expandMacro } from "../src/macros.js";
import { readingText } from "../src/export-reading.js";
import { notebookEntries } from "../src/memo-panel.js";

const reader={isReader:true,actor:{id:"reader",nickname:"별"},guests:[]};
const view=b=>readingView("t",1,b);
const act=(b,type,data={})=>applyReading(b,{type,...data},false,reader);
function board(spread){
  const b=newReadingBoard();
  act(b,"arrange",{spread});
  return b;
}
function draw(b,choice=view(b).deckChoices[0]){
  act(b,"draw-slot",{choice,slot:view(b).nextSlot,spread:b.spread});
}
test("legacy punctuation searches still find the renamed layouts and counts appear once",()=>{
  const menu=view(newReadingBoard()).spreads;
  for (const [id, query] of [["timeline","과거 \u00b7 현재 \u00b7 미래"],["three-advice","상황, 문제, 조언"],["twelve-houses","1 \u00b7 나"]]) {
    const contains=rows=>rows.some(row=>row.options.some(s=>s.id===id));
    assert.ok(contains(findFamilies(menu,"all",query)));
    assert.ok(contains(findLayouts("all",query,"")));
  }
  for(const s of menu) {
    const label=spreadLabel(s);
    const spelled=["","한","두","세","네","다섯","여섯","일곱","여덟","아홉","열"];
    const sizes=label.match(/\d+장|(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열) 장/g);
    assert.equal(sizes?.length,1,label);
    assert.ok(sizes[0]===s.count+"장" || sizes[0]===spelled[s.count]+" 장",label);
  }
});
test("room and guide share all sections and 20 distinct defaults, with every stored mode accessible",()=>{
  const menu=view(newReadingBoard()).spreads;
  const main=findFamilies(menu,"basic");
  assert.equal(findFamilies(menu).length,37);
  assert.deepEqual(main.map(s=>s.name),["한 장 조언","두 장 나란히","세 장 일렬","기본 흐름","다섯 장 십자",
    "선택지 비교","앤서","편자","나인 박스","켈틱 크로스","상호 궁합","무한대","관계의 컵","세 사람의 관계",
    "4원소","여사제의 비밀","생명의 나무","문","12하우스","연간 운세"]);
  assert.deepEqual(families.flatMap(f=>f.choices.map(([id])=>id)).sort(),menu.map(s=>s.id).sort());
  for(const scope of ["all","special","examples","major","group","personal"]){
    for(const q of ["","7장","그룹","릴레이션십","3인","2인 궁합","상황 문제","과거","편자","조언"]){
      const ids=rows=>rows.map(s=>s.options.map(o=>o.id));
      assert.deepEqual(ids(findFamilies(menu,scope,q)),ids(findLayouts(scope,q,"")));
    }
  }
  assert.deepEqual(findLayouts("basic","","7").map(s=>s.id),["decision-three","horseshoe","mutual","trio"]);
  assert.deepEqual(findLayouts("special","단체 관계","")[0].options.map(s=>s.people),[3,4,5,6,7,8]);
  assert.deepEqual(findLayouts("examples","","").map(s=>s.id),["four-weeks","then-and-now","week"]);
  assert.deepEqual(findFamilies(menu,"favorites","","",{favorites:["week","relation"]}).map(s=>s.id),["week","relation"]);
});
test("mutual starts as 2/3/2 and decision, timeline and answer retain the intended pairs",()=>{
  const s=view(board("mutual")).slots;
  assert.deepEqual([.08,.5,.92].map(x=>s.flatMap((p,i)=>p.x===x?[i+1]:[])),[[1,3],[5,6,7],[2,4]]);
  assert.deepEqual(s.map(p=>p.name),["내 바람","상대의 바람","내가 주는 것","상대가 주는 것","접점","차이","조율점"]);
  for(const [id,pairs] of [["decision-three",[[2,5],[3,6],[4,7]]],["answer",[[1,4],[2,5],[3,6]]]]){
    const points=view(board(id)).slots;
    for(const [x,y] of pairs)assert.equal(points[x-1][id==="answer"?"x":"y"],points[y-1][id==="answer"?"x":"y"]);
  }
  for(const [id,order] of [["timeline",[0,1,2]],["relation",[0,2,1]]]){
    const slots=view(board(id)).slots;
    assert.deepEqual([...slots].sort((a,b)=>a.x-b.x).map(s=>slots.indexOf(s)),order);
  }
});
test("the ninth priestess card is drawn normally after eight cards and interpreted only for majors",()=>{
  for(const major of [true,false]){
    const b=board("priestess");
    for(let i=0;i<8;i++)draw(b);
    assert.equal(view(b).deckChoices.length,70);
    assert.equal(view(b).slots[1].turn,90);
    draw(b,b.deck.find(c=>(c.id<22)===major).choice);
    assert.equal(view(b).slots[8].name,major?"비밀 해석":"마이너(해석 생략)");
  }
});
test("a repeated return into the same vacancy uses the slot in notes, macros and TXT without recycling action IDs",()=>{
  for(const id of ["order","timeline","mutual"]){
    const b=board(id);
    for(let i=0;i<3;i++)draw(b);
    act(b,"note",{target:"slot",slot:1,text:"남는 메모"});
    const others=view(b).cards.filter(c=>c.slot!==1);
    for(let i=0;i<5;i++){
      const prev=view(b).cards.find(c=>c.slot===1);
      const target={number:prev.number,drawChoice:prev.drawChoice,fieldId:b.fieldId,children:[]};
      act(b,"return-card",target);
      assert.equal(view(b).nextSlot,1);
      draw(b);
      const table=view(b), c=table.cards.find(c=>c.slot===1);
      const room={table,active:{question:"질문"},reader:reader.actor};
      assert.ok(c.number>prev.number);
      assert.equal(c.displayNumber,2);
      assert.equal(table.slots[1].note,"남는 메모");
      assert.deepEqual(table.cards.filter(c=>c.slot!==1),others);
      assert.equal(expandMacro("{n}번",room,c),"2번");
      assert.match(notebookEntries(table,"card")[1].title,/^2\. /);
      const text=readingText(room,table);
      assert.deepEqual([...text.matchAll(/^#(\d+) /gm)].slice(0,3).map(m=>m[1]),["1","2","3"]);
      const name=table.slots[1].name;
      assert.ok(text.includes(name==="2번 자리"?"2번 자리 (#2)":"2번 자리 "+name+" (#2)"));
      assert.ok(!text.includes("2번 자리 2번 자리"));
      assert.throws(()=>act(b,"return-card",target),e=>e.status===409);
    }
  }
});
test("numbers-only is reader-controlled, preserves existing notes and restores the original names",()=>{
  const b=board("five-flow");
  act(b,"note",{target:"slot",slot:3,text:"자리 메모"});
  const original=structuredClone(view(b).slots);
  const req={type:"position-numbers",enabled:true,spread:b.spread,fieldId:b.fieldId};
  assert.throws(()=>applyReading(b,req,false,{isReader:false}),e=>e.status===403);
  assert.throws(()=>act(b,req.type,{...req,fieldId:"old"}),e=>e.status===409);
  act(b,req.type,req);
  assert.equal(view(b).slots[3].name,"4번 자리");
  assert.equal(view(b).slots[3].note,"자리 메모");
  act(b,req.type,{...req,enabled:false});
  assert.deepEqual(view(b).slots,original);
});
