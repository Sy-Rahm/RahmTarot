// Read the live field so a card's note follows it and a slot's note stays put.
export function setupFieldMemos({field, current, edit, blocked}) {
  const pop = document.getElementById("field-memo-pop");
  const tools = document.getElementById("field-memo-tools");
  const preview = document.getElementById("field-memo-preview");
  const cardButton = document.getElementById("write-card-note");
  const slotButton = document.getElementById("write-slot-note");
  const dialog = document.getElementById("dialog");
  const title = preview.querySelector("strong");
  const keywords = preview.querySelector(".memo-keywords");
  const cardText = preview.querySelector('[data-note="card"]');
  const slotText = preview.querySelector('[data-note="slot"]');
  const cardSelector = ".piece[data-number], .laid-chip[data-number]";
  const anchorSelector = cardSelector + ", .slot-caption[data-slot]";
  let owner = null;
  let closeTimer;

  function hide() {
    clearTimeout(closeTimer);
    owner?.removeAttribute("aria-describedby");
    owner = null;
    pop.hidden = true;
  }
  function leave() {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(hide, 180);
  }
  function write(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }
  function render() {
    const room = current(), table = room?.table;
    if (!owner?.isConnected || !table || dialog.open || blocked()) { hide(); return; }
    const isCaption = owner.matches(".slot-caption");
    const index = isCaption ? Number(owner.dataset.slot) : null;
    const card = isCaption ? table.cards.find(c => c.slot === index && c.parent == null) :
      table.cards.find(c => c.number === Number(owner.dataset.number));
    const slotIndex = isCaption ? index : card?.slot;
    const slot = Number.isInteger(slotIndex) ? table.slots[slotIndex] : null;
    if ((!card && !slot) || (isCaption && owner.parentNode.classList.contains("vacant-overflow"))) { hide(); return; }

    const reader = room.me.isReader;
    if (!reader && !card?.faceUp && !slot?.note && !card?.note) {
      // A reader can add the first note while the guest is still hovering this slot.
      owner.removeAttribute("aria-describedby");
      pop.hidden = true;
      return;
    }
    tools.hidden = !reader;
    preview.hidden = reader && !card?.note && !slot?.note;
    if (reader) {
      cardButton.hidden = !card;
      cardButton.dataset.target = card ? "card-" + card.number : "";
      slotButton.hidden = !slot;
      slotButton.dataset.target = slot ? "slot-" + slotIndex : "";
    }
    if (!preview.hidden) {
      const cardName = card && (card.faceUp ? card.name : "뒷면 카드");
      write(title, [slot?.name, card?.parent != null ? "보조 카드" : "", cardName].filter(Boolean).join(" / "));
      write(keywords, card?.faceUp ? card.keywords || "" : "");
      keywords.hidden = !keywords.textContent;
      write(cardText, card?.note || "");
      write(slotText, slot?.note || "");
      cardText.parentElement.hidden = !cardText.textContent;
      slotText.parentElement.hidden = !slotText.textContent;
      owner.setAttribute("aria-describedby", preview.id);
    }
    pop.hidden = false;
    position();
  }
  function position() {
    if (pop.hidden || !owner) return;
    const rect = owner.getBoundingClientRect();
    const frame = owner.closest(".field-viewport")?.getBoundingClientRect();
    const leftEdge = Math.max(0, frame?.left ?? 0), rightEdge = Math.min(innerWidth, frame?.right ?? innerWidth);
    const topEdge = Math.max(0, frame?.top ?? 0), bottomEdge = Math.min(innerHeight, frame?.bottom ?? innerHeight);
    const anchor = {left:Math.max(rect.left, leftEdge), right:Math.min(rect.right, rightEdge),
      top:Math.max(rect.top, topEdge), bottom:Math.min(rect.bottom, bottomEdge)};
    if (anchor.left >= anchor.right || anchor.top >= anchor.bottom) { hide(); return; }
    const width = pop.offsetWidth, height = pop.offsetHeight, margin = 6;
    // Keep the controls next to the hovered card, never on its drag handle.
    // Prefer the side with the least overlap with nearby cards and captions.
    const midX=(anchor.left+anchor.right-width)/2;
    const midY=(anchor.top+anchor.bottom-height)/2;
    const obstacles=[...field.querySelectorAll(".piece,.slot-caption,#card-context:not([hidden])")]
      .filter(node=>node!==owner).map(node=>node.getBoundingClientRect());
    let best=Infinity;
    for(const [x,y] of [[anchor.right,midY],[anchor.left-width,midY],
        [midX,anchor.bottom],[midX,anchor.top-height]]){
      const left=Math.max(leftEdge+margin,Math.min(x,rightEdge-width-margin));
      const top=Math.max(topEdge+margin,Math.min(y,bottomEdge-height-margin));
      const area=r=>Math.max(0,Math.min(left+width,r.right)-Math.max(left,r.left))*
        Math.max(0,Math.min(top+height,r.bottom)-Math.max(top,r.top));
      const cost=area(anchor)*100+obstacles.reduce((n,r)=>n+area(r),0);
      if(cost>=best)continue;
      best=cost;
      pop.style.left=Math.round(left)+"px";
      pop.style.top=Math.round(top)+"px";
      if(!cost)break;
    }
  }
  function targetOf(node) {
    if (!(node instanceof Element)) return null;
    const anchor = node.closest(anchorSelector);
    return anchor && (field.contains(anchor) || anchor.closest("#laid-list")) ? anchor : null;
  }
  function enter(event) {
    if (pop.contains(event.target)) { clearTimeout(closeTimer); return; }
    const anchor = targetOf(event.target);
    if (!anchor || dialog.open || blocked()) return;
    if (anchor !== owner) hide();
    clearTimeout(closeTimer);
    owner = anchor;
    render();
  }
  function exit(event) {
    if (!owner || (!owner.contains(event.target) && !pop.contains(event.target))) return;
    const next = event.relatedTarget;
    if (next instanceof Node && (owner.contains(next) || pop.contains(next))) return;
    leave();
  }
  document.addEventListener("pointerover", enter);
  document.addEventListener("pointerout", exit);
  document.addEventListener("focusin", enter);
  document.addEventListener("focusout", exit);
  document.addEventListener("pointerdown", event => {
    if (!pop.contains(event.target) && !targetOf(event.target)) hide();
  });
  document.addEventListener("keydown", event => {
    if (!owner || pop.hidden || dialog.open) return;
    if (event.key === "Escape") {
      if (pop.contains(document.activeElement)) owner.focus({preventScroll:true});
      hide();
      event.preventDefault();event.stopImmediatePropagation();
      return;
    }
    if (event.key !== "Tab" || tools.hidden) return;
    const first = cardButton.hidden ? slotButton : cardButton;
    const last = slotButton.hidden ? cardButton : slotButton;
    if (event.target === owner && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      first.focus({preventScroll:true});
    } else if (event.target === first && event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      owner.focus({preventScroll:true});
    } else if (event.target === last && !event.shiftKey) {
      // Continue from the card's normal position in the document tab order.
      owner.focus({preventScroll:true});
      hide();
    }
  }, true);
  for (const button of [cardButton, slotButton]) {
    button.addEventListener("click", () => {
      if (!owner || !current()?.me.isReader || !button.dataset.target) return;
      const target = button.dataset.target;
      hide();
      edit(target);
    });
  }
  window.addEventListener("resize", position);
  window.addEventListener("scroll", position, true);
  window.addEventListener("blur", hide);
  return {update:render, hide};
}
