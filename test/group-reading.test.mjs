import test from "node:test";
import assert from "node:assert/strict";
import { applyReading, readingView, newReadingBoard } from "../public/engine/reading.js";

const guests = ["민지", "준", "하늘", "우진", "시우", "재인", "보라", "하린"].map((nickname, i) => ({
  id:"member-"+i, nickname, colorIndex:i
}));
const reader = { isReader:true, actor:{id:"reader", nickname:"리더"}, guests };
const view = board => readingView("test", 1, board);
function arrange(board, spread, count = 0) {
  applyReading(board, {type:"arrange", spread, memberIds:guests.slice(0,count).map(g=>g.id)}, false, reader);
}
function deal(board, actor) {
  const data = view(board);
  return applyReading(board, {type:"draw-slot", slot:data.nextSlot, spread:data.spread, choice:data.deckChoices[0]}, false, {actor});
}

test("the personal catalogue covers 1–13 cards, with short straight lines and distinct usable slots", () => {
  const board = newReadingBoard();
  const presets = view(board).spreads;
  const individuals = presets.filter(spread => !spread.participantCount);
  assert.equal(individuals.length,38);
  assert.deepEqual(individuals.filter(s=>s.quick).sort((a,b)=>a.quick-b.quick).map(s=>s.id),
    ['five-flow','horseshoe','timeline','decision','celtic']);
  assert.ok(!presets.some(s=>s.id==='mixed-feelings'));
  assert.deepEqual([...new Set(individuals.map(s => s.count))], Array.from({length:13}, (_, i) => i + 1));
  assert.equal(new Set(individuals.map(s=>s.name)).size, individuals.length);
  assert.equal(presets.filter(spread => spread.participantCount).length, 14);
  for (const {id, count, participantCount} of presets) {
    const sample = newReadingBoard();
    arrange(sample, id, participantCount);
    const table = view(sample);
    assert.equal(table.slots.length, count);
    const overlap=["two-cross","celtic","priestess"].includes(id);
    assert.equal(new Set(table.slots.map(s=>s.x+","+s.y)).size,count-Number(overlap));
    assert.deepEqual(table.slots.flatMap((s,i)=>s.turn?[i]:[]),overlap?[1]:[]);
    assert.ok(table.slots.every(s => s.name && s.x >= 0 && s.x <= 1 && s.y >= 0 && s.y <= 1));
    if (!participantCount) {
      const ys = new Set(table.slots.map(s => s.y));
      if (count > 7) assert.ok(ys.size > 1, id+' needs multiple rows');
      for (let i=0; i<count; i++) deal(sample, guests[0]);
      assert.deepEqual(view(sample).cards.map(c=>c.slot), Array.from({length:count},(_,i)=>i));
    }
    if (participantCount) {
      assert.equal(table.participants.length,participantCount);
      assert.deepEqual(table.participants.map(p=>p.nickname),guests.slice(0,participantCount).map(p=>p.nickname));
      const initial={
        "group-2-timeline":["과거","현재","미래"],
        "group-2-cup":["민지의 성향","준의 성향"],
        "group-2-mutual":["민지의 바람","준의 바람","민지가 주는 것","준이 주는 것"],
        "group-2-infinity":["민지의 거리감","민지의 동기","민지의 접점","준의 무의식","준의 거리감"]
      }[id] || guests.slice(0,participantCount).map(g=>g.nickname+"의 입장");
      assert.deepEqual(table.slots.slice(0,initial.length).map(s=>s.name),initial);
    }
  }
  for(let n=2; n<=7; n++) assert.ok(individuals.some(s=>s.count===n && s.straight));
  arrange(board, 'five-flow');
  assert.deepEqual(view(board).slots.map(s=>s.name), ['과거','연결','현재','부정','미래']);
  assert.ok(view(board).slots.every(s=>s.y===.5));
  arrange(board, "group-8-basic", 8);
  assert.equal(view(board).slots.length,9);
  arrange(board, "group-3-chemistry", 3);
  assert.equal(view(board).slots[3].name,"민지와 준");
  assert.equal(view(board).slots[4].name,"준과 하늘");
  assert.equal(view(board).slots[5].name,"하늘과 민지");
});

test('a previously saved personal spread retains its slots and notes when reopened', () => {
  const board = newReadingBoard();
  arrange(board,'mixed-feelings');
  deal(board,guests[0]);
  applyReading(board,{type:'note',target:'slot',slot:0,text:'첫 자리 메모'},false,reader);
  const saved=view(JSON.parse(JSON.stringify(board)));
  assert.equal(saved.spreads.find(s=>s.id==='mixed-feelings').archived,true);
  assert.equal(saved.slots[0].note,'첫 자리 메모');
  assert.equal(saved.cards[0].slot,0);
  arrange(board,'five-flow');
  assert.ok(!view(board).spreads.some(s=>s.id==='mixed-feelings'));
});

