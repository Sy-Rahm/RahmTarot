import test from "node:test";
import assert from "node:assert/strict";
import {applyReading,newReadingBoard,readingView,readerMemoState} from "../src/engine/reading.js";
import {templateOf,captureLayout,savedSpreads,changeSaved,customKey,customRows} from "../src/custom-spreads.js";
import {cardAngle,crossedPair} from "../src/card-layout.js";
import {fieldBounds} from "../src/field-space.js";

const guests=Array.from({length:8},(_,i)=>({id:"guest"+i,nickname:"실명"+i}));
const reader={isReader:true,guests};
const view=b=>readingView("t",1,b);
const act=(b,type,data={})=>applyReading(b,{type,...data},false,reader);
const draw=b=>act(b,"draw-slot",{slot:view(b).nextSlot,spread:view(b).spread});
const template=()=>({id:"custom-"+crypto.randomUUID(),name:"비공개 배열명",
  slots:[{name:"자리 이름",x:-.33,y:.25},{name:"숨겨진 둘째",x:.5,y:.6,turn:90},{name:"숨겨진 셋째",x:1.45,y:1.2}]});
const choose=(b,t)=>act(b,"arrange",{spread:t.id,template:t});
const poses=t=>t.cards.map(c=>[c.number,c.x,c.y,c.parent,c.slot,c.reversed,cardAngle(t,c),c.note]);

test("leaving any built-in spread preserves moved cards, orientation and attached cards",()=>{
  const modes=view(newReadingBoard()).spreads;
  assert.equal(modes.length,55);
  for(const s of modes) {
    const b=newReadingBoard();
    act(b,"arrange",{spread:s.id,memberIds:guests.slice(0,s.participantCount).map(m=>m.id)});
    for(let i=0;i<s.count;i++)draw(b);
    const last=b.laid.at(-1).number;
    act(b,"move",{number:last,x:-.35,y:1.25});
    act(b,"rotate-90",{number:last});
    act(b,"note",{target:"card",number:last,text:"풀이 내용"});
    act(b,"clarifier",{number:last});
    const before=view(b),captured=captureLayout(before);
    assert.equal(captured.length,s.count,s.id);
    assert.doesNotMatch(JSON.stringify(captured),/실명|풀이 내용|drawChoice|nickname|image/);
    act(b,"arrange",{spread:"order"});
    const after=view(b);
    assert.equal(after.spread,null);
    assert.deepEqual(poses(after),poses(before),s.id);
    assert.doesNotMatch(JSON.stringify(after.freeFrame),/실명|풀이 내용|drawChoice|nickname|image/);
    assert.deepEqual(after.participants,[]);
    assert.equal(after.remaining,78-after.cards.length);
    assert.deepEqual(poses(view(JSON.parse(JSON.stringify(b)))),poses(before));
    act(b,"arrange",{spread:"order",reposition:true});
    assert.equal(view(b).freeFrame,undefined);
    assert.notDeepEqual(poses(view(b)),poses(before));
  }
});

test("a new draw in free mode avoids a carried card at the next default position",()=>{
  const b=newReadingBoard(),other=newReadingBoard();
  draw(other);
  const {x,y}=view(other).slots[1];
  act(b,"arrange",{spread:"five-flow"});draw(b);
  act(b,"move",{number:1,x,y});
  act(b,"arrange",{spread:"order"});
  draw(b);
  assert.deepEqual([b.laid[0].x,b.laid[0].y],[x,y]);
  assert.notDeepEqual([b.laid[1].x,b.laid[1].y],[x,y]);
});

