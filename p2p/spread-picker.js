import { findFamilies, modeOf, preferredMode } from "./spread-families.js";
import { preferences, toggleFavorite } from "./spread-preferences.js";
const byId = id => document.getElementById(id);

function disabledReason(spec, guests) {
  if (guests < spec.participantCount) return "게스트 " + spec.participantCount + "명 필요";
  return "";
}

function listChoices(target, specs, room, busy, pick, prefs, star) {
  const guests = room.members.filter(m => !m.isReader).length;
  const frag = document.createDocumentFragment();
  let section;
  for (const spec of specs) {
    if (target.id!=="count-options" && spec.section!==section) {
      section=spec.section;
      const heading=document.createElement("h3");
      heading.className="spread-section";heading.textContent=section;frag.append(heading);
    }
    const targetMode=preferredMode(spec,room.table);
    const current=targetMode.id===room.table.spread;
    const reason = current ? "" : disabledReason(targetMode, guests);
    const row = document.createElement("button");
    row.type = "button";
    row.className = "spread-result";
    row.dataset.spread = spec.id;
    row.disabled = busy || Boolean(reason);
    const name = document.createElement("strong");
    name.textContent = spec.name;
    const meta = document.createElement("small");
    const labels = [(spec.counts.length>2?spec.counts[0]+"~"+spec.counts.at(-1):spec.counts.join("·")) + "장"];
    if (targetMode.participantCount) labels.push(targetMode.participantCount+"인");
    if (targetMode.straight) labels.push("일자형");
    if (current) labels.push("현재 배열");
    else if(targetMode.id==="three-advice" && spec.options.length>1) labels.push("상황 · 문제 · 조언");
    if (spec.options.length===1 && modeOf(spec.id) && !spec.participantCount && !modeOf(spec.id).includes("장"))labels.push(modeOf(spec.id));
    if (reason) labels.push(reason);
    meta.textContent = labels.join(" · ");
    row.append(name, meta);
    row.onclick = () => pick(targetMode,true);
    const wrap = document.createElement("div"), toggle = document.createElement("button");
    wrap.className = "spread-option";
    const favorite = prefs.favorites.includes(spec.id);
    toggle.type = "button";
    toggle.className = "spread-star";
    toggle.dataset.star=spec.id;
    toggle.setAttribute("aria-pressed", String(favorite));
    toggle.setAttribute("aria-label",spec.name+" 즐겨찾기");
    toggle.title = favorite ? "즐겨찾기 해제" : "즐겨찾기 추가";
    toggle.textContent = favorite ? "★" : "☆";
    toggle.onclick = () => star(spec.id,target);
    wrap.append(row,toggle);
    if(spec.options.length>1){
      const variant=document.createElement("select");
      variant.setAttribute("aria-label",spec.name+" 읽는 방식");
      variant.className="spread-variants";
      variant.disabled=busy;
      variant.append(new Option("방식 선택 · "+spec.options.length+"가지",""));
      for(const s of spec.options){
        const reason=disabledReason(s,guests);
        const item=new Option(modeOf(s.id)+(reason?" ("+reason+")":""),s.id);
        item.disabled=!!reason;variant.append(item);
      }
      variant.onchange=()=>{const choice=spec.options.find(s=>s.id===variant.value);if(choice)pick(choice);};
      wrap.append(variant);
    }
    frag.append(wrap);
  }
  target.replaceChildren(frag);
}

