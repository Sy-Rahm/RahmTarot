import { validCoordinate } from "./field-space.js";
import { matchesName } from "./spread-search.js";

export const customKey="rahmtarot.custom-spreads.v1";
export const freeTerms="자유 배열 자유 스프레드 커스텀 사용자 지정 자유배치";
const validName=s=>typeof s==="string" && s.trim() && s.length<=48;

// Only layout data may cross the boundary between a reading and a saved template.
export function templateOf(value) {
  if (typeof value?.id!=="string" || !/^custom-[a-f0-9-]{36}$/.test(value.id) ||
      !validName(value.name) || !Array.isArray(value.slots) ||
      !value.slots.length || value.slots.length>78) return null;
  const slots=[];
  for (const p of value.slots) {
    if (!validName(p?.name) || !validCoordinate(p.x) || !validCoordinate(p.y) ||
        (p.turn!=null && p.turn!==0 && p.turn!==90)) return null;
    const {x,y}=p;
    // A preset may start with a crossed pair. Keep that deliberate overlap.
    const crossed=slots.length===1 && p.turn===90 && !slots[0].turn && slots[0].x===x && slots[0].y===y;
    if (!crossed && slots.some(s=>Math.abs(x-s.x)<.035 && Math.abs(y-s.y)<.05)) return null;
    slots.push({name:p.name.trim(),x,y,...(p.turn?{turn:90}:{})});
  }
  return {id:value.id,name:value.name.trim(),slots};
}

export function captureLayout(table) {
  const main=new Map(table.cards.filter(c=>!c.parent).map(c=>[c.slot,c]));
  const result=[];
  table.slots.forEach((s,i)=>{
    const c=main.get(i);
    if (!c && !s.custom && (!table.spread || s.extra)) return;
    // Participant labels are resolved to real names in a live group.
    const generic=(!s.custom && (table.participants?.length || !table.spread || s.extra));
    const name=generic ? (result.length+1)+"번 자리" : s.exportName || s.name;
    const {x,y}=c||s;
    const turn=s.turn;
    result.push({name,x,y,...(turn?{turn}:{})});
  });
  return result;
}

function load() {
  const items=JSON.parse(localStorage.getItem(customKey)||"[]");
  if (!Array.isArray(items)) throw Error();
  return items.map(templateOf).filter(Boolean);
}
export function savedSpreads() {
  try {return load()} catch {return []}
}
// Revising creates a fresh layout ID. In-progress fields and their slot notes
// keep their own snapshot until the reader explicitly applies a new layout.
export function changeSaved(previous,next) {
  let items;
  try {items=load()} catch {return "저장한 배열을 불러올 수 없습니다."}
  if (previous && !items.some(s=>s.id===previous.id)) return "다른 탭에서 변경한 배열입니다. 목록을 다시 열어 주세요.";
  if (previous) items=items.filter(s=>s.id!==previous.id);
  if (next) {
    const clean=templateOf(next);
    if (!clean) return "자리 이름과 위치를 확인해 주세요.";
    if (items.some(s=>s.name===clean.name)) return "이미 사용 중인 배열 이름입니다.";
    items.unshift(clean);
  }
  try {localStorage.setItem(customKey,JSON.stringify(items))}
  catch {return "배열을 저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요."}
  return "";
}

export function customSpec(template) {
  const {id,name,slots}=template;
  const straight=slots.length>1 && slots.every((p,i)=>p.y===slots[0].y && (!i || p.x>slots[i-1].x));
  return {id,name,template,count:slots.length,straight};
}
export function customRows(templates,scope,query,count,prefs) {
  if (!["all","mine","favorites","recent","personal","straight"].includes(scope)) return [];
  const rows=[];
  for (const t of templates) {
    const s=customSpec(t);
    if ((count && +count!==s.count) || (prefs[scope] && !prefs[scope].includes(s.id)) ||
        (scope==="straight" && !s.straight)) continue;
    const keywords=[freeTerms,"내 배열",...t.slots.map(p=>p.name)].join(" ");
    if (matchesName({...s,keywords},query))
      rows.push({...s,root:s.id,section:"내 배열",options:[s],counts:[s.count]});
  }
  return rows;
}
