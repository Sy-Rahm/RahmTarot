import {familyOf, findFamilies, modeOf} from "./spread-families.js";
import { layouts } from "./layouts.js";
import { readings } from "./spread-readings.js";
import { references, glossary } from "./handbook-data.js";
import { matchesName } from "./spread-search.js";

const normalize = t=>t.normalize("NFKC").toLowerCase().replace(/[\s,\u00b7()_\-]/g,"");
const field = (name,placeholder)=>`<label class="hb-search"><span class="sr-only">${name}</span><input type="search" placeholder="${placeholder}" autocomplete="off"></label>`;
const empty = '<div class="hb-empty">검색 결과가 없습니다. <button type="button" data-reset>전체 보기</button></div>';

export function showTerms(root) {
  root.innerHTML = `<div class="hb-filter">${field('용어 검색','한글, 영문, 뜻 검색')}
     <span class="hb-count" role="status"></span></div>
     <div class="hb-switch" role="group" aria-label="용어 분류">${['전체',...glossary.map(g=>g.name)].map((n,i)=>`<button type="button" data-group="${i}">${n}</button>`).join("")}</div>
     <div class="hb-definitions"></div>`;
  let group = 0;
  const query = root.querySelector("input");
  const output = root.querySelector(".hb-definitions");
  const draw = ()=>{
    let total=0;
    for(const b of root.querySelectorAll("[data-group]")) b.setAttribute("aria-pressed", +b.dataset.group === group);
    output.innerHTML = glossary.map(({name,entries},i)=>{
      if (group && group !== i+1) return "";
      const matches = entries.filter(row=>normalize(row.join(" ")).includes(normalize(query.value)));
      total+=matches.length;
      return matches.length ? `<h2>${name}</h2><dl>${matches.map(([ko,en,def])=>
        `<div><dt>${ko}<span lang="en">${en}</span></dt><dd>${def}</dd></div>`).join("")}</dl>` : "";
    }).join("") || empty;
    root.querySelector(".hb-count").textContent = total+"개";
  };
  query.oninput = draw;
  root.onclick = e=>{
    const b=e.target.closest("button");
    if(!b) return;
    if (b.hasAttribute("data-reset")) { query.value=""; group=0; query.focus(); }
    else group=Number(b.dataset.group);
    draw();
  };
  draw();
}