test("a custom field is independent of the library and hides names from observers",()=>{
  const b=newReadingBoard(),t=template();
  choose(b,t);
  assert.equal(view(b).slots.length,3);
  assert.equal(crossedPair(view(b)),false);
  assert.equal(fieldBounds(view(b),100,100).width,178);
  for(let i=0;i<3;i++)draw(b);
  assert.deepEqual(view(b).cards.map(c=>[c.x,c.y]),t.slots.map(s=>[s.x,s.y]));
  act(b,"position-numbers",{enabled:true,fieldId:b.fieldId,spread:t.id});
  assert.equal(view(b).slots[0].exportName,"자리 이름");
  assert.deepEqual(captureLayout(view(b)),t.slots);
  act(b,"note",{target:"slot",slot:0,text:"자리 메모"});
  const observer=readingView("t",1,b,false,true,false);
  assert.doesNotMatch(JSON.stringify(observer),/비공개 배열명|자리 이름|숨겨진 둘째|숨겨진 셋째/);
  assert.equal(observer.slots[0].note,"자리 메모");
  act(b,"arrange",{spread:t.id,reposition:true});
  t.slots[0].x=0;
  assert.equal(view(b).slots[0].x,-.33);
  const revised=template();revised.name="수정본";
  choose(b,revised);
  assert.equal(view(b).slots[0].note,"");
  assert.match(readerMemoState(b).previousNotes[0].label,/비공개 배열명.*자리 이름/);
  assert.equal(view(b).spreads.length,56);
  act(b,"arrange",{spread:"order"});
  assert.equal(view(b).spreads.length,55);
  assert.doesNotMatch(JSON.stringify(view(b).freeFrame),/배열명|첫째|자리 이름|수정본|자리 메모/);
  assert.equal(cardAngle(view(b),view(b).cards[1]),90);
  act(b,"arrange",{spread:"timeline"});
  assert.equal(cardAngle(view(b),view(b).cards[1]),0);
});

test("template parsing rejects reserved IDs, off-field coordinates, bad counts and unauthorized changes",()=>{
  const b=newReadingBoard(),t=template();
  for (const invalid of [{id:"five-flow"},{name:" "},{slots:[]},{slots:Array(79).fill(t.slots[0])},
        {slots:[{...t.slots[0],x:1.51}]},{slots:[{...t.slots[0],y:NaN}]},
        {slots:[t.slots[0],t.slots[0]]},{slots:[{...t.slots[0],name:"가".repeat(49)}]}]) {
    assert.throws(()=>choose(b,{...t,...invalid}));
  }
  assert.throws(()=>applyReading(b,{type:"arrange",spread:t.id,template:t},false,{isReader:false}),/리더/);
  assert.throws(()=>act(b,"arrange",{spread:"timeline",template:t}));
  assert.equal(view(b).spread,null);
  const tainted={...t,majorOnly:true,participantCount:2,slots:t.slots.map(s=>({...s,note:"note",extra:true}))};
  assert.deepEqual(templateOf(tainted),t);
  choose(b,tainted);
  assert.equal(view(b).remaining,78);
  assert.equal(view(b).participants.length,0);
});

test("custom library handles duplicate names, stale tabs, search and unavailable storage",()=>{
  const data=new Map();
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{
    getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)
  }});
  try {
    const first=template(),second=template();
    assert.equal(changeSaved(null,first),"");
    assert.match(changeSaved(null,second),/이미/);
    assert.equal(changeSaved(first,second),"");
    assert.match(changeSaved(first,null),/다른 탭/);
    for(const q of ["커스텀","자유","사용자 지정","자리 이름","비공개","3장"])
      assert.equal(customRows(savedSpreads(),"all",q,"",{}).length,1,q);
    assert.equal(customRows(savedSpreads(),"group","","",{}).length,0);
    assert.equal(changeSaved(second,null),"");
    assert.deepEqual(savedSpreads(),[]);
    data.set(customKey,"{");
    assert.deepEqual(savedSpreads(),[]);
    assert.ok(changeSaved(null,first));
    assert.equal(data.get(customKey),"{");
    data.clear();
    globalThis.localStorage.setItem=()=>{throw Error()};
    assert.match(changeSaved(null,first),/저장하지 못했습니다/);
  } finally {delete globalThis.localStorage}
});
