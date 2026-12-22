import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {findLayouts,geometry} from "../src/catalogue.js";
import {layouts} from "../src/layouts.js";
import {findFamilies,families} from "../src/spread-families.js";
import {readings} from "../src/spread-readings.js";
import {currentRelease} from "../src/handbook-data.js";

test('Every reading remains reachable. Shape alone does not determine a reading.',()=>{
 const rows=findLayouts("all","","");
 assert.equal(rows.length,37);
 assert.equal(families.length,37);
 assert.deepEqual(["basic","special","examples","major"].map(k=>findLayouts(k,"","").length),[20,11,3,3]);
 assert.equal(layouts.length,55);
 assert.deepEqual(rows.flatMap(r=>r.options.map(s=>s.id)).sort(),layouts.map(s=>s.id).sort());
 assert.equal(new Set(layouts.map(s=>JSON.stringify([s.people||0,s.slots]))).size,55);
 const shapes=Object.groupBy(layouts,s=>JSON.stringify(s.slots.map(p=>p.slice(1)).sort()));
 assert.equal(Object.keys(shapes).length,45);
 assert.equal(Object.values(shapes).filter(g=>g.length>1).length,6);
 for(const s of layouts){
  const {points}=geometry(s);
  assert.equal(points.length,readings[s.id].positions.length);
  assert.equal(points.length,s.slots.length+(s.id==="marseille-cross"?1:0));
  assert.ok(points.every(p=>p.label&&Number.isFinite(p.x)&&Number.isFinite(p.y)));
 }
});
test('Filters compose without losing specialized spreads or additional modes',()=>{
 const seven=findLayouts("all","","7");
 assert.equal(seven.length,9);assert.equal(seven.flatMap(r=>r.options).length,11);
 assert.deepEqual(seven,findLayouts("all","7장",""));
 assert.deepEqual(findLayouts("relationship","","7").map(r=>r.id),["mutual","trio","relationship-pairs"]);
 assert.equal(findLayouts("all","2인 궁합","7")[0].id,'group-2-mutual');
 assert.equal(findLayouts("all","5장 부정","")[0].id,'five-flow');
 assert.deepEqual(findLayouts("straight","","").map(s=>s.count).sort(),[2,3,4,5,6,7]);
 assert.equal(findLayouts("all","생명의 나무","")[0].count,10);
 assert.equal(findLayouts("all","1년","13")[0].id,"year");
 const ids=["three-advice","timeline","group-2-mutual"];
 const menu=layouts.map(s=>({...s,count:s.slots.length}));
 for(const type of ["favorites","recent"]){
  const pinned=findFamilies(menu,type,"","",{[type]:ids});
  assert.deepEqual(pinned.map(r=>r.id),ids);assert.ok(pinned.every(r=>r.options.length===1));
  assert.deepEqual(findFamilies(menu,type,"","3",{[type]:ids}).map(r=>r.id),ids.slice(0,2));
 }
});
test('Launch pages and release notes identify the same official web version',()=>{
 assert.equal(currentRelease.version,JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version);
 for(const name of ["index","reader","guest","install","guide","atlas"]){
  const html=readFileSync(new URL('../dist/'+name+'.html',import.meta.url),'utf8');
  assert.ok(html.includes(currentRelease.version),name);
  assert.doesNotMatch(html,/1\.7\.1|1\.8\.0|시험판|리더 등록/);
  if(!['guest','install'].includes(name))assert.ok(html.includes('/RahmTarot/guide.html#patches'));
 }
});
