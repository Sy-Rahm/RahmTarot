import { fieldBounds } from "./field-space.js";
// Only this browser's viewport moves. The live field retains its original coordinate system.
export function setupFieldZoom(field, currentTable, canNavigate, currentSelection = () => null) {
  const viewport = document.createElement("div");
  viewport.className = "field-viewport";
  const stage = document.createElement("div");
  stage.className = "field-stage";
  field.before(viewport);
  viewport.append(stage);
  stage.append(field);

  const minus = document.getElementById("zoom-out");
  const plus = document.getElementById("zoom-in");
  const percent = document.getElementById("zoom-reset");
  const fit = document.getElementById("zoom-fit");
  const all = document.getElementById("zoom-all");
  const maximum = 3;
  let minimum = .1;
  let overview = true, lastLayout = null;
  let scale = 1;
  let pan = null;
  let dragged = false;

  function sizeField() {
    if (!viewport.clientWidth || !viewport.clientHeight) return;
    const css = getComputedStyle(viewport);
    const min = key => parseFloat(css.getPropertyValue("--min-field-"+key)) || 0;
    let ratio = Math.max(1,min("width")/viewport.clientWidth,min("height")/viewport.clientHeight);
    const table=currentTable(), layout=table?.freeFrame || table;
    if (layout?.spread?.startsWith("custom-")) {
      // User layouts can be much denser than a preset. Enlarge the actual
      // field until adjacent slots have room for a card and its caption.
      const slots=layout.slots.filter(s=>!s.extra);
      for (let i=0;i<slots.length;i++) for (let j=0;j<i;j++) {
        const dx=Math.abs(slots[i].x-slots[j].x),dy=Math.abs(slots[i].y-slots[j].y);
        if (!dx && !dy) continue;
        const width=slots[i].turn || slots[j].turn ? 78 : 56;
        const across=(width/dx+72)/viewport.clientWidth;
        const down=(92/dy+100)/viewport.clientHeight;
        ratio=Math.max(ratio,Math.min(across,down));
      }
    }
    const margin = currentTable()?.fieldMargin || 0;
    for (const [name, value] of [["--field-margin",margin],["--frame-scale",ratio]]) {
      if (viewport.style.getPropertyValue(name)!==String(value)) viewport.style.setProperty(name,String(value));
    }
    minimum = margin ? Math.max(.01,Math.floor(100/(ratio*(1+2*margin)))/100) : .1;
  }
  function fitAll() {
    overview = true;
    const table = currentTable();
    if (!field.offsetWidth || !field.offsetHeight || !viewport.clientWidth || !viewport.clientHeight) return;
    const factor = 1 + 2*(table?.fieldMargin || 0);
    const bounds = fieldBounds(table,field.clientWidth/factor,field.clientHeight/factor);
    const ratio = Math.min(1,viewport.clientWidth/bounds.width,viewport.clientHeight/bounds.height);
    const target = Math.max(minimum, Math.floor((ratio+.001)*100)/100);
    if (Math.abs(target - scale) > .005) magnify(target);
    viewport.scrollTo((bounds.left+bounds.width/2)*scale-viewport.clientWidth/2,
      (bounds.top+bounds.height/2)*scale-viewport.clientHeight/2);
    updatePan();
  }
  function refresh() {
    const table = currentTable();
    const layout = table && [table.id,table.fieldId,table.spread].join("/");
    if (layout !== lastLayout) {
      if (!table?.freeFrame) overview = true;
      lastLayout = layout;
    }
    sizeField();
    if (overview && table) fitAll();
    else if (scale < minimum) magnify(minimum);
    const chosen = table?.cards.some(c => c.number === currentSelection());
    const label = chosen ? "선택 맞춤" : "카드 맞춤";
    if (fit.textContent !== label) fit.textContent = label;
    fit.title = chosen ? "선택한 카드와 자리 이름 확대" : "놓인 카드만 모아 보기";
    all.disabled = !table;
    fit.disabled = !table?.cards.length;
    updatePan();
  }
  function updatePan() {
    minus.disabled = scale <= minimum;
    viewport.classList.toggle("overview",overview);
    viewport.classList.toggle("can-pan", viewport.scrollWidth > viewport.clientWidth + 1 ||
      viewport.scrollHeight > viewport.clientHeight + 1);
  }
  function center() {
    const box = viewport.getBoundingClientRect();
    return {x:box.left + box.width / 2, y:box.top + box.height / 2};
  }
  function magnify(value, anchor = center(), destination = anchor) {
    const before = field.getBoundingClientRect();
    const x = (anchor.x - before.left) / scale, y = (anchor.y - before.top) / scale;
    scale = Math.min(maximum, Math.max(minimum, Math.round(value * 100) / 100));
    viewport.style.setProperty("--field-zoom", String(scale));
    const after = field.getBoundingClientRect();
    viewport.scrollLeft += after.left + x * scale - destination.x;
    viewport.scrollTop += after.top + y * scale - destination.y;
    percent.textContent = Math.round(scale * 100) + "%";
    percent.setAttribute("aria-label", "현재 필드 배율 " + percent.textContent + ", 100%로 복귀");
    plus.disabled = scale === maximum;
    updatePan();
  }
  function reset() {
    overview = false;
    magnify(1);
    viewport.scrollTo((viewport.scrollWidth-viewport.clientWidth)/2,
      (viewport.scrollHeight-viewport.clientHeight)/2);
  }
  function step(direction) {
    overview = false;
    const stops = scale * 4;
    magnify((direction > 0 ? Math.floor(stops + .001) + 1 : Math.ceil(stops - .001) - 1) / 4);
  }
  function fitCards() {
    const list = currentTable()?.cards;
    const selected = list?.find(c => c.number === currentSelection());
    const cards = selected ? [selected] : list;
    if (!cards?.length) return;
    overview = false;
    const bounds = [];
    const slots = document.getElementById("slot-marks").children;
    for (const card of cards) {
      const node = field.querySelector('.piece[data-number="' + card.number + '"]');
      if (!node) continue;
      const box = node.getBoundingClientRect();
      bounds.push(box);
      const label = slots[card.slot]?.firstElementChild?.getBoundingClientRect();
      if (label && label.left < box.right && label.right > box.left &&
          (node.classList.contains("crossing") || Math.abs(label.top - box.bottom) < 16 * scale)) bounds.push(label);
    }
    const summary = document.getElementById("synthesis-card");
    if (!selected && !summary.hidden && !summary.querySelector("img").hidden) {
      bounds.push(summary.getBoundingClientRect(), summary.lastElementChild.getBoundingClientRect());
    }
    if (!bounds.length) return;
    const left = Math.min(...bounds.map(b => b.left)), right = Math.max(...bounds.map(b => b.right));
    const top = Math.min(...bounds.map(b => b.top)), bottom = Math.max(...bounds.map(b => b.bottom));
    const factor = Math.min((viewport.clientWidth - 24) / (right - left), (viewport.clientHeight - 24) / (bottom - top));
    magnify(Math.floor(factor * scale * 100) / 100, {x:(left + right) / 2, y:(top + bottom) / 2}, center());
  }
  minus.onclick = () => step(-1);
  plus.onclick = () => step(1);
  percent.onclick = reset;
  fit.onclick = fitCards;
  all.onclick = fitAll;
  viewport.addEventListener("wheel", event => {
    if (!(event.ctrlKey || event.metaKey)) {
      if (viewport.classList.contains("can-pan") && canNavigate()) {
        overview = false;
        updatePan();
      }
      return;
    }
    event.preventDefault();
    if (!canNavigate()) return;
    overview = false;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
    magnify(scale * Math.exp(-event.deltaY * unit / 420), {x:event.clientX, y:event.clientY});
  }, {passive:false});

  viewport.addEventListener("pointerdown", event => {
    dragged = false;
    if (event.pointerType === "touch" || !event.isPrimary || !canNavigate() || !viewport.classList.contains("can-pan")) return;
    if (event.button !== 1 && (event.button !== 0 || event.target.closest("button, .slot-caption"))) return;
    if (event.button === 1) event.preventDefault();
    pan = {id:event.pointerId, x:event.clientX, y:event.clientY, left:viewport.scrollLeft, top:viewport.scrollTop};
  });
  window.addEventListener("pointermove", event => {
    if (!pan || pan.id !== event.pointerId) return;
    const dx = event.clientX - pan.x, dy = event.clientY - pan.y;
    if (!dragged) {
      if (Math.hypot(dx, dy) < 4) return;
      dragged = true;
      overview = false;
      updatePan();
      viewport.setPointerCapture(pan.id);
      viewport.classList.add("is-panning");
    }
    viewport.scrollTo(pan.left - dx, pan.top - dy);
    event.preventDefault();
  }, {passive:false});
  function endPan(event) {
    if (!pan || (event.pointerId != null && event.pointerId !== pan.id)) return;
    const id = pan.id;
    pan = null;
    if (viewport.hasPointerCapture(id)) viewport.releasePointerCapture(id);
    viewport.classList.remove("is-panning");
  }
  window.addEventListener("pointerup", endPan);
  window.addEventListener("pointercancel", endPan);
  window.addEventListener("blur", endPan);
  viewport.addEventListener("lostpointercapture", endPan);
  viewport.addEventListener("click", event => {
    if (dragged && event.detail) {
      dragged = false;
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
  viewport.addEventListener("keydown", event => {
    if (event.target !== field || event.ctrlKey || event.metaKey || event.altKey || !canNavigate()) return;
    const offsets = {ArrowLeft:[-64,0], ArrowRight:[64,0], ArrowUp:[0,-64], ArrowDown:[0,64]};
    const delta = offsets[event.key];
    if (!delta || !viewport.classList.contains("can-pan")) return;
    event.preventDefault();
    event.stopPropagation();
    overview=false;
    updatePan();
    viewport.scrollBy(...delta);
  }, true);
  function slideBy(x,y) {
    const left=viewport.scrollLeft,top=viewport.scrollTop;
    viewport.scrollBy(x,y);
    if (left===viewport.scrollLeft && top===viewport.scrollTop) return false;
    overview=false;
    updatePan();
    return true;
  }
  // Moving a card or picking one in the list must never scroll the page.
  function reveal(node) {
    if (!node) return;
    const v=viewport.getBoundingClientRect(), r=node.getBoundingClientRect();
    const delta=(start,end,low,high) => end-start>high-low ? (start+end-low-high)/2 :
      start<low ? start-low : end>high ? end-high : 0;
    const dx=delta(r.left,r.right,v.left+3,v.right-3),dy=delta(r.top,r.bottom,v.top+3,v.bottom-3);
    if (Math.abs(dx)>1 || Math.abs(dy)>1) slideBy(Math.round(dx), Math.round(dy));
  }
  const resize = new ResizeObserver(refresh);
  resize.observe(viewport);
  resize.observe(field);
  return {viewport, reset, refresh, sizeField, slideBy, reveal, get scale() { return scale; }};
}