const notes = {
  "major-bond":"① 왼쪽 위에서 ② 아래로, 이어서 ③ 오른쪽 위로 읽는다. 메이저 세 장으로 관계의 과거와 현재, 앞으로의 방향을 짚는 배열을 변형했다.",
  "major-turn":"왼쪽 ①과 ②를 한 쌍으로 읽고 ③에서 방향을 정한다. 오른쪽 ④와 ⑤는 다음 행동으로 연결한다. 람타로에서 만든 배열이다.",
  "major-circle":"가운데 ①을 놓고 10시 방향 ②부터 반시계 방향으로 뽑는다. 찰스 샌의 배열을 바탕으로 람타로에서는 여덟 장을 직접 고른다. 자리별 질문은 리딩 예시다.",
  "two-side":"① 현재 상황과 ② 막히는 점을 나란히 놓는다. 조언이 필요하면 세 장 일렬의 ‘상황, 문제, 조언’으로 이어 간다.",
  "three-advice":"① 상황과 ② 문제를 확인하고 ③ 조언에서 바로 시도할 행동을 찾는다.",
  "cross-pair":"왼쪽 ①과 오른쪽 ②를 먼저 놓는다. 가운데 ③ 관계를 읽고 위 ④와 아래 ⑤를 비교한다.",
  "decision-three":"① 현재를 기준으로 A는 ②와 ⑤, B는 ③과 ⑥, C는 ④와 ⑦을 한 쌍으로 읽는다.",
  answer:"윗줄을 왼쪽부터 먼저 놓고 아랫줄을 채운다. 세로로 ①과 ④는 원인, ②와 ⑤는 해법, ③과 ⑥은 숨은 문제로 읽는다.",
  mutual:"양옆에 두 장씩, 가운데에 세 장을 둔다. ①과 ④, ②와 ③을 대각선으로 비교한 뒤 ⑤ 접점, ⑥ 차이, ⑦ 조율점을 읽는다.",
  infinity:"거리감(①과 ⑤), 의식한 동기(②와 ⑥), 무의식(⑧과 ④), 접점과 갈등(③과 ⑦)을 짝지어 비교한다.",
  priestess:"①과 ②는 십자로 겹친다. ③~⑤는 달의 변화, ⑥과 ⑦은 두 기둥이다. ⑧ 다음 전개까지 읽은 뒤 ⑨를 뽑는다.",
  door:"⑥과 ⑦, ⑧과 ⑩을 비교한다. ③ 자물쇠에서 멈춘 이유를 살피고 ⑪ 열쇠에서 풀 방법을 찾는다.",
  one:"카드 한 장으로 지금 필요한 조언을 읽는다.",
  "keep-release":"두 장을 나란히 놓고 유지할 것과 내려놓을 것을 나눈다.",
  "two-cross":"① 현재 상황 위에 ② 가로막는 점을 가로로 겹친다. 가로 배치와 카드의 정방향과 역방향은 별개다.",
  "situation-action-result":"왼쪽부터 현재 상황, 취할 행동, 예상 결과를 읽는다.",
  timeline:"왼쪽부터 시간 순서대로 읽는다.",
  relation:"양 끝에 나와 상대의 카드를 놓고 가운데에서 두 사람의 관계를 읽는다.",
  "four-weeks":"첫 주부터 4주간의 변화를 한 장씩 읽는다.",
  elements:"윗줄은 불과 물, 아랫줄은 공기와 흙이다. 각 원소가 나타내는 행동과 감정, 생각과 현실 자원을 비교한다.",
  "marseille-cross":"메이저 네 장의 번호로 가운데 종합 카드(Σ)를 계산한다. 중앙 카드는 따로 뽑지 않는다.",
  "five-flow":"과거와 현재를 잇는 단서를 두 번째 자리에서 찾고, 네 번째 자리에서 흐름을 막는 요인을 읽는다.",
  decision:"첫 장이 현재다. 윗줄은 선택 A, 아랫줄은 선택 B의 과정과 결과다.",
  cross:"현재를 가운데 놓고 양옆에서 도움과 걸림돌, 위아래에서 조언과 전망을 읽는다.",
  "horseshoe-five":"왼쪽 아래부터 시작해 ② 예상한 전개와 꼭대기의 ③ 뜻밖의 변수를 비교한다. 오른쪽으로 내려가며 가까운 미래와 먼 미래를 읽는다.",
  pentagram:"오른쪽 아래에서 시작해 오각형의 둘레를 반시계 방향으로 읽는다. 맨 위 ③은 네 원소를 아우르는 방향이다.",
  "then-and-now":"왼쪽 세 장은 그때, 오른쪽 세 장은 지금이다. ①④ 바람, ②⑤ 두려움, ③⑥ 선택을 짝지어 비교한다.",
  pyramid:"아래 세 장으로 상황을 짚고, 가운데 두 장으로 행동을 정한 뒤 꼭대기에서 방향을 읽는다.",
  horseshoe:"왼쪽 아래부터 꼭대기의 ④ 조언을 거쳐 오른쪽 아래 ⑦ 전망까지 읽는다.",
  "magic-seven":"①②③은 시간의 흐름, ④⑤⑥은 조언과 주변 상황, 장애다. 마지막 ⑦을 두 삼각형의 가운데에 놓는다.",
  "relationship-pairs":"①은 현재 관계다. 왼쪽은 나, 오른쪽은 상대다. 위에서부터 겉모습, 속마음, 바라는 점을 한 쌍씩 비교한다.",
  week:"시작일을 정하고 왼쪽에서 오른쪽으로 하루 한 장씩 일곱 날을 읽는다.",
  "moon-phases":"맨 위 신월부터 시계 방향으로 한 주기의 변화를 살펴본다.",
  "nine-box":"가로로 과거, 현재, 미래를, 세로로 상황, 마음, 선택을 읽는다.",
  celtic:"① 현재 위에 ② 가로막는 점을 가로로 겹친다. ③~⑥은 십자 둘레에 놓고 오른쪽 ⑦~⑩은 아래부터 위로 읽는다.",
  tree:"먼저 가운데 ① 의도와 ⑩ 현실을 비교한다. 둘이 멀다면 ⑥의 기준과 ⑨의 습관을 살핀다. 예를 들어 공개를 미룬다면 ④에서 받을 수 있는 도움을, ⑤에서 작업을 마칠 기준을 찾아본다.",
  "relationship-cup":"양쪽의 성향과 생각, 행동을 비교하고 마지막에 관계의 향방을 읽는다.",
  "twelve-houses":"왼쪽 9시 방향에서 시작해 반시계 방향으로 놓는다. ④ 가정은 아래, ⑦ 동반자는 오른쪽, ⑩ 사회적 역할은 위에 놓인다.",
  "group-3-chemistry":"위쪽 ①~③에 각자의 입장을 놓는다. 아래쪽 왼쪽 ④, 오른쪽 ⑤, 가운데 ⑥에서 두 사람씩 비교하고 중앙 ⑦에서 전체 관계를 본다.",
  "group-4-team":"윗줄 네 장은 각자의 입장이다. 아랫줄 가운데 ⑤에서 전체 관계를 본 뒤 왼쪽 ⑥과 오른쪽 ⑦을 비교한다.",
  "four-seasons":"한 계절이 한 열이다. 봄부터 계절마다 시작, 성장, 마무리를 읽는다.",
  year:"맨 위의 1월부터 시계 방향으로 열두 달을 읽고 마지막 한 장을 중앙에 놓아 총운을 본다."
};

