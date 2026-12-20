// A spread's crossing slot and a manual turn both affect layout only.
// The tarot meaning stays on the separate reversed flag.
export function cardAngle(board, card) {
  const slotTurn = !card.parent && board.slots?.[card.slot]?.turn === 90 ? 90 : 0;
  return (slotTurn + (card.turn || 0)) % 360;
}
export function sideways(board, card) {
  return cardAngle(board,card) % 180 === 90;
}

export function paintOrder(board,cards) {
  const upper=cards.find(card=>!card.parent && board.slots?.[card.slot]?.turn===90);
  if(!upper) return cards;
  const lower=cards.find(card=>!card.parent && card.slot===0);
  if(!lower || cards.indexOf(lower)<cards.indexOf(upper)) return cards;
  const result=[...cards];
  result.splice(result.indexOf(upper),1);
  result.splice(result.indexOf(lower)+1,0,upper);
  return result;
}

// Keep the union of the two crossing cards clear of neighbouring rows and columns.
export function fittingWidth(slots, xs, box, caption, wideEdges = false) {
  let limit = Infinity;
  for(let i=0;i<slots.length;i++){
    const a=slots[i];
    if(a.turn) {
      limit=Math.min(limit,(box.width-8)/1.72,(box.height-8-caption)/1.72);
    }
    for(let j=0;j<i;j++){
      const b=slots[j],dx=Math.abs(xs[i]-xs[j]),dy=Math.abs(a.y-b.y);
      if(a.turn && i===1 && j===0 && !dx && !dy) continue;
      const span=1+(a.turn ? .36 : 0)+(b.turn ? .36 : 0);
      // Reserve clearance for both the shared outline and a local selection.
      const gap=a.turn || b.turn ? 12 : 3;
      const h=(dx*(box.width-8)-gap)/(span+dx*(wideEdges?1.72:1));
      const v=(dy*(box.height-8-caption)-caption-3)/((1+dy)*1.72);
      limit=Math.min(limit,Math.max(h,v));
    }
  }
  return limit;
}

// A single row uses the available field, including its outer bands. Preserve a
// tiny invertible band so dragging back to the edge round-trips correctly.
export function weekFit(table,box){
  if(table?.spread!=="week" || table.slots.length<7 ||
      table.slots.some((s,i)=>s.custom || (i>=7 && s.note)) ||
      table.cards.some(c=>c.parent || !Number.isInteger(c.slot) || c.slot>=7))return null;
  const from=table.slots[0].x;
  if(!(from>0&&from<.2) || Math.abs(table.slots[6].x-(1-from))>.001)return null;
  const to=.0001;
  const gap=box.width>=1100?16:box.width>=810?12:10;
  const width=Math.min(260,(box.width-8-6*gap-(box.width-8)*2*to)/7,(box.height-33)/1.72);
  return {from,to,width:Math.max(1,width)};
}
