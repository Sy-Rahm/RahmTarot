import {cardArt} from "../src/paths.js";
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyReading, newReadingBoard, readingView} from '../src/engine/reading.js';
import {layouts} from '../src/layouts.js';
import {findLayouts} from '../src/catalogue.js';
import {matchesName} from '../src/spread-search.js';
import {fittingWidth,paintOrder,sideways} from '../src/card-layout.js';
import {exportReading} from '../src/export-reading.js';

const reader={isReader:true,actor:{id:'r',nickname:'리더'},guests:[]};
const show=b=>readingView('qa',1,b);
const act=(b,type,data)=>applyReading(b,{type,...data},false,reader);
function boardFor(spread,n=0){
  const board=newReadingBoard();
  act(board,'arrange',{spread});
  for(let i=0;i<n;i++){
    const t=show(board);
    act(board,'draw-slot',{spread,slot:t.nextSlot,choice:t.deckChoices[0]});
  }
  return board;
}

test('guide and room can find every displayed slot and both horseshoes',()=>{
  const menu=show(newReadingBoard()).spreads;
  const search=q=>menu.filter(s=>matchesName(s,q)).map(s=>s.id).sort();
  assert.equal(menu.length,55);
  for(const s of layouts) for(const [label] of s.slots){
    const ids=search(label);
    assert(ids.includes(s.id),s.name+'/'+label);
    const found=findLayouts('all',label,'').flatMap(s=>s.options.map(o=>o.id));
    for(const id of ids)assert.ok(found.includes(id),label+' · '+id);
  }
  for(const q of ['편자','말굽','호스슈 스프레드','말발굽','horseshoe']){
    assert.deepEqual(search(q),['horseshoe','horseshoe-five']);
  }
  assert.deepEqual(search('5장편자'),['horseshoe-five']);
  assert.deepEqual(search('7장 편자'),['horseshoe']);
  assert.deepEqual(search('3인 7장'),['group-3-chemistry']);
  assert.deepEqual(search('2인 궁합'),['group-2-basic','group-2-detail','group-2-mutual']);
  assert.deepEqual(search('12개월'),['year']);
  assert.deepEqual(search('6장 일자형'),['then-and-now']);
  assert.deepEqual(search('7장 일자형'),['week']);
  assert(!menu.some(s=>s.straight && s.count>7));
});

test('arched horseshoes, paired relationship, houses and year read in the intended order',()=>{
  for(const id of ['horseshoe-five','horseshoe']){
    const s=show(boardFor(id)).slots;
    const mid=s.length>>1;
    assert.equal(s[mid].name,mid===2?'뜻밖의 변수':'조언');
    for(let i=1;i<s.length;i++){
      assert(s[i].x>s[i-1].x);
      assert(i<=mid?s[i].y<s[i-1].y:s[i].y>s[i-1].y);
    }
  }
  const h=show(boardFor('twelve-houses')).slots,y=show(boardFor('year')).slots;
  assert(h[0].x<.1 && h[3].y>.9 && h[6].x>.9 && h[9].y<.1);
  assert(y[0].y<.1 && y[3].x>.9 && y[12].x===.5 && y[12].y===.5);
  assert.deepEqual(show(boardFor('relationship-pairs')).slots.map(s=>s.name),
    ['지금의 관계','나 · 겉모습','상대 · 겉모습','나 · 속마음','상대 · 속마음','나 · 바라는 점','상대 · 바라는 점']);
});

test('1.0 saved slot centres, original numbering and notes remain until explicit rearrangement',()=>{
  for(const [spread,i,x,y] of [['horseshoe',3,.5,.84],['two-cross',1,.67,.62],['celtic',0,.31,.45],
    ['twelve-houses',0,.5,.04],['week',0,.08,.18],['then-and-now',0,.18,.05]]){
    const b=newReadingBoard();b.spread=spread;
    b.slotNotes={[spread+'.'+i]:'memo'};
    const prev=show(JSON.parse(JSON.stringify(b))).slots[i];
    assert(Math.hypot(prev.x-x,prev.y-y)<1e-6,spread);
    assert.equal(prev.note,'memo');assert(!prev.turn);
    act(b,'arrange',{spread});
    const next=show(b).slots[i];assert.equal(next.note,'memo');assert.notDeepEqual([next.x,next.y],[prev.x,prev.y]);
  }
  const old=boardFor('relationship-seven');delete old.layoutRevision;
  assert.equal(show(old).slots[2].name,'나 · 속마음');
  assert(show(old).spreads.find(s=>s.id===old.spread).archived);
});

