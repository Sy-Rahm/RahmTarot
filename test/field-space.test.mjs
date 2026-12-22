import test from "node:test";
import assert from "node:assert/strict";
import { fieldMargin,fieldAxis,fieldBounds } from "../src/field-space.js";
import { applyReading,newReadingBoard,readingView } from "../src/engine/reading.js";
import { mapRow } from "../src/card-layout.js";

test("the original spread and both outer edges round-trip on desktop and phone",()=>{
  for (const size of [368,531,1026,1513.5]) {
    const axis=fieldAxis(size,fieldMargin,70,95,v=>mapRow(v,.5,.14),v=>mapRow(v,.14,.5));
    assert.equal(axis.at(-.5),70);
    assert.equal(axis.at(1.5),2*size-95);
    assert.equal(axis.from(-10),-.5);
    assert.equal(axis.from(size*3),1.5);
    for (let i=-50;i<=150;i++) assert.ok(Math.abs(axis.from(axis.at(i/100))-i/100)<1e-10);
  }
});

test("the overview and PNG cover outer cards and empty custom positions, without adding unused margins",()=>{
  const b=newReadingBoard();
  const act=(type,params)=>applyReading(b,{type,...params},false,{isReader:true});
  const view=()=>readingView("q",1,b);
  act("arrange",{spread:"five-flow"});
  act("draw-slot",{slot:0});
  const bounds=()=>fieldBounds(view(),1000,500);
  assert.deepEqual(bounds(),{left:500,top:250,width:1000,height:500});
  act("move",{number:1,x:-.25,y:1.5});
  assert.deepEqual(bounds(),{left:250,top:250,width:1250,height:750});
  act("add-slot",{fieldId:b.fieldId,name:"바깥",x:1.5,y:-.5});
  assert.deepEqual(bounds(),{left:250,top:0,width:1750,height:1000});
  act("draw-slot",{slot:view().nextSlot});
  const placed=view().cards.find(c=>c.number===2);
  assert.equal(placed.x,1.5);
  assert.equal(placed.y,-.5);
  for(const x of [-.51,1.51,NaN,Infinity,null,"0"]){
    assert.throws(()=>act("move",{number:1,x,y:0}),{status:400});
    assert.throws(()=>act("add-slot",{fieldId:b.fieldId,x,y:0}),{status:400});
  }
});