function chooseWithEnter(event, results) {
  if (event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  const enabled = results.querySelectorAll(".spread-result:enabled");
  if (enabled.length === 1) enabled[0].click();
  else enabled[0]?.focus();
}

export function setupSpreadPicker({current, modal, onChoose, onFavorite}) {
  const count = byId("spread-count"), panel = byId("count-matches");
  const countList = panel.querySelector(".spread-results"), countStatus = panel.querySelector(".spread-status");
  countList.id="count-options";
  const dialog = byId("dialog");
  let catalog = null, fieldId = null, stamp = "", busy = false;

  function pick(spec,fromRow=false) {
    const room = current();
    if (busy || !room?.me.isReader || !room.table || room.table.locked || room.table.fieldId !== fieldId) return;
    const live = room.table.spreads.find(s => s.id === spec.id && !s.archived);
    if (!live || (live.id!==room.table.spread && disabledReason(live, room.members.filter(m => !m.isReader).length))) return;
    if (catalog) {
      catalog = null;
      dialog.close();
    }
    count.value = "";
    panel.hidden = true;
    stamp = "";
    onChoose(live,fromRow);
  }

  function star(id,target) {
    const stored=toggleFavorite(id);
    onFavorite?.(stored);
    refresh(current());
    const control=[...target.querySelectorAll(".spread-star")].find(n=>n.dataset.star===id);
    (control || target.querySelector(".spread-star") || catalog?.search || count).focus({preventScroll:true});
  }
  function refresh(room, working = busy) {
    busy = working;
    const nextId = room?.me.isReader && !room.table?.locked ? room.table?.fieldId ?? null : null;
    if (fieldId !== nextId) {
      if (catalog && dialog.open && catalog.list.isConnected) dialog.close();
      catalog = null;
      fieldId = nextId;
      count.value = "";
      countList.replaceChildren();
      panel.hidden = true;
      stamp = "";
    }
    if (!nextId) return;
    if (catalog && (!dialog.open || !catalog.list.isConnected)) catalog = null;
    const query = count.value.trim().normalize("NFKC");
    panel.hidden = !query;
    if (!query && countList.childElementCount) countList.replaceChildren();
    if (!query && !catalog) { stamp = ""; return; }
    const prefs=preferences();
    const key = JSON.stringify([prefs, fieldId, query, catalog?.search.value, catalog?.type.value,
      room.members.length, room.table.spread, busy]);
    if (key === stamp) return;
    stamp = key;
    const presets = room.table.spreads.filter(s=>!s.archived);
    if (query) {
      const max = Math.max(...presets.map(s => s.count));
      const valid = /^\d+$/.test(query) && Number(query) >= 1 && Number(query) <= max;
      const matches = valid ? findFamilies(presets,"basic","",query) : [];
      countStatus.textContent = !valid ? "1~" + max + " 사이의 정수를 입력해 주세요." :
        matches.length ? Number(query) + "장 스프레드 " + matches.length + "종" : Number(query) + "장 스프레드가 없습니다.";
      listChoices(countList, matches, room, busy, pick, prefs, star);
    }
    if (catalog) {
      const {search, type, list, status} = catalog;
      const found = findFamilies(presets,type.value,search.value,"",prefs);
      status.textContent = found.length ? (type.value==="all" && search.value.trim()?"전체 검색":"스프레드")+" "+found.length+"종" : "검색 결과가 없습니다.";
      listChoices(list, found, room, busy, pick, prefs, star);
    }
  }

  count.oninput = () => refresh(current());
  count.onkeydown = event => {
    if (event.key === "Escape" && count.value) { event.preventDefault();count.value = ""; refresh(current()); }
    else if (!panel.hidden) chooseWithEnter(event, countList);
  };
  byId("find-spread").onclick = () => {
    const room = current();
    if (!room?.me.isReader || !room.table || room.table.locked) return;
    const filters = document.createElement("div"), search = document.createElement("input");
    const type = document.createElement("select"), status = document.createElement("p"), list = document.createElement("div");
    filters.className = "spread-filters";
    list.className = "spread-results";
    status.className = "spread-status";
    status.setAttribute("role", "status");
    search.type = "search";
    search.placeholder = "전체 검색 · 이름, 자리, 인원, 장수";
    search.setAttribute("aria-label", search.placeholder);
    type.setAttribute("aria-label", "리딩 유형");
    type.append(new Option("기본 배열", "all"), new Option("전문 배열", "special"), new Option("활용 예시", "examples"), new Option("즐겨찾기", "favorites"), new Option("최근 사용", "recent"), new Option("개인 리딩", "personal"), new Option("다인 리딩", "group"));
    filters.append(search, type);
    modal("전체 스프레드", filters, status, list);
    catalog = {search, type, status, list};
    stamp = "";
    search.oninput = type.onchange = () => refresh(current());
    search.onkeydown = event => chooseWithEnter(event, list);
    refresh(current());
    search.focus();
  };
  return refresh;
}
