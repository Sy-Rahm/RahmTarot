// A spread's crossing slot and a manual turn both affect layout only.
// The tarot meaning stays on the separate reversed flag.
export function cardAngle(board, card) {
  const slotTurn = !card.parent && board.slots?.[card.slot]?.turn === 90 ? 90 : 0;
  return (slotTurn + (card.turn || 0)) % 360;
}
export function sideways(board, card) {
  return cardAngle(board,card) % 180 === 90;
}

export function crossedPair(board) {
  const [first,second]=board.slots || [];
  return second?.turn===90 && first?.x===second.x && first?.y===second.y;
}
export function paintOrder(board,cards) {
  if (!crossedPair(board)) return cards;
  const upper=cards.find(card=>!card.parent && card.slot===1);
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
      const gap=a.turn || b.turn ? 12 : slots.length>7 ? 6 : Math.min(18,Math.max(6,box.width*.015));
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
      table.cards.some(c=>!c.autoPlaced && (c.parent || !Number.isInteger(c.slot) || c.slot>=7)))return null;
  const from=table.slots[0].x;
  if(!(from>0&&from<.2) || Math.abs(table.slots[6].x-(1-from))>.001)return null;
  const to=.0001;
  const gap=Math.max(10,Math.min(30,box.width*.022));
  const width=Math.min(260,(box.width-8-6*gap-(box.width-8)*2*to)/7,(box.height-33)/1.72);
  return {from,to,width:Math.max(1,width)};
}

// Map the central row up only when it shares the field with clarifiers.
// Dragging, caption fitting and PNG output use the same reversible axes.
export function mainRow(table){
  const used=new Set(table.cards.map(c=>c.slot));
  const fixed=table.slots.filter((s,i)=>!s.extra || s.custom || s.note || used.has(i));
  return fixed.length && fixed.every(s=>s.y===.5) && table.cards.some(c=>c.parent) ? .14 : .5;
}
export function mapRow(y,from,to){
  if(from===to || y<0 || y>1)return y;
  return y<=from ? y*to/from : to+(y-from)*(1-to)/(1-from);
}

// A free drop made on a wide screen may need less width on a phone.
// Include the real card centres, not just the original slot positions.
export function placedWidth(table,box,xAt,row,wideEdges,caption){
  const cards=table.synthesis ? [...table.cards,table.synthesis] : table.cards;
  const points=cards.map(c=>({x:xAt(c.x),y:mapRow(c.y,.5,row),
    width:sideways(table,c)?1.72:1,height:sideways(table,c)?1:1.72}));
  let limit=Infinity;
  for(let i=0;i<points.length;i++)for(let j=0;j<i;j++){
    const a=points[i],b=points[j],dx=Math.abs(a.x-b.x),dy=Math.abs(a.y-b.y);
    if(!dx&&!dy)continue; // The two original crossing cards share a centre.
    const h=(dx*(box.width-8)-4)/((a.width+b.width)/2+dx*(wideEdges?1.72:1));
    const v=(dy*(box.height-8-caption)-4)/((a.height+b.height)/2+dy*1.72);
    limit=Math.min(limit,Math.max(h,v));
  }
  return limit;
}

// A free drop can miss a slot by a pixel while covering most of its card.
// Slide to the closest clear edge. Explicit slot swaps use their own path.
export function clearDrop(table,card,point,g){
  const size=c=>sideways(table,c)?[g.cardHeight,g.cardWidth]:[g.cardWidth,g.cardHeight];
  const [w,h]=size(card);
  const blockers=table.cards.filter(other=>other.number!==card.number && other.parent!==card.number);
  if(table.synthesis)blockers.push(table.synthesis);
  const bounds=blockers.map(other=>{
    const [ow,oh]=size(other);
    return {x:g.xAt(other.x),y:g.yAt(other.y),dx:(w+ow)/2+7,dy:(h+oh)/2+7};
  });
  const x=g.xAt(point.x),y=g.yAt(point.y);
  const clear=(a,b)=>bounds.every(r=>Math.abs(a-r.x)>=r.dx-.01||Math.abs(b-r.y)>=r.dy-.01);
  if(clear(x,y))return point;
  let best=Infinity,nearest=null;
  const xs=[x],ys=[y];
  for(const r of bounds){xs.push(r.x-r.dx,r.x+r.dx);ys.push(r.y-r.dy,r.y+r.dy)}
  for(const a of xs){
    if(a<g.padX || a>g.padX+g.w)continue;
    for(const b of ys){
      if(b<g.padY || b>g.padY+g.h)continue;
      const d=(a-x)**2+(b-y)**2;
      if(d>=best || !clear(a,b))continue;
      best=d;
      nearest={x:g.xFromLeft(a),y:g.yFromTop(b)};
    }
  }
  return nearest;
}
