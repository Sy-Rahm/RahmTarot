import {findFamilies, spreadLabel as label, modeOf, preferredMode} from './spread-families.js';
import {savedSpreads, customSpec, customRows, changeSaved, freeTerms} from './custom-spreads.js';
import {spreadEditor} from './spread-editor.js';
import {matchesName} from './spread-search.js';
import {preferences, toggleFavorite, replacePreference} from './spread-preferences.js';
import {layouts} from './layouts.js';
import {readings} from './spread-readings.js';
import {geometry} from './catalogue.js';

const $=id=>document.getElementById(id);
const data=new Map(layouts.map(s=>[s.id,s]));
const scopes=[['all','전체'],['relationship','관계'],['major','메이저'],['straight','일자형'],['personal','개인'],['group','다인'],['favorites','즐겨찾기'],['recent','최근']];
const starIcon='<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.65" fill="none" stroke-linejoin="round"><path d="m12 2 3.16 6.4 7.07 1.03-5.11 4.98 1.2 7.04L12 18.13l-6.32 3.32 1.2-7.04L1.77 9.43 8.84 8.4Z"/></svg>';
const svgNS='http://www.w3.org/2000/svg';
function svg(tag,props={}){
 const e=document.createElementNS(svgNS,tag);
 for(const [k,v] of Object.entries(props))e.setAttribute(k,v);
 return e;
}
const el=(tag,cls,text)=>{
 const e=document.createElement(tag);e.className=cls;
 if(text!==undefined)e.textContent=text;
 if(tag==='button')e.type='button';
 return e;
};
const pressed=(el,value)=>el.setAttribute('aria-pressed',String(value));
const guestCount=room=>room.members.filter(m=>!m.isReader).length;
const eligible=(s,room)=>!s.participantCount||s.participantCount<=guestCount(room);
const sizes=row=>(row.counts.length>2?row.counts[0]+'~'+row.counts.at(-1):row.counts.join(', '))+'장';
function area(spec) {
 if(!spec.template)return geometry(data.get(spec.id));
 const {slots}=spec.template;
 // Fit the extended field in the preview without clipping the outer cards.
 const extended=slots.some(p=>p.x<0 || p.x>1 || p.y<0 || p.y>1);
 const axis=n=>extended ? .25+n*.5 : n;
 const preview=geometry({id:spec.id,slots:slots.map(p=>[p.name,axis(p.x),axis(p.y),p.turn])});
 preview.width=Math.max(10,preview.width);
 return preview;
}

// Both sizes follow the field's coordinates and actual order. Never use a player's name for a thumbnail.
function diagram(spec,mini=false){
 const {points,width:w,height}=area(spec);
 const map=svg("svg",{viewBox:"0 0 600 "+height,"aria-hidden":"true",focusable:"false"});
 map.classList.add(mini?'sp-mini':'sp-map');
 for(const pt of points){
  const {x,y,n,turn}=pt, h=turn?w:w*1.52,b=turn?w*1.52:w;
  const g=svg('g',{transform:'translate('+x+' '+y+')','data-point':n});
  const fixed=n===1 && points[1]?.turn===90 && points[1].x===x && points[1].y===y;
  const border=svg('rect',{x:-b/2,y:-h/2,width:b,height:h,rx:mini?7:4});
  g.append(border);
  if(!mini){
   const inside=svg('rect',{x:-b/2+3.7,y:-h/2+3.7,width:b-7.4,height:h-7.4,rx:2.2,class:'sp-inset'});
   g.append(inside);
   const yy=fixed ? -h/2+Math.min(13,w*.12):0;
   const number=svg('text',{x:0,y:yy,'dominant-baseline':'central','text-anchor':'middle','font-size':fixed?Math.min(22,w*.3):Math.min(29,w*.65)});
   number.textContent=n;
   if(fixed){
    // Reserve an exposed corner for the lower card of a crossed pair.
    number.setAttribute('x',-w/2+2);number.setAttribute('y',-h/2+1);
    g.append(svg('circle',{cx:-w/2+2,cy:-h/2+1,r:Math.min(16,w*.37)}));
   }
   g.append(number);
  }
  map.append(g);
 }
 return map;
}
function group(target,items,key,current,onSelect){
 for(const [value,name] of items){
  const b=el('button','sp-filter',name);b.dataset[key]=value;
  if(key==='size'&&value)b.setAttribute('aria-label',value+'장');
  pressed(b,current===value);
  b.onclick=()=>onSelect(value);target.append(b);
 }
}

