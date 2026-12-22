import { readingText } from "./export-reading.js";
import { cardAngle } from "./card-layout.js";

function imageLayout(table){
  return JSON.stringify([...table.cards, ...(table.synthesis?[table.synthesis]:[])].map(c=>
    [c.number,c.image,c.x,c.y,c.faceUp,c.reversed,c.parent,c.slot,cardAngle(table,c)]));
}
function fieldText(room){
  return readingText({...room,active:{...room.active,question:""}},{...room.table,summary:""});
}

export function downloadContent(room,format) {
  if(format==="png")return imageLayout(room.table);
  return format==="field" ? fieldText(room) : readingText(room,room.table);
}