for(const [key,source] of Object.entries({
  "group-2-timeline":"timeline","group-2-mutual":"mutual","group-2-infinity":"infinity",
  "group-2-cup":"relationship-cup",trio:"group-3-chemistry"
}))notes[key]=notes[source];

// Keep numbered positions in the room's coordinate system. Shrink only the print,
// never move a slot to make its label fit.
export function geometry(spec) {
  const slots = [...spec.slots];
  if (spec.id==="marseille-cross") slots.push(["종합 카드",.5,.5]);
  const height = slots.every(([,x,y,turn])=>y===.5&&!turn)? 176 : 330;
  const points = slots.map(([label,x,y,turn=0],i)=>({label,n:i===spec.slots.length?"Σ":i+1,turn,x:54+492*x,y:48+(height-96)*y}));
  let width=height===176?67:spec.id==="two-cross"?110:52;
  for(const a of points) for(const b of points) if(a!==b) {
    if(a.x===b.x && a.y===b.y && a.turn!==b.turn) continue;
    const span = a.turn || b.turn ? 1.25 : 1;
    width=Math.min(width,Math.max(Math.abs(a.x-b.x)/span,Math.abs(a.y-b.y)/(2.5-span))*.87);
  }
  return {height,points,width};
}

function panel(spec){
  const {height,points,width:w}=geometry(spec);
  const {meaning,example,positions}=readings[spec.id];
  const crossed = points[1]?.turn === 90;
  const card = ({x,y,n,label,turn})=>{
    const a=turn?w*1.5:w, b=turn?w:w*1.5;
    const lower=crossed&&n===1;
    const badge=lower?`transform="translate(${-w*.51} ${-w*.75-4})"`:"";
    return `<g transform="translate(${x} ${y})" data-number="${n}"><title>${n} ${label} — ${positions[n==="Σ"?4:n-1]}</title>
      <rect x="${-a/2}" y="${-b/2}" width="${a}" height="${b}" rx="3"/>
      <rect x="${-a/2+3}" y="${-b/2+3}" width="${a-6}" height="${b-6}" rx="2"/>
      <g ${badge}>${lower?'<circle r="16" fill="#17293d" stroke="#c8ad77"/>':''}
      <text y="1" text-anchor="middle" dominant-baseline="middle" font-size="${lower?23:Math.min(29,w*.73)}">${n}</text></g></g>`;
  };
  return `<div class="hb-layout-heading"><h2>${spec.name}</h2><span>${spec.people ? spec.people+"인" : "개인"} ${spec.slots.length}장${spec.majorOnly?" (메이저 전용)":spec.straight?" (일자형)":""}</span></div>
    <p class="hb-meaning">${spec.majorOnly?"메이저 22장만 사용한다. 추가 카드와 보조 카드도 같은 덱에서 뽑는다. ":""}${meaning}</p>
    <p class="hb-question"><b>질문 예시</b><span>${example}</span></p>
    <div class="hb-drawing"><svg viewBox="0 0 600 ${height}" role="img" aria-label="${spec.name} 뽑는 순서">
    ${points.map(card).join("")}</svg></div>
    <button type="button" class="hb-enlarge" aria-pressed="false">배치도 확대</button>
    <p class="hb-caption">${notes[spec.id]||"A부터 알파벳 순으로 리더가 지정한 참여자를 가리킨다. 각자 자신의 카드를 보고 이야기한 뒤 관계를 함께 읽는다."}</p>
    <h3>자리별로 읽는 법</h3>
    <ol class="hb-positions">${points.map(({n,label},i)=>`<li data-number="${n}"><b>${n}</b><div><strong>${label}</strong><span>${positions[i]}</span></div></li>`).join("")}</ol>
    ${spec.id==="tree"?`<p class="hb-caption hb-source">자리별 질문은 람타로의 해석 예시입니다. <a href="https://www.sefaria.org/topics/sefira1?no_applink=1" target="_blank" rel="noopener">열 가지 상징의 이름</a> / <a href="https://tarot.zuujis.com/spreads/tree-of-life" target="_blank" rel="noopener">배열 참고 자료</a></p>`:""}`;
}

