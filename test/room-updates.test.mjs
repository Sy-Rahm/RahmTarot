import test from "node:test";
import assert from "node:assert/strict";
import {Authority} from "../src/room/authority.mjs";
import {memoAlerts} from "../src/memo-alerts.js";
import {clearDrop, fittingWidth, mainRow, mapRow} from "../src/card-layout.js";
import {newReadingBoard,applyReading,readingView} from "../src/engine/reading.js";

test("capacity changes serialize with admissions and keep reserved guests",async()=>{
  const auth=new Authority(), owner=auth.claim(auth.mint());
  const {token,room}=await auth.create(owner.token,{name:"방",nickname:"리더",capacity:1},"local");
  const run=(key,op,data)=>auth.run(room.id,op,key,{actionId:crypto.randomUUID(),...data},"test");
  const join=()=>run(null,"join",{nickname:"가람"});
  const set=capacity=>run(token,"capacity",{capacity});
  const a=await join();
  await assert.rejects(run(a.token,"capacity",{capacity:8}),{status:403});
  for(const n of [0,9,1.5,"3",null,undefined])await assert.rejects(set(n),{status:400});
  await assert.rejects(join(),{status:409});
  const [,b]=await Promise.all([set(2),join()]);
  const rec=auth.rooms.get(room.id);
  const [hash,user]=[...rec.sessions.entries()].find(([,s])=>s.key===rec.room.state.room.members[2].key);
  rec.room.online.delete(user.key);
  await assert.rejects(set(1),{status:409});
  assert.equal((await run(a.token,"view")).room.capacity,2);
  rec.room.online.add(user.key);
  await run(b.token,"leave",{memberId:b.room.me.id,roundId:null});
  await set(1);
  assert.equal(rec.sessions.has(hash),false);
  const messages=rec.room.snapshot(rec.room.reader).room.messages;
  assert.deepEqual(messages.map(m=>[m.nickname,m.text]),[["가람","입장"],["가람 #2","입장"],["가람 #2","퇴장"]]);
  assert(messages.every(m=>m.system));
  await run(a.token,"chat",{text:"재접속",system:true});
  assert.equal(rec.room.state.room.messages.at(-1).system,undefined);
});

test("guest memo counts follow distinct visible notes and reset on permission changes",()=>{
  const alerts=memoAlerts();
  const update=(card,slot="",summary="",fieldId="A")=>alerts.observe({id:"room",me:{id:"g"},active:{roundId:"q"},
    table:{fieldId,summary,spread:"one",cards:[{image:"a",number:1,note:card}],slots:[{note:slot}]}});
  update("");update("a");update("ab");update("abc");
  assert.equal(alerts.count(),1);
  assert.equal(alerts.first(),"card-1");
  update("abc","def","ghi");
  assert.equal(alerts.count(),3);
  alerts.read("card");
  assert.equal(alerts.count(),2);
  update("abc","","ghi");
  assert.equal(alerts.first(),"summary");
  alerts.observe(null);
  assert.equal(alerts.count(),0);
  update("abc","def","ghi");
  assert.equal(alerts.count(),0);
  update("new","def","ghi");
  assert.equal(alerts.count("card"),1);
  update("new","old","ghi","B");
  assert.equal(alerts.count(),0);
});

const guests=Array.from({length:8},(_,i)=>({id:String(i),nickname:"손님"+i}));
const actor={id:"r",nickname:"리더"};
const view=b=>readingView("q",1,b);
function act(b,type,fields={}){
  applyReading(b,{type,...fields},false,{actor,isReader:true,guests});
}
test("every spread keeps its crossing and has usable space for an attached card",()=>{
  for(const spec of view(newReadingBoard()).spreads){
    const b=newReadingBoard();
    act(b,"arrange",{spread:spec.id,memberIds:guests.slice(0,spec.participantCount).map(m=>m.id)});
    for(let i=0;i<spec.count;i++)act(b,"draw-slot",{slot:i,spread:spec.id,choice:view(b).deckChoices[0]});
    for(const parent of b.laid){
      const next=structuredClone(b);
      act(next,"clarifier",{number:parent.number});
      const t=view(next),row=mainRow(t),child=t.cards.at(-1);
      assert(child.autoPlaced);
      if(spec.id==="five-flow"){
        assert.equal(child.x,parent.x);
        assert.equal(child.y,1);
        assert(row<.5);
      }
      const slots=t.slots.slice(0,spec.count);
      if(t.synthesis)slots.push(t.synthesis);
      slots.push(child);
      const points=slots.map(c=>({...c,y:mapRow(c.y,.5,row)}));
      for(const p of slots)assert(Math.abs(mapRow(mapRow(p.y,.5,row),row,.5)-p.y)<1e-6);
      for(const [width,height] of [[1383,747],[974,435],[740,600],[540,330]]){
        const limit=Math.floor(fittingWidth(points,points.map(c=>c.x),{width,height},25,slots.some(c=>c.turn)));
        assert(limit>=16,spec.id+" #"+parent.number+" "+width+" "+limit);
      }
      // An extra draw can occupy the old clarifier centre.
      for(let n=0;n<2;n++){
        const state=view(next);
        act(next,"draw-slot",{slot:state.nextSlot,spread:spec.id,choice:state.deckChoices[0]});
        const now=view(next),cards=now.cards;
        const items=cards.map(c=>({...c,turn:now.slots[c.slot]?.turn,y:mapRow(c.y,.5,mainRow(now))}));
        const size=fittingWidth(items,items.map(c=>c.x),{width:974,height:435},25,items.some(c=>c.turn));
        assert(size>15,spec.id+" overflow on "+parent.number);
      }
    }
  }
});
test("a near miss cannot leave a card covering its neighbour",()=>{
  const a={number:1,x:.25,y:.5},b={number:2,x:.75,y:.5};
  const g={cardWidth:100,cardHeight:172,padX:50,padY:86,w:500,h:300,xAt:x=>50+x*500,yAt:y=>86+y*300,xFromLeft:x=>(x-50)/500,yFromTop:y=>(y-86)/300};
  const table={cards:[a,b]};
  assert.deepEqual(clearDrop(table,a,{x:.2,y:.5},g),{x:.2,y:.5});
  const dest=clearDrop(table,a,{x:.64,y:.5},g);
  assert.ok(g.xAt(b.x)-g.xAt(dest.x)>=106);
});
