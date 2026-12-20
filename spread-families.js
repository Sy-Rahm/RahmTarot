import {matchesName} from "./spread-search.js";

// One row per shape in both the live picker and handbook. The values remain
// concrete server IDs so existing notes, links and personal favourites resolve.
const rows=[];
function section(label,scope,entries) {
  for (const [name,...modes] of entries) {
    const choices=modes.map(mode=>typeof mode==="string"?[mode,""]:mode);
    rows.push({name,section:label,scope,id:choices[0][0],choices});
  }
}
section("기본과 흐름","basic",[
  ["한 장 조언","one"],
  ["두 장 나란히",["two-side","상황 · 문제"],["keep-release","남길 것 · 놓을 것"]],
  ["세 장 일렬",["timeline","과거 · 현재 · 미래"],["three-advice","상황 · 문제 · 조언"],["situation-action-result","상황 · 행동 · 결과"],
    ["relation","나 · 상대 · 관계"],["group-2-basic","2인 지정 · 궁합"],["group-2-timeline","2인 지정 · 시간 흐름"]],
  ["기본 흐름","five-flow"],
  ["다섯 장 십자",["cross","현재 중심"],["cross-pair","나와 상대"],["group-2-detail","2인 지정 · 상세 궁합"]]
]);
section("비교와 종합","basic",[
  ["선택지 비교",["decision","두 갈래 · 5장"],["decision-three","세 갈래 · 7장"]],
  ["앤서","answer"],["편자","horseshoe"],["나인 박스","nine-box"],["켈틱 크로스","celtic"]
]);
section("관계","basic",[
  ["상호 궁합",["mutual","나와 상대"],["group-2-mutual","2인 지정"]],
  ["무한대",["infinity","나와 상대"],["group-2-infinity","2인 지정"]],
  ["관계의 컵",["relationship-cup","나와 상대"],["group-2-cup","2인 지정"]],
  ["세 사람의 관계",["trio","A · B · C"],["group-3-chemistry","3인 지정"]]
]);
section("상징과 주기","basic",[
  ["4원소","elements"],["여사제의 비밀","priestess"],["생명의 나무","tree"],
  ["문","door"],["12하우스","twelve-houses"],["연간 운세","year"]
]);
section("전문 배열","special",[
  ["투 카드 크로스","two-cross"],["마르세유식 십자","marseille-cross"],["다섯 장 편자","horseshoe-five"],
  ["펜타그램","pentagram"],["피라미드","pyramid"],["매직 세븐","magic-seven"],
  ["릴레이션십","relationship-pairs"],["달의 여덟 위상","moon-phases"],["사계절 리딩","four-seasons"],
  ["그룹 호흡","group-4-team"],
  ["단체 관계",...Array.from({length:6},(_,i)=>["group-"+(i+3)+"-basic",(i+3)+"인 지정 · "+(i+4)+"장"])]
]);
section("활용 예시","examples",[["앞으로 4주","four-weeks"],["그때와 지금","then-and-now"],["주간 7일","week"]]);
export const families=rows;
const lookup=new Map(rows.flatMap(row=>row.choices.map(([id,mode])=>[id,{row,mode}])));
export const familyOf=id=>lookup.get(id)?.row;
export const modeOf=id=>lookup.get(id)?.mode||"";
export function optionsFor(items,id) {
  const byId=new Map(items.map(s=>[s.id,s]));
  return (familyOf(id)?.choices||[]).map(([key])=>byId.get(key)).filter(s=>s && !s.archived);
}
export function familyName(s) { return familyOf(s.id)?.name || s.name; }
// Resolve only among the modes that survived the user's search/count filter.
export function preferredMode(row,table) {
  const active=row.options.find(s=>s.id===table.spread);
  if (active) return active;
  const size=table.participants?.length;
  if (size) return row.options.find(s=>s.participantCount===size) ?? row.options[0];
  if (table.spread==="two-side") return row.options.find(s=>s.id==="three-advice") ?? row.options[0];
  return row.options[0];
}

export function participantDefaults(previous,guests,count) {
  const present=new Set(guests.map(g=>g.id));
  return Array.from({length:count},(_,i)=>{
    if (!previous.length && guests.length===count) return guests[i].id;
    return present.has(previous[i]?.id) ? previous[i].id : "";
  });
}
export function findFamilies(items,scope="all",query="",count="",prefs={}) {
  const list=[],byId=new Map(items.filter(s=>!s.archived).map(s=>[s.id,s]));
  const pinned=prefs[scope];
  const sections=["basic","special","examples"];
  for(const row of rows) {
    if(sections.includes(scope) && row.scope!==scope)continue;
    if(scope==="all" && !query.trim() && row.scope!=="basic")continue;
    const matches=[];
    for(const [key,mode] of row.choices){
      const s=byId.get(key);
      if(!s || count && s.count!==Number(count) || pinned && !pinned.includes(key)) continue;
      const people=s.participantCount??s.people;
      if(scope==="group" && !people || scope==="personal" && people) continue;
      const title=[row.name,mode,s.name].join(" ");
      if(matchesName({...s,name:title},query))matches.push(s);
    }
    if(!matches.length)continue;
    if(pinned)matches.sort((a,b)=>pinned.indexOf(a.id)-pinned.indexOf(b.id));
    const spec=matches[0];
    list.push({...spec,name:row.name,section:row.section,root:row.id,options:matches,
      counts:[...new Set(matches.map(s=>s.count))]});
  }
  if(pinned)list.sort((a,b)=>pinned.indexOf(a.id)-pinned.indexOf(b.id));
  return list;
}
