import {applyReading,readingView,newReadingBoard} from '../../src/engine/reading.js';
import {layouts} from '../../src/layouts.js';
import {readings} from '../../src/spread-readings.js';
import {geometry} from '../../src/catalogue.js';
const images=CARD_IMAGES;
const $=id=>document.getElementById(id),field=document.querySelector('.field'),dialog=document.querySelector("dialog");
const models=layouts.filter(x=>x.majorOnly),boards=new Map();
let current=models[0];
function fresh(){
 const b=newReadingBoard();
 applyReading(b,{type:'arrange',spread:current.id},false,{isReader:true});
 boards.set(current.id,b);
}
function show(c,i){
 $('large').src=images[c.image];$('large').alt=c.name;$('large').className=c.reversed?'rev':'';
 $('zoom').textContent=c.name+' · '+(c.reversed?'역방향':'정방향');
 $('detail').textContent=current.slots[i][0]+'　'+readings[current.id].positions[i];
 $('words').textContent=c.keywords;dialog.showModal();
}
function draw(all=false){
 const b=boards.get(current.id);
 do {
  const view=readingView("solo",1,b);
  if(view.nextSlot>=current.slots.length)break;
  applyReading(b,{type:'draw-slot',spread:current.id,slot:view.nextSlot,choice:view.deckChoices.at(-1)});
 }while(all);
 render();
}
function render(){
 if(!boards.has(current.id))fresh();
 const info=readings[current.id],view=readingView('solo',1,boards.get(current.id)),n=current.slots.length;
 for(const b of document.querySelectorAll('nav button')){
  b.classList.toggle('active',b.dataset.id===current.id);b.setAttribute('aria-pressed',String(b.dataset.id===current.id));
 }
 field.replaceChildren();field.dataset.n=n;$('list').replaceChildren();
 $('name').textContent=current.name;$('q').textContent=info.example;$('meaning').textContent=info.meaning;
 for(const [i,[label,x,y]] of current.slots.entries()){
  const c=view.cards.find(o=>o.slot===i);
  const el=document.createElement('button');
  el.className='spot'+(c?' full':i===view.nextSlot?' next':'');
  el.style.left=13+74*x+'%';el.style.top=14+66*y+'%';
  el.setAttribute('aria-label',(i+1)+'번 '+label+' · '+(c?c.name+' 크게 보기':'한 장 뽑기'));
  if(c){
   const img=new Image();img.alt=c.name;img.src=images[c.image];img.className=c.reversed?'rev':'';el.append(img);
   el.onclick=()=>show(c,i);
  }else{el.textContent=i+1;el.disabled=i!==view.nextSlot;el.onclick=()=>draw()}
  const title=document.createElement('span');title.textContent=label;el.append(title);field.append(el);
  const item=document.createElement('div');item.className='entry';
  item.innerHTML='<b>'+(i+1)+'</b><div><strong>'+label+(c?'<em>'+c.name+(c.reversed?' · 역방향':'')+'</em>':'')+'</strong><small>'+info.positions[i]+'</small></div>';
  $('list').append(item);
 }
 $('count').textContent=view.cards.length+' / '+n+'장　·　남은 덱 '+view.remaining+'장';
 $('single').disabled=$('fill').disabled=view.nextSlot>=n;
}
for(const s of models){
 const b=document.createElement('button'),g=geometry(s);
 b.dataset.id=s.id;
 b.innerHTML='<svg aria-hidden="true" viewBox="0 0 600 330">'+g.points.map(p=>'<rect x="'+(p.x-26)+'" y="'+(p.y-41)+'" width="52" height="82" rx="5"/>').join('')+'</svg>'+s.name+'<small>'+s.slots.length+'장</small>';
 b.onclick=()=>{current=s;render()};document.querySelector('nav').append(b);
}
$('single').onclick=()=>draw();$('fill').onclick=()=>draw(true);
$('reset').onclick=()=>{fresh();render()};$('close').onclick=()=>dialog.close();
render();
