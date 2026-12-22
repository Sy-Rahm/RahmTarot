import { individualSpreads } from './individual-spreads.js';

const slot = (name, x, y) => ({ name, x, y });
const points = rows => rows.map(row => slot(...row));
const arc = ["과거", "현재", "숨은 영향", "조언", "주변 환경", "장애물", "전망"];

// Stored boards without a layout revision still use their original centres.
const originalCatalog = {
  one: { name: "한 장 조언", slots: [slot("조언", .5, .5)] },
  timeline: { name: "과거 · 현재 · 미래", slots: points([["과거", .18, .5], ["현재", .5, .5], ["미래", .82, .5]]) },
  relation: { name: "세 장 관계", slots: points([["나", .18, .5], ["상대", .82, .5], ["두 사람의 관계", .5, .5]]) },
  cross: { name: "다섯 장 십자", slots: points([["현재", .5, .5], ["도움", .16, .5], ["걸림돌", .84, .5], ["조언", .5, .03], ["전망", .5, .97]]) },
  horseshoe: { name: "편자 (말발굽)", slots: arc.map((name,i) => slot(name, .05+.90*i/6, .13+.71*Math.sin(i*Math.PI/6))) },
  tree: { name: "생명의 나무", slots: points([["케테르",.5,.01],["호크마",.81,.14],["비나",.19,.14],["헤세드",.81,.43],["게부라",.19,.43],["티페레트",.5,.38],["네차흐",.81,.75],["호드",.19,.75],["예소드",.5,.70],["말쿠트",.5,.99]]) },
  year: { name: "연간 운세", slots: [...Array.from({length:12},(_,i)=>{ const a=i*Math.PI/6-Math.PI/2; return slot((i+1)+"월",.5+.475*Math.cos(a),.5+.475*Math.sin(a)); }),slot("올해의 총운",.5,.5)] },
  "two-cross": { name: "투 카드 크로스", slots: points([["현재 상황", .33, .38], ["가로막는 점", .67, .62]]) },
  elements: { name: "4원소", slots: points([["행동", .25, .15], ["감정", .75, .15], ["생각", .25, .85], ["현실 자원", .75, .85]]) },
  decision: { name: "양자택일", slots: points([["현재", .1, .5], ["A의 과정", .5, .15], ["A의 결과", .9, .15], ["B의 과정", .5, .85], ["B의 결과", .9, .85]]) },
  pyramid: { name: "피라미드", slots: points([["상황", .12, .95], ["장애", .5, .95], ["도움", .88, .95], ["취할 행동", .3, .5], ["내려놓을 것", .7, .5], ["예상 방향", .5, .05]]) },
  week: { name: "주간 7일", slots: Array.from({length:7}, (_, i) => slot((i+1)+"일차", i < 4 ? .08 + .28*i : .22 + .28*(i-4), i < 4 ? .18 : .82)) },
  celtic: { name: "켈틱 크로스", slots: points([["현재", .31, .45], ["가로막는 점", .46, .53], ["바탕", .38, .98], ["과거", .06, .49], ["주관적 관점", .38, .01], ["가까운 미래", .68, .5], ["객관적 관점", .94, .98], ["타인의 시선", .94, .66], ["두려움과 기대", .94, .34], ["문제의 향방", .94, .02]]) },
  ...individualSpreads
};

