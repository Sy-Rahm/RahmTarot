import { cardArt } from "./paths.js";
import { paintOrder, cardAngle } from "./card-layout.js";

function makeImage(src){
  return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=reject;image.src=src;});
}
export function readingText(room,board) {
  const title=room.active.readerOnly ? "리더 사전 배치" : room.active.question || "질문 비공개";
  const lines=[title,"","[리더] "+room.reader.nickname];
  if (room.active.nickname) lines.push("[질문 등록] "+room.active.nickname);
  if (board.participants?.length) lines.push("[참여 게스트] "+board.participants.map(person=>person.nickname).join(", "));
  lines.push("[스프레드] "+(board.spreads.find(s=>s.id===board.spread)?.name || "자유 배열"),"");
  if (board.synthesis?.name) lines.push('[종합] '+board.synthesis.name+' ('+board.synthesis.formula+')', '');
  const ordered=[...board.cards].sort((a,b)=>String(a.displayNumber??a.number).localeCompare(String(b.displayNumber??b.number),"en",{numeric:true}));
  const paragraphs = (note, indent) => note.split(/\r\n?|\n/).forEach(s => lines.push(indent + s));
  lines.push("[카드 메모]", "");
  function line(card,prefix=""){
    const place=Number.isInteger(card.slot)?board.slots[card.slot]:null;
    const indent = prefix ? "    " : "  ";
    lines.push(prefix+"#"+(card.displayNumber??card.number)+" "+(place?"["+place.name+"] ":"")+(card.faceUp?card.name+" ("+(card.reversed?"역방향":"정방향")+")":"뒷면 카드"));
    if(card.turn) lines.push(indent+"[배치 회전] 시계 방향 "+card.turn+"°");
    if (board.participants?.length && card.drawnBy) lines.push(indent+"[뽑은 사람] "+card.drawnBy.nickname);
    if(card.note) paragraphs(card.note, indent);
  }
  const numbers = new Set(ordered.map(c => c.number));
  for(const card of ordered.filter(c=>!numbers.has(c.parent))){
    line(card);
    for(const extra of ordered.filter(c=>c.parent===card.number)) line(extra,"  보조 ");
    lines.push("");
  }
  if (!ordered.length) lines.push("펼친 카드가 없습니다.", "");
  lines.push("", "[자리 메모]", "");
  board.slots.forEach((slot, index) => {
    if (!slot.note) return;
    const card = ordered.find(c => c.slot === index && !c.parent);
    const label=(index+1)+"번 자리";
    lines.push(label+(slot.name===label?"":" "+slot.name)+(card ? " (#"+(card.displayNumber??card.number)+")" : ""));
    paragraphs(slot.note, "  ");
    lines.push("");
  });
  if (!board.slots.some(slot => slot.note)) lines.push("저장된 자리 메모가 없습니다.");
  if(board.summary){
    lines.push("", "[종합 메모]", "");
    paragraphs(board.summary,"  ");
  }
  return lines.join("\r\n");
}
export async function exportReading(room,board,geometry) {
  const text=readingText(room,board);
  const stem="타로-"+room.active.roundId.slice(0,8)+"-"+board.revision;
  const notes={label:room.active.question?"질문과 메모 TXT":"메모 TXT",filename:stem+".txt",blob:new Blob(["\uFEFF"+text],{type:"text/plain;charset=utf-8"})};
  if(!board.cards.length)return [notes];
  const g=geometry(), scale=2, width=Math.round(g.box.width*scale), height=Math.round(g.box.height*scale);
  if(!width||!height)throw new Error("필드를 연 뒤 저장해 주세요.");
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="#ffffff";
  ctx.fillRect(0,0,width,height);
  ctx.scale(scale,scale);
  const cardW=g.cardWidth,cardH=g.cardHeight;
  const cards = paintOrder(board,board.synthesis?.image ? [...board.cards, {...board.synthesis, faceUp:true}] : board.cards);
  const images=await Promise.all(cards.map(c=>makeImage(c.faceUp?cardArt(c.image):"/RahmTarot/art/card-back.webp")));
  cards.forEach((c,i)=>{
    ctx.save();ctx.translate(g.xAt(c.x),g.padY+c.y*g.h);
    const angle=cardAngle(board,c);
    if(angle)ctx.rotate(angle*Math.PI/180);
    if(c.faceUp && c.reversed)ctx.rotate(Math.PI);
    ctx.drawImage(images[i],-cardW/2,-cardH/2,cardW,cardH);ctx.restore();
  });
  const png=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
  if(!png)throw new Error("카드 이미지를 저장할 수 없어요.");
  return [{label:"카드 배치 PNG",filename:stem+".png",blob:png},notes];
}
