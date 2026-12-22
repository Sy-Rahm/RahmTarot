// Spreads keep their original [0,1] coordinates. Each side has another half
// field for free placement, independent of a participant's zoom or screen.
export const fieldMargin = .5;
export function validCoordinate(n) {
  return Number.isFinite(n) && n >= -fieldMargin && n <= 1 + fieldMargin;
}

export function fieldAxis(length, margin, before, after, project, invert) {
  const edge = length * margin;
  const span = Math.max(1, length - before - after);
  const start = edge + before, end = start + span;
  return {
    at: value => value < 0 ? start + value * length
      : value > 1 ? end + (value - 1) * length : start + project(value) * span,
    from: pixel => pixel < start ? Math.max(-margin, (pixel - start) / length)
      : pixel > end ? Math.min(1 + margin, 1 + (pixel - end) / length)
      : invert((pixel - start) / span)
  };
}

// Keep the usual frame for unmodified spreads. Only include used outer space
// in overview and image exports, including any empty user-defined slots.
export function fieldBounds(table, width, height) {
  let left = 0, top = 0, right = 1, bottom = 1;
  const margin = table?.fieldMargin || 0;
  if (margin) {
    for (const point of [...table.cards, ...table.slots.filter(s => s.custom || !s.extra),...(table.freeFrame?.slots.filter(s=>s.custom || !s.extra) || [])]) {
      left = Math.min(left, point.x);
      top = Math.min(top, point.y);
      right = Math.max(right, point.x);
      bottom = Math.max(bottom, point.y);
    }
  }
  return {left:(margin + left)*width, top:(margin + top)*height,
    width:(right-left)*width, height:(bottom-top)*height};
}