const sources={
  "major-bond":"https://astrologicalways.com/2022/07/29/3love-tarot-card-spreads/",
  "major-circle":"https://marykgreer.com/2009/08/14/circle-of-eight-spread-from-charles-san/",
  answer:"https://tarot.uplab.net/guide/?n=Anser&s=spreads",
  infinity:"https://tarot.feuerfunke.de/_html/tarot/legesysteme/ls_lemniskate.html",
  priestess:"https://tarot.feuerfunke.de/_html/tarot/legesysteme/ls_hohepriesterin.html",
  door:"https://tarot.feuerfunke.de/_html/tarot/legesysteme/ls_tuer.html"
};
const available=layouts.map(spec=>({...spec,count:spec.slots.length}));
export function findLayouts(scope,value,count) {
  if(scope==="reference")return references.filter(s=>(!count||s.count===Number(count)) && matchesName(s,value));
  return findFamilies(available,scope,value,count);
}
export function showLayouts(root,initialId,onSelect) {
  root.innerHTML=`<div class="hb-filter">${field("배열 검색","장수, 배열명, 자리명으로 검색")}
    <select aria-label="카드 장수"></select><span class="hb-count" role="status"></span></div>
    <div class="hb-switch" role="group" aria-label="스프레드 분류"><button data-type="all">전체</button><button data-type="basic">기본</button><button data-type="relationship">관계</button><button data-type="major">메이저 전용</button><button data-type="straight">일자형</button><button data-type="special">전문 배열</button><button data-type="examples">활용 예시</button><button data-type="group">다인 리딩</button><button data-type="reference">참고 배열</button></div>
    <div class="hb-results"></div>`;
  const search=root.querySelector("input"),count=root.querySelector("select"),results=root.querySelector(".hb-results");
  let scope="all", selected=familyOf(initialId)?initialId:"five-flow",items=[];
  function choose(row,id) {
    const spec=row.options.find(s=>s.id===id)||row.options[0];
    if(selected!==spec.id)onSelect?.(spec.id);
    selected=spec.id;
    for(const btn of results.querySelectorAll("[data-spec]")) btn.setAttribute("aria-pressed",btn.dataset.spec===row.root);
    results.querySelector(".hb-compact").value=row.root;
    const out=results.querySelector(".hb-example");
    const modes=row.options.length>1?
      `<div class="hb-modes" role="group" aria-label="읽는 방식">${row.options.map(s=>`<button type="button" data-mode="${s.id}" aria-pressed="${s.id===selected}">${modeOf(s.id)}</button>`).join("")}</div>`:"";
    const source=sources[row.root];
    out.innerHTML=modes+panel({...spec,name:row.name})+(source?`<p class="hb-caption hb-source"><a href="${source}" target="_blank" rel="noopener noreferrer">배열 참고 자료</a></p>`:"");
  }
  function draw() {
    items=findLayouts(scope,search.value,count.value);
    root.querySelector(".hb-count").textContent=(scope==="all"&&search.value.trim()?"전체 검색 결과 ":"")+items.length+"종";
    if(!items.length){results.innerHTML=empty;return;}
    if(scope==="reference"){
      results.innerHTML='<p class="hb-caption">자료별 자리 순서와 질문 예시다. 리딩에서 사용할 수 있는 배열은 기본 배열, 메이저 전용, 전문 배열과 활용 예시에서 확인한다.</p>'+
        items.map(s=>`<details><summary>${s.count}장 ${s.title}</summary>
          <p><b>${s.question}</b></p><p>${s.note}</p><p>${s.order}</p>
          <p><a href="${s.url}" target="_blank" rel="noopener noreferrer">배열 참고 자료</a></p></details>`).join("");
      return;
    }
    const sizes=s=>s.counts.length>2?s.counts[0]+"~"+s.counts.at(-1):s.counts.join(", ");
    results.innerHTML=`<div class="hb-finder"><div class="hb-layout-list">${items.map((s,i)=>
      (items[i-1]?.section!==s.section?`<div class="hb-section-name">${s.section}</div>`:"")+
      `<button type="button" data-spec="${s.root}"><span>${s.name}</span><span>${sizes(s)}장</span></button>`).join("")}</div>
      <select class="hb-compact" aria-label="배열 보기">${items.map(s=>`<option value="${s.root}">${s.name} (${sizes(s)}장)</option>`).join("")}</select>
      <article class="hb-example" aria-live="polite"></article></div>`;
    results.querySelector(".hb-compact").onchange=e=>choose(items.find(s=>s.root===e.target.value));
    choose(items.find(s=>s.options.some(o=>o.id===selected))||items[0],selected);
    const active=results.querySelector('.hb-layout-list [aria-pressed="true"]');
    active.parentElement.scrollTop=Math.max(0,active.offsetTop-100);
  }
  function switchTo(next){
    scope=next;
    const previous=count.value;
    const sizes=[...new Set(findLayouts(scope,"","").flatMap(s=>s.counts||[s.count]))].sort((a,b)=>a-b);
    count.innerHTML='<option value="">모든 장수</option>'+sizes.map(n=>`<option value="${n}">${n}장</option>`).join("");
    if(sizes.includes(+previous))count.value=previous;
    root.querySelectorAll("[data-type]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.type===scope));
    draw();
  }
  root.onclick=e=>{
    const button=e.target.closest("button");
    if (!button) return;
    if(button.classList.contains("hb-enlarge")){
      const drawing=results.querySelector(".hb-drawing");
      const large=drawing.classList.toggle("is-large");
      button.setAttribute("aria-pressed",String(large));
      button.textContent=large?"배치도 원래 크기":"배치도 확대";
      drawing.scrollLeft=(drawing.scrollWidth-drawing.clientWidth)/2;
    }
    else if (button.hasAttribute("data-reset")) {search.value="";count.value="";switchTo("all");search.focus();}
    else if (button.dataset.type) switchTo(button.dataset.type);
    else if (button.dataset.spec) choose(items.find(s=>s.root===button.dataset.spec));
    else if (button.dataset.mode) {
      choose(items.find(s=>s.root===familyOf(button.dataset.mode).id),button.dataset.mode);
      results.querySelector('[data-mode="'+selected+'"]')?.focus({preventScroll:true});
    }
  };
  results.onpointerover=e=>{
    const item=e.target.closest("[data-number]");
    for (const el of results.querySelectorAll("[data-number]"))
      el.classList.toggle("on",el.dataset.number===item?.dataset.number);
  };
  results.onpointerleave=()=>results.querySelectorAll(".on").forEach(el=>el.classList.remove("on"));
  search.oninput=draw; count.onchange=draw;
  const start=familyOf(selected)?.scope;
  switchTo(initialId&&start?start:"all");
}