export function setupSpreadPicker({current,modal,onChoose,onFavorite}){
 const open=$('find-spread'),dialog=$('dialog'),pinned=$('spread-shortcuts');
 function specFor(table,id){
  if(id.startsWith("custom-")){
   const saved=savedSpreads().find(s=>s.id===id);
   return saved && customSpec(saved);
  }
  return table.spreads.find(s=>s.id===id&&!s.archived);
 }
 const mobile=matchMedia('(max-width: 775px)');
 let field=null,ui=null,busy=false,pinStamp='';
 function editable(room){
  return room?.me?.isReader && room.table && !room.table.locked && !room.table.holding &&
   room.table.fieldId===field;
 }
 function choose(id){
  const room=current();
  if(busy||!field||!editable(room))return;
  const live=id==='order'?{id:'order'}:specFor(room.table,id);
  if(!live||!eligible(live,room))return;
  if(ui&&ui.node.isConnected&&dialog.open){ui=null;dialog.close()}
  onChoose(live,true);
 }
 function shortcuts(room,prefs){
  const table=room.table;
  const stamp=JSON.stringify([field,prefs.favorites,table.spread,guestCount(room),busy]);
  if(pinStamp===stamp)return;
  pinStamp=stamp;
  const specs=prefs.favorites.map(id=>specFor(table,id)).filter(Boolean).slice(0,3);
  pinned.hidden=!specs.length;pinned.replaceChildren();
  for(const s of specs){
   const b=el('button','sp-shortcut');b.dataset.quick=s.id;
   b.innerHTML=starIcon;
   const text=label(s);b.append(el('span','',text));
   b.title=text+(!eligible(s,room)?' (게스트 '+s.participantCount+'명 필요)':'');
   b.setAttribute('aria-label',b.title);
   b.disabled=busy||!eligible(s,room);pressed(b,s.id===table.spread);
   b.onclick=()=>choose(s.id);pinned.append(b);
  }
 }
 function refresh(room,working=busy){
  busy=working;
  const next=room?.me?.isReader&&room.table&&!room.table.locked&&!room.table.holding?room.table.fieldId:null;
  if(ui&&(!dialog.open||!ui.node.isConnected))ui=null;
  if(field!==next){
   if(ui){ui=null;dialog.close()}
   field=next;pinStamp='';
   pinned.hidden=true;pinned.replaceChildren();
  }
  if(!field)return;
  const prefs=preferences();
  shortcuts(room,prefs);
  if(!ui)return;
  const state=JSON.stringify([room.table.spread,room.table.cards.length,room.table.participants?.length,guestCount(room),busy,prefs]);
  if(ui.state!==state){ui.state=state;ui.draw(false)}
 }
 dialog.addEventListener('close',()=>{if(!dialog.open)ui=null});
 open.onclick=()=>openPicker();
 function openPicker(preselect,initial="all"){
  const room=current();
  if(busy||!field||!editable(room))return;
  const node=el('div','sp-picker');
  node.innerHTML='<div class="sp-controls">'+
   '<label class="sp-search"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg><input type="search" aria-label="스프레드 검색" autocomplete="off" placeholder="배열명, 자리명, 인원 검색"></label>'+
   '<div class="sp-sizes" role="group" aria-label="카드 장수"><span>장수</span></div></div>'+
   '<div class="sp-browser"><div class="sp-menu"><div class="sp-tabs" role="group" aria-label="배열 분류"></div>'+
   '<div class="sp-pinned"><button type="button" class="sp-free" data-spread="order">자유 배열</button>'+
   '<button type="button" class="sp-mine">내 배열</button><button type="button" class="sp-save">배열 저장</button></div>'+
   '<div class="sp-total" role="status"></div><div class="sp-rows" role="group" aria-label="스프레드 목록"></div></div>'+
   '<section class="sp-detail" aria-label="배열 미리보기"><button class="sp-back" type="button">‹ 목록</button><div class="sp-overview"></div></section></div>'+
   '<div class="sp-foot"><div class="sp-current"><span>사용 중</span><strong></strong></div><button type="button" class="sp-mobile-free">자유 배열</button><button type="button" class="sp-apply">적용</button></div>';
  const get=css=>node.querySelector(css),search=get('input'),list=get('.sp-rows'),body=get('.sp-overview'),detail=get('.sp-detail');
  const apply=get('.sp-apply'),back=get('.sp-back'),free=get('.sp-free'),total=get('.sp-total');
  const mine=get('.sp-mine'),save=get('.sp-save'),mobileFree=get('.sp-mobile-free');
  const templates=savedSpreads();
  let scope=initial,count="",query="",selected=preselect||room.table.spread||"five-flow",rows=[],active=null,showDetails=false;
  function edit(previous,blank=false){
   if(!editable(current())||busy)return;
   const original=field;
   const editor=spreadEditor({table:current().table,previous,blank,modal,
    canSave:()=>original===field&&editable(current())&&!busy,onFavorite,
    back:id=>{pinStamp='';openPicker(id,id?"mine":scope)}
   });
   ui={node:editor,draw:()=>{}};
  }
  function remove(template){
   const form=el("div","sp-remove-form"),actions=el("div","modal-actions");
   const cancel=el("button","","취소"),yes=el("button","primary sp-confirm-delete","삭제");
   const message=el("p","","현재 리딩은 그대로 유지됩니다.");
   message.setAttribute("role","status");
   cancel.onclick=()=>openPicker(template.id,"mine");
   yes.onclick=()=>{
    if(!editable(current())||busy)return;
    const error=changeSaved(template,null);
    if(error){message.textContent=error;return}
    onFavorite?.(replacePreference(template.id,null));
    pinStamp='';openPicker(null,"mine");
   };
   actions.append(cancel,yes);form.append(message,actions);
   ui={node:form,draw:()=>{}};
   modal(template.name+" 배열을 삭제할까요?",form);
   cancel.focus();
  }
  const indexOf=(row,id)=>row.options.some(s=>s.id===id);
  const mode=row=>row.options.find(s=>s.id===selected) || preferredMode(row,current().table);
  const makeKey=row=>scope==='favorites'||scope==='recent'?row.id:row.root;
  function reveal(){
   const button=list.querySelector('[aria-pressed=true]');
   if(!button)return;
   const r=button.getBoundingClientRect(),l=list.getBoundingClientRect();
   if(r.top<l.top||r.bottom>l.bottom)list.scrollTop+=r.top-l.top-(l.height-r.height)/2;
  }
  function stage(row,s,expand){
   active=row;selected=s.id;
   if(expand&&mobile.matches){showDetails=true;node.classList.add('sp-show-details')}
   const saved=preferences().favorites;
   for(const b of list.querySelectorAll('.sp-row')){
    const on=b.dataset.spread===makeKey(row);
    pressed(b,on);
    if(on){
     b.querySelector('.sp-mini').replaceWith(diagram(s,true));
     b.querySelector('.sp-row-star').hidden=!saved.includes(s.id);
    }
   }
   updateDetail();
   if(expand&&mobile.matches)back.focus({preventScroll:true});
  }
  function updateDetail(){
   const r=current(),s=mode(active),info=readings[s.id],currentId=r.table.spread;
   const wasStar=preferences().favorites.includes(s.id),need=s.participantCount||0;
   const hasPeople=eligible(s,r),already=s.id===currentId;
   const title=el('div','sp-info-line');
   const header=el('div','sp-title');
   header.append(el('h3','',active.name),el('span','sp-size-note',s.count+'장'));
   if(s.majorOnly)header.append(el('span','sp-deck-badge','메이저 전용'));
   const star=el('button','sp-favorite');star.innerHTML=starIcon;star.dataset.star=s.id;
   star.title=wasStar?'즐겨찾기 해제':'즐겨찾기 추가';star.setAttribute("aria-label",star.title);pressed(star,wasStar);
   star.onclick=()=>{
    const stored=toggleFavorite(s.id);onFavorite?.(stored);
    refresh(current());
    (get('.sp-favorite')||get('.sp-reset')||search).focus({preventScroll:true});
   };
   title.append(header,star);body.replaceChildren(title);
   if(active.options.length>1){
    const variants=el('div','sp-modes');
    variants.setAttribute('role','group');variants.setAttribute('aria-label','읽는 방식');
    for(const option of active.options){
     const b=el('button','sp-variant',modeOf(option.id)||option.name);
     b.dataset.mode=option.id;pressed(b,s.id===option.id);
     b.onclick=()=>{
      stage(active,option,false);
      Array.from(body.querySelectorAll('[data-mode]')).find(v=>v.dataset.mode===option.id)?.focus({preventScroll:true});
     };
     variants.append(b);
    }
    body.append(variants);
   }else if(modeOf(s.id)){
    body.append(el('div','sp-variant-label',modeOf(s.id)));
   }
   const excluded=s.majorOnly?r.table.cards.filter(c=>c.family==="마이너 아르카나").length:0;
   const note=s.majorOnly?(excluded?"적용하기 전에 필드의 마이너 "+excluded+"장을 덱에 돌려놓을지 확인해요.":"메이저 22장만 써요. 보조 카드도 같은 덱에서 뽑아요."):need?hasPeople?'게스트 '+need+'명을 지정하는 배열이에요.':'게스트 '+need+'명이 필요해요. 현재 '+guestCount(r)+'명':
      s.id==='marseille-cross'?'메이저 카드 4장으로 가운데 종합 카드를 계산해요.':null;
   const example=el('div','sp-example',info?.example||'');
   const canvas=el('div','sp-canvas');
   canvas.append(diagram(s));
   const keys=el('div','sp-keys');
   const {points}=area(s);
   keys.dataset.size=points.length>10?'many':points.length>5?'medium':'few';
   for(const p of points){
    const key=el('div','sp-key');key.dataset.point=p.n;
    key.append(el('span','sp-number',p.n),el('span','sp-label',p.label));
    keys.append(key);
   }
   if(s.template){
    const actions=el('div','sp-custom-actions');
    const modify=el('button','sp-edit','수정'),del=el('button','sp-delete','삭제');
    modify.onclick=()=>edit(s.template);
    del.onclick=()=>remove(s.template);
    actions.append(el('span','','내 배열'),modify,del);
    body.append(actions);
   }else body.append(example);
   body.append(canvas,keys);
   if(note)body.append(el('div','sp-need'+(!hasPeople?' sp-warning':''),note));
   const sameGroup=need&&r.table.participants?.length===need&&r.table.participants.every(m=>r.members.some(x=>x.id===m.id));
   apply.textContent=already?'사용 중':!hasPeople?'게스트 '+need+'명 필요':need&&!sameGroup?'참여자 선택':'적용';
   apply.disabled=busy||already||!hasPeople;
   apply.dataset.apply=s.id;
   detail.scrollTop=0;
  }
  body.onpointerover=e=>{
   const p=e.target.closest('[data-point]')?.dataset.point;
   for(const a of body.querySelectorAll('[data-point]'))a.classList.toggle('sp-on',a.dataset.point===p);
  };
  body.onpointerleave=()=>body.querySelectorAll('.sp-on').forEach(a=>a.classList.remove('sp-on'));
  function listView(){
   showDetails=false;node.classList.remove('sp-show-details');
   reveal();
  }
  function filter(){
   listView();
   draw(true);
   list.scrollTop=0;
   if(active)reveal();
  }
  function draw(reset){
   const r=current(),table=r.table,prefs=preferences();
   const pinned=scope==='favorites'||scope==='recent';
   const mineRows=customRows(templates,scope,query,count,prefs);
   const regular=scope==="mine"?[]:findFamilies(table.spreads.filter(s=>data.has(s.id)),scope,query,count,prefs);
   rows=[...mineRows,...regular];
   if(pinned)rows.sort((a,b)=>prefs[scope].indexOf(a.id)-prefs[scope].indexOf(b.id));
   const hit=!!query && matchesName({title:freeTerms,count:0},query);
   free.classList.toggle("sp-hit",hit);
   pressed(free,!table.spread);
   pressed(mine,scope==="mine");
   mine.textContent="내 배열"+(templates.length?" "+templates.length:"");
   const last=list.scrollTop;
   const now=table.spreads.find(s=>s.id===table.spread);
   get('.sp-current strong').textContent=label(now);
   free.disabled=save.disabled=busy;
   mobileFree.disabled=busy||!table.spread;
   free.title=table.spread?"카드 위치를 유지하고 배열 해제":"사용 중";
   for(const b of node.querySelectorAll('[data-scope]'))pressed(b,b.dataset.scope===scope);
   for(const b of node.querySelectorAll('button[data-size]'))pressed(b,b.dataset.size===count);
   total.textContent=(pinned?rows.length+'개':rows.length+'종')+(count?' ('+count+'장)':'');
   const frag=document.createDocumentFragment();
   if(scope==="mine"||hit){
    const create=el("button","sp-create","새로 만들기");
    create.onclick=()=>edit(null,true);
    frag.append(create);
   }
   if(!rows.length){
    listView();
    const text=hit?"자유 배열로 바꿔도 카드 위치는 유지됩니다.":scope==="mine"&&!templates.length?"저장한 배열이 없습니다.":scope==="favorites"&&!prefs.favorites.length?"배열 옆의 별을 누르면 여기에 모여요.":scope==='recent'&&!prefs.recent.length?"아직 사용한 스프레드가 없어요.":"조건에 맞는 스프레드가 없어요.";
    const empty=el('div','sp-empty',text);
    const resetButton=el('button','sp-reset','전체 보기');
    resetButton.onclick=()=>{scope='all';count=query=search.value='';filter();search.focus()};
    if(hit || (scope==="mine"&&!templates.length))empty.append(frag);
    else empty.append(resetButton);
    list.replaceChildren(empty);
    body.replaceChildren();
    if(hit || scope==="mine"&&!templates.length){
     body.append(el("div","sp-empty","배열 저장에서 현재 배치를 저장할 수 있습니다."));
    }
    active=null;selected=null;apply.disabled=true;apply.textContent='적용';delete apply.dataset.apply;return;
   }
   let previous=null;
   const chosen=rows.find(row=>indexOf(row,selected))||rows.find(row=>indexOf(row,table.spread))||rows[0];
   for(const row of rows){
    if(!pinned&&previous!==row.section){
     const header=el('h3','sp-section',row.section);
     if(!previous){
      const number=el('span','sp-result-count',total.textContent);
      number.setAttribute('aria-hidden','true');header.append(number);
     }
     previous=row.section;frag.append(header);
    }
    const s=mode(row),b=el('button','sp-row');
    b.dataset.spread=makeKey(row);
    const desc=el('span','sp-name'),name=el('strong','',row.name);
    const favorite=el('span','sp-row-star');favorite.innerHTML=starIcon;favorite.hidden=!prefs.favorites.includes(s.id);
    desc.append(name,favorite);
    const detail=s.majorOnly?'메이저 전용':pinned||row.options.length===1?modeOf(s.id):row.options.length+'가지 방식';
    if(detail)desc.append(el('small','',detail));
    b.append(diagram(s,true),desc,el('span','sp-amount',sizes(row)));
    if(indexOf(row,table.spread))b.setAttribute("data-current","true");
    b.onclick=()=>stage(row,mode(row),true);
    frag.append(b);
   }
   list.replaceChildren(frag);
   stage(chosen,mode(chosen),false);
   list.scrollTop=reset?0:last;
  }
  group(get('.sp-tabs'),scopes,'scope',scope,value=>{scope=value;filter()});
  const counts=Array.from(new Set([...room.table.spreads.filter(s=>data.has(s.id)&&!s.archived).map(s=>s.count),...templates.map(t=>t.slots.length)])).sort((a,b)=>a-b);
  group(get('.sp-sizes'),[['','전체'],...counts.map(n=>[String(n),String(n)])],'size',count,value=>{count=count===value?'':value;filter()});
  search.oninput=()=>{query=search.value.trim();filter()};
  search.onkeydown=e=>{
   if(e.isComposing||e.keyCode===229)return;
   if(e.key==='Enter'||e.key==='ArrowDown'){
    e.preventDefault();
    const b=list.querySelector('.sp-row[aria-pressed=true]');
    if(!b){
     if(free.classList.contains("sp-hit")){
      if(e.key==="Enter")free.click();else free.focus();
     }
     return;
    }
    if(e.key==='Enter'&&rows.length===1)b.click();
    (mobile.matches&&showDetails?back:b).focus();
   }else if(e.key==='Escape'&&search.value){
    e.preventDefault();e.stopPropagation();search.value=query='';filter();
   }
  };
  list.onkeydown=e=>{
   if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
   const buttons=Array.from(list.querySelectorAll('.sp-row')),index=buttons.indexOf(e.target);
   if(index===-1)return;
   e.preventDefault();
   const i=e.key==='Home'?0:e.key==='End'?buttons.length-1:index+(e.key==='ArrowUp'?-1:1);
   const b=buttons[Math.min(buttons.length-1,Math.max(0,i))];
   b.focus();if(!mobile.matches)b.click();
  };
  apply.onclick=()=>{if(active&&!apply.disabled)choose(selected)};
  back.onclick=()=>{listView();list.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})};
  free.onclick=mobileFree.onclick=()=>choose('order');
  mine.onclick=()=>{
   scope=scope==="mine"?"all":"mine";
   count=query=search.value="";
   filter();
  };
  save.onclick=()=>edit(null);
  node.onkeydown=e=>{
   if(e.key==='Escape'&&mobile.matches&&showDetails){e.preventDefault();e.stopPropagation();back.click()}
  };
  modal("스프레드 선택",node);
  ui={node,draw,state:''};refresh(current());
  if(preselect && active && mobile.matches)stage(active,mode(active),true);
  else if(!mobile.matches)search.focus({preventScroll:true});
  else (get('.sp-tabs [aria-pressed=true]')||mine).focus({preventScroll:true});
  reveal();
 };
 return refresh;
}