test('crossing slot follows the second position through swaps, returns and redraws',()=>{
  for(const spread of ['celtic','two-cross']){
    const board=boardFor(spread,2);
    const [a,b]=show(board).cards;
    assert.deepEqual([a.x,a.y],[b.x,b.y]);
    act(board,'move',{number:a.number,slot:1,fromSlot:0,occupant:b.number,spread,fieldId:board.fieldId});
    const t=show(board);
    assert.deepEqual(paintOrder(t,t.cards).map(c=>c.number),[b.number,a.number]);
    assert(sideways(t,t.cards.find(c=>c.number===a.number)));
    act(board,'return-card',{number:b.number,drawChoice:b.drawChoice,fieldId:t.fieldId});
    const v=show(board);assert.equal(v.nextSlot,0);
    act(board,'draw-slot',{spread,slot:0,choice:v.deckChoices[0]});
    const after=show(board);
    assert.deepEqual(paintOrder(after,after.cards).map(c=>c.slot),[0,1]);
    act(board,'arrange',{spread:'timeline'});
    assert(show(board).cards.every(c=>!sideways(show(board),c)));
  }
});

test('all field layouts have room for cards and captions except the intentional cross',()=>{
  for(const spec of layouts) for(const [width,height] of [[740,600],[980,660],[1120,480],[1536,600]]){
    const slots=spec.slots.map(([,x,y,turn])=>({x,y,turn}));
    if(spec.id==='marseille-cross')slots.push({x:.5,y:.5});
    const w=Math.min(216,Math.floor(fittingWidth(slots,slots.map(s=>s.x),{width,height},25)));
    assert(w>20,spec.id);const h=w*1.72;
    const rectangles=[];
    for(const [i,s] of slots.entries()){
      const x=w/2+4+s.x*(width-w-8),y=h/2+4+s.y*(height-h-33);
      const half=(s.turn?h:w)/2;
      assert(x>=half && x+half<=width && y>=h/2 && y+h/2+25<=height,spec.id);
      for(const r of rectangles){
        if(i===1 && s.turn===90)continue;
        assert(Math.abs(x-r.x)>=r.half+half || Math.abs(y-r.y)>=h+25,spec.id);
      }
      rectangles.push({x,y,half});
    }
  }
});

test("manual horizontal turns leave a visible gap inside preset spreads",()=>{
  for(const spec of layouts)for(const [width,height] of [[740,600],[1120,480],[1536,600]]){
    for(let chosen=0;chosen<spec.slots.length;chosen++){
      const slots=spec.slots.map(([,x,y,turn],i)=>({x,y,turn:i===chosen?90:turn}));
      if(spec.id==='marseille-cross')slots.push({x:.5,y:.5});
      const w=Math.min(216,Math.floor(fittingWidth(slots,slots.map(s=>s.x),{width,height},25,true)));
      const h=w*1.72;
      assert(w>15,spec.id);
      const blocks=[];
      for(const [i,s] of slots.entries()){
        const x=h/2+4+s.x*(width-h-8), y=h/2+4+s.y*(height-h-33),half=(s.turn?h:w)/2;
        assert(x>=half && x+half<=width && y>=h/2 && y+h/2+25<=height,spec.id);
        for(const other of blocks){
          if(i===1 && s.turn && s.x===slots[0].x && s.y===slots[0].y)continue;
          const gap=(s.turn || other.turn)?11.99:2.99;
          assert(Math.abs(x-other.x)>=other.half+half+gap || Math.abs(y-other.y)>=h+25,spec.id);
        }
        blocks.push({x,y,half,turn:s.turn});
      }
    }
  }
});

test('PNG uses crossing position, draw layer and reversal independently',async t=>{
  const ops=[];
  const ctx={fillRect(){},scale(){},save(){},translate(){},rotate(a){ops.push(a)},drawImage(img){ops.push(img.src)},restore(){}};
  globalThis.document={createElement:()=>({getContext:()=>ctx,toBlob:fn=>fn(new Blob())})};
  globalThis.Image=class{set src(v){this.url=v;this.onload()}get src(){return this.url}};
  t.after(()=>{delete globalThis.document;delete globalThis.Image});
  const b=show(boardFor('two-cross',2));
  b.cards[0].reversed=false;b.cards[1].reversed=true;
  for(const c of b.cards)c.faceUp=true;
  const [a,c]=b.cards;b.cards.reverse();
  const files=await exportReading({active:{question:'test',roundId:'test'},reader:reader.actor},b,
    ()=>({box:{width:800,height:500},cardWidth:120,cardHeight:206,xAt:x=>x*800,padY:0,h:500}));
  assert.deepEqual(ops,[cardArt(a.image),Math.PI/2,Math.PI,cardArt(c.image)]);
  assert.equal(files.length,2);
  ops.length=0;
  a.turn=270;c.turn=90;
  const [,notes]=await exportReading({active:{question:'test',roundId:'test'},reader:reader.actor},b,
    ()=>({box:{width:800,height:500},cardWidth:120,cardHeight:206,xAt:x=>x*800,padY:0,h:500}));
  assert.deepEqual(ops,[Math.PI*1.5,cardArt(a.image),Math.PI,Math.PI,cardArt(c.image)]);
  assert.match(await notes.blob.text(),/배치 회전 · 시계 방향 270°/);
});