function arch(names) {
  return names.map((name,i) => {
    const t = i / (names.length - 1);
    return slot(name, .05 + .90*t, .86 - .72*Math.sin(t*Math.PI));
  });
}
function horizontal(id) {
  const {name,slots}=originalCatalog[id];
  return {name,slots:slots.map((s,i)=>slot(s.name,.045+.91*i/(slots.length-1),.5))};
}
function crossed(id,x) {
  const {name,slots}=originalCatalog[id];
  return {name,slots:[slot(slots[0].name,x,.5),{...slot(slots[1].name,x,.5),turn:90},...slots.slice(2)]};
}
const pairReading = originalCatalog["relationship-seven"].slots;
const houses = originalCatalog["twelve-houses"];
const revisions = {
  horseshoe: {name:"편자 (말발굽)",slots:arch(arc)},
  "two-cross":crossed("two-cross",.5),
  celtic:crossed("celtic",.38),
  "then-and-now":horizontal("then-and-now"),
  week:horizontal("week"),
  elements:{name:"4원소",slots:originalCatalog.elements.slots.map((s,i)=>({
    ...s,name:["불","물","공기","흙"][i]+" · "+s.name
  }))},
  "twelve-houses":{name:houses.name,slots:houses.slots.map(({name},i)=>{
    const {x,y}=houses.slots[(21-i)%12];
    return slot(name,x,y);
  })}
};
export const spreadCatalog = {
  ...originalCatalog, ...revisions,
  "horseshoe-five":{name:"다섯 장 편자",slots:arch(["현재","예상한 전개","뜻밖의 변수","가까운 미래","먼 미래"])},
  // A new key prevents older person-by-person notes from shifting to another person.
  "relationship-pairs":{name:"릴레이션십",slots:[0,1,4,2,5,3,6].map(i=>pairReading[i])}
};
export function presetForBoard(id, revision) {
  return !revision && Object.hasOwn(revisions,id) ? originalCatalog[id] : spreadCatalog[id];
}

function group(id, name, participantCount, rows) {
  spreadCatalog[id] = { name, participantCount, slots: points(rows) };
}
const pair = [["{0}의 입장", .18, .5], ["{1}의 입장", .82, .5], ["{0}와(과) {1}의 관계", .5, .5]];
group("group-2-basic", "기본 궁합", 2, pair);
group("group-2-detail", "상세 궁합", 2, [...pair, ["잘 맞는 점", .5, .03], ["부딪히는 점", .5, .97]]);
for (let count = 3; count <= 8; count++) {
  const people = Array.from({length:count}, (_, i) => {
    const angle = (i/count - .25) * Math.PI * 2;
    return ["{"+i+"}의 입장", .5 + .44*Math.cos(angle), .5 + .46*Math.sin(angle)];
  });
  const names = {3:"셋이 함께할 때", 4:"넷이 함께할 때"};
  group("group-"+count+"-basic", names[count] || "그룹 관계", count, [...people, ["전체 관계", .5, .5]]);
}
group("group-3-chemistry", "두 사람씩 보는 케미", 3, [
  ["{0}의 입장", .08, .12], ["{1}의 입장", .50, .12], ["{2}의 입장", .92, .12],
  ["{0}와(과) {1}", .18, .85], ["{1}와(과) {2}", .82, .85], ["{2}와(과) {0}", .5, .85], ["전체 관계", .5, .49]
]);
group("group-4-team", "그룹 호흡", 4, [
  ["{0}의 입장", .08, .12], ["{1}의 입장", .36, .12], ["{2}의 입장", .64, .12], ["{3}의 입장", .92, .12],
  ["전체 관계", .50, .83], ["넷이 잘 맞는 점", .16, .83], ["의견이 갈리는 지점", .84, .83]
]);

// Distinct keys keep previous rooms, slot notes and custom positions in their own layouts.
function preset(id,name,rows) { spreadCatalog[id]={name,slots:points(rows)}; }