test('Marseille draws four majors, recomputes the synthesis without taking a fifth card, and preserves other cards', () => {
  const board = newReadingBoard();
  const original = [...board.deck];
  const minor = original.find(c=>c.id>=22);
  let live = view(board);
  applyReading(board,{type:'draw-slot',spread:null,slot:0,choice:minor.choice},false,reader);
  arrange(board,'marseille-cross');
  live = view(board);
  assert.equal(live.cards[0].slot,4);
  assert.equal(live.deckChoices.length,22);
  assert.throws(()=>applyReading(board,{type:'draw-slot',spread:live.spread,slot:0,choice:original.find(c=>c.id>22&&c!==minor).choice},false,reader),e=>e.status===409);
  for(const [slot,id] of [13,7,21,0].entries()) {
    applyReading(board,{type:'draw-slot',spread:'marseille-cross',slot,choice:original.find(c=>c.id===id).choice},false,reader);
  }
  live=view(board);
  assert.equal(live.synthesis.name,'은둔자');
  assert.equal(live.synthesis.formula,'13 + 7 + 21 + 22 = 63 → 9');
  assert.equal(live.remaining,73);
  assert.equal(live.deckChoices.length,73);
  assert.equal(view(JSON.parse(JSON.stringify(board))).synthesis.name,'은둔자');
  const first=live.cards.find(c=>c.slot===0);
  applyReading(board,{type:'return-card',number:first.number,fieldId:board.fieldId,drawChoice:first.drawChoice},false,reader);
  assert.equal(view(board).synthesis.name,undefined);
  assert.equal(view(board).nextSlot,0);
  assert.equal(view(board).deckChoices.length,19);
});

test("selection uses unique authenticated room members and a reader; attribution follows the card", () => {
  const board = newReadingBoard();
  const data = {type:"arrange",spread:"group-2-basic",memberIds:guests.slice(0,2).map(g=>g.id)};
  const status = n => err => err.status === n;
  assert.throws(() => applyReading(board,{type:"arrange",spread:"one"}),status(403));
  assert.throws(() => applyReading(board,data,false,{...reader,isReader:false}),status(403));
  assert.throws(() => applyReading(board,{...data,memberIds:[guests[0].id,guests[0].id]},false,reader),status(400));
  assert.throws(() => applyReading(board,{...data,memberIds:[guests[0].id,"missing"]},false,reader),status(409));
  arrange(board,"group-2-basic",2);
  deal(board, guests[1]);
  const initial = view(board).cards[0];
  assert.deepEqual(initial.drawnBy, guests[1]);
  applyReading(board,{type:"move", number:initial.number, slot:1, occupant:null, fromSlot:0,
    fieldId:board.fieldId, spread:board.spread},false,reader);
  assert.deepEqual(view(board).cards[0].drawnBy,guests[1]);
  applyReading(board,{type:"clarifier",number:initial.number},false,{actor:guests[0]});
  assert.deepEqual(view(board).cards[1].drawnBy,guests[0]);
  applyReading(board,{type:"return-card",number:initial.number,fieldId:board.fieldId,drawChoice:initial.drawChoice},false,reader);
  assert.equal(view(board).cards.length,1);
  assert.deepEqual(view(board).cards[0].drawnBy,guests[0]);
  assert.ok(board.deck.every(card=>!card.drawnBy));
  const holding = applyReading(board,{type:"draw"},false,{actor:guests[1]});
  applyReading(holding,{type:"place",x:.2,y:.2},false,reader);
  assert.deepEqual(view(board).cards.at(-1).drawnBy,guests[1]);
});

test("a named empty custom slot takes the next draw, persists with its notes and leaves existing cards in place", () => {
  const board = newReadingBoard();
  arrange(board,"group-3-basic",3);
  deal(board,guests[0]);
  const first = view(board).cards[0];
  const add = {type:"add-slot",name:"우리의 다음 선택",x:.87,y:.28,fieldId:board.fieldId};
  assert.throws(()=>applyReading(board,add,false,{actor:guests[1]}),e=>e.status===403);
  applyReading(board,add,false,reader);
  const extra = view(board).nextSlot;
  assert.equal(extra,4);
  assert.equal(view(board).slots[extra].custom,true);
  assert.deepEqual(view(board).cards[0],first);
  applyReading(board,{type:"note",target:"slot",text:"같이 이야기할 부분",slot:extra},false,reader);
  deal(board,guests[1]);
  assert.equal(view(board).nextSlot,1);
  assert.deepEqual([board.laid.at(-1).x,board.laid.at(-1).y],[.87,.28]);
  const restored = view(JSON.parse(JSON.stringify(board)));
  assert.equal(restored.slots[extra].name,add.name);
  assert.equal(restored.slots[extra].note,"같이 이야기할 부분");
  assert.deepEqual(restored.cards[0],first);
});
