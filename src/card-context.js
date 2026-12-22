// Anchor the two common actions to the selected card without covering the spread.
export function setupCardContext(field) {
  const bar = document.getElementById("card-context");
  const inspect = document.getElementById("context-inspect");
  const clarify = document.getElementById("context-clarifier");
  inspect.textContent = "크게 보기";
  inspect.onclick = () => document.getElementById("inspect").click();
  clarify.onclick = () => document.getElementById("add-clarifier").click();
  bar.addEventListener("click", event => event.stopPropagation());
  bar.addEventListener("keydown", event => {
    if (event.key.startsWith("Arrow")) event.stopPropagation();
  });

  return function showCardContext(node, card, canClarify, busy, scale) {
    if (!node || !card?.faceUp) {
      bar.hidden = true;
      return;
    }
    clarify.hidden = !canClarify;
    clarify.disabled = busy;
    bar.hidden = false;
    const origin = field.getBoundingClientRect(), anchor = node.getBoundingClientRect();
    const frame = field.closest(".field-viewport").getBoundingClientRect();
    const bounds = {left:Math.max(frame.left,origin.left),right:Math.min(frame.right,origin.right),
      top:Math.max(frame.top,origin.top),bottom:Math.min(frame.bottom,origin.bottom)};
    if (anchor.right<=bounds.left || anchor.left>=bounds.right ||
        anchor.bottom<=bounds.top || anchor.top>=bounds.bottom) {
      bar.hidden=true;
      return;
    }
    const width = bar.offsetWidth * scale, height = bar.offsetHeight * scale, gap = 10 * scale;
    const middleX = (anchor.left + anchor.right - width) / 2;
    const middleY = (anchor.top + anchor.bottom - height) / 2;
    const above = anchor.top - height - gap;
    const caption = document.getElementById("slot-marks").children[card.slot]?.firstElementChild;
    const label = caption?.getBoundingClientRect();
    const attachedLabel = label && Math.abs(anchor.bottom - label.top) < 16 * scale &&
      label.left < anchor.right && anchor.left < label.right;
    const below = (attachedLabel ? Math.max(anchor.bottom, label.bottom) : anchor.bottom) + gap;
    const candidates = [
      [middleX, above], [middleX, below],
      [anchor.right + gap, middleY], [anchor.left - width - gap, middleY],
      [anchor.right + gap, above], [anchor.left - width - gap, above],
      [anchor.right + gap, below], [anchor.left - width - gap, below],
    ];
    const obstacles = [...field.querySelectorAll(".piece, .slot-mark:not(.vacant-overflow), .slot-mark:not(.vacant-overflow) > span")]
      .map(el => el.getBoundingClientRect());
    for (const [x,y] of candidates) {
      const left = Math.max(bounds.left + 3, Math.min(x, bounds.right - width - 3));
      const top = Math.max(bounds.top + 3, Math.min(y, bounds.bottom - height - 3));
      if (left + width > bounds.right || top + height > bounds.bottom) continue;
      if (obstacles.some(r => left < r.right + 3 && left + width > r.left - 3 &&
                              top < r.bottom + 3 && top + height > r.top - 3)) continue;
      bar.style.left = Math.round((left - origin.left) / scale - field.clientLeft) + "px";
      bar.style.top = Math.round((top - origin.top) / scale - field.clientTop) + "px";
      return;
    }
    // In a tightly packed field the same actions remain in the field footer.
    bar.hidden = true;
  };
}