// These three readings draw from the 22 trumps, including extra cards and clarifiers.
function majorPreset(id,name,rows) {
  preset(id,name,rows);
  spreadCatalog[id].majorOnly=true;
}
majorPreset("major-bond","인연의 흐름",[
  ["처음 끌린 이유",.15,.22],["지금의 관계",.5,.78],["함께 갈 방향",.85,.22]
]);
majorPreset("major-turn","전환점",[
  ["머무는 이유",.14,.13],["머물 때의 대가",.14,.87],["바꿀 계기",.50,.50],
  ["가져갈 것",.86,.13],["첫걸음",.86,.87]
]);
// Start near ten o'clock and read counterclockwise. Positions serve as a sequence.
majorPreset("major-circle","여덟 장의 원",[
  ["지금의 나",.50,.50],["첫 장면",.22,.105],["두 번째 장면",.045,.50],
  ["세 번째 장면",.22,.895],["네 번째 장면",.585,.99],["다섯 번째 장면",.92,.745],
  ["여섯 번째 장면",.92,.255],["마지막 장면",.585,.01]
]);
preset("two-side","두 장 나란히",[["현재 상황",.26,.5],["막히는 점",.74,.5]]);
preset("three-advice","상황 · 문제 · 조언",[["현재 상황",.18,.5],["막히는 점",.50,.5],["조언",.82,.5]]);
preset("cross-pair","두 사람의 십자",[["나",.18,.5],["상대",.82,.5],["두 사람의 관계",.5,.5],["잘 맞는 점",.5,.03],["부딪히는 점",.5,.97]]);
preset("decision-three","세 갈래 선택",[
  ["현재",.08,.5],["A의 과정",.51,.06],["B의 과정",.51,.5],["C의 과정",.51,.94],
  ["A의 결과",.90,.06],["B의 결과",.90,.5],["C의 결과",.90,.94]
]);
preset("answer","앤서",[
  ["원인",.14,.15],["해법",.50,.15],["숨은 문제",.86,.15],
  ["원인의 배경",.14,.85],["해법의 실천",.50,.85],["놓친 단서",.86,.85]
]);
preset("priestess","여사제의 비밀",[
  ["첫 번째 힘",.5,1/3],["교차하는 힘",.5,1/3],["보름달",.5,0],["차는 달",.69,0],["지는 달",.31,0],
  ["어두운 기둥",.17,.52],["밝은 기둥",.83,.52],["다음 전개",.5,1],["비밀",.5,2/3]
]);
spreadCatalog.priestess.slots[1].turn=90;
preset("door","문",[
  ["문의 이름",.50,0],["열쇠 구멍",.50,1/3],["자물쇠",.50,2/3],["손잡이",.69,2/3],["문까지의 길",.50,1],
  ["기대와 두려움",.10,0],["나의 태도",.10,.5],["장기 전개",.90,0],["문이 있는 곳",.10,1],["초기 전개",.90,.50],["열쇠",.90,1]
]);
// Names are substituted only after the reader chooses participants. A solo reading never invites a bystander.
function paired(id,name,rows) {
  group("group-2-"+id,name,2,rows);
  preset(id,name,rows.map(([label,x,y])=>[label.replaceAll("{0}의","내").replaceAll("{0}이(가)","내가").replaceAll("{1}이(가)","상대가").replaceAll("{1}","상대"),x,y]));
}
paired("mutual","상호 궁합",[
  ["{0}의 바람",.08,.245],["{1}의 바람",.92,.245],["{0}이(가) 주는 것",.08,.755],["{1}이(가) 주는 것",.92,.755],
  ["접점",.5,0],["차이",.5,.5],["조율점",.5,1]
]);
paired("infinity","무한대",[
  ["{0}의 거리감",0,.50],["{0}의 동기",.19,.03],["{0}의 접점",.37,.42],["{1}의 무의식",.81,.97],
  ["{1}의 거리감",1,.50],["{1}의 동기",.81,.03],["{1}의 접점",.63,.58],["{0}의 무의식",.19,.97]
]);
group("group-2-timeline","두 사람의 흐름",2,spreadCatalog.timeline.slots.map(s=>[s.name,s.x,s.y]));
group("group-2-cup","관계의 컵",2,spreadCatalog["relationship-cup"].slots.map(({name,x,y},i)=>[
  ({0:"{0}의 성향",1:"{1}의 성향",6:"{0}의 행동",7:"{1}의 행동",8:"{0}의 생각",9:"{1}의 생각"})[i]||name,x,y
]));
preset("trio","세 사람의 관계",spreadCatalog["group-3-chemistry"].slots.map(s=>[slotLabel(s.name),s.x,s.y]));

export function slotLabel(name, participants) {
  // Replace only the template's placeholders; a nickname is always literal text.
  return name.replace(/\{(\d)\}(와\(과\)|이\(가\))?/g, (_, index, particle) => {
    const nickname = participants?.[Number(index)]?.nickname || String.fromCharCode(65 + Number(index));
    if (!particle) return nickname;
    const offset = nickname.charCodeAt(nickname.length - 1) - 0xAC00;
    if (particle === "이(가)") return nickname + (offset >= 0 && offset <= 11171 && offset % 28 ? "이" : "가");
    if (offset < 0 || offset > 11171) return nickname + " ·";
    return nickname + (offset % 28 ? "과" : "와");
  });
}
