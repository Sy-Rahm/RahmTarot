import { downloadContent } from "./download-content.js";
import { previousText } from "./export-reading.js";

let history=null, warning=null;
const previousFile="메모 TXT (리더만 열람 가능)";
export function clearDownloadHistory(){history=null;warning=null;}
function scope(room){return room.id+"/"+room.active.roundId;}
export function markDownload(room,kind){
  const id=scope(room);
  if(history?.id!==id)history={id};
  if(kind==="png")history.png=downloadContent(room,"png");
  if(kind==="previous" && room.me.isReader)history.previous=previousText(room);
  if(kind==="txt"){
    history.txt=downloadContent(room,"txt");
    history.field=downloadContent(room,"field");
  }
}
export function previousMissing(room){
  const text=previousText(room);
  return !!text&&(history?.id!==scope(room)||history.previous!==text);
}
export function missingDownloads(room,reset=false){
  if(!room?.me.isReader || !room.active || !room.table)return [];
  const saved=history?.id===scope(room)?history:{};
  const table=room.table,missing=[];
  if(table.cards.length && !room.downloads?.png && downloadContent(room,"png")!==saved.png)missing.push("PNG");
  const notes=table.cards.some(c=>c.note)||table.slots.some(s=>s.note);
  const format=reset?"field":"txt";
  const text=downloadContent(room,format);
  const previous=reset?saved.field:saved.txt;
  const hasText=notes||(!reset&&(table.summary||room.active.question));
  if((hasText || (previous && table.cards.length)) && !room.downloads?.[format] && previous!==text)missing.push("TXT");
  // A shared download never marks the separate reader-only file as saved.
  if(previousMissing(room))missing.push(previousFile);
  return missing;
}
function warningText(missing){
  const shared=missing.filter(kind=>kind!==previousFile);
  const lines=[];
  if(shared.length)lines.push("최신 "+shared.join(" / ")+" 파일을 내려받은 리딩 참여자가 없어요.");
  if(missing.includes(previousFile))lines.push("이전 메모 TXT를 내려받은 기록이 없습니다.");
  return lines.join("\n");
}
export function addSaveWarning(room,reset,row,confirm){
  const missing=missingDownloads(room,reset);
  if(!missing.length)return;
  const message=document.createElement("p"),save=document.createElement("button");
  warning={id:scope(room),revision:room.table.revision,reset,row,confirm,save,message,label:confirm.textContent,style:confirm.className};
  message.className="save-warning";
  message.textContent=warningText(missing);
  save.type="button";save.className="primary";save.textContent="저장하러 가기";
  save.onclick=()=>document.getElementById("export-reading").click();
  confirm.className="outline";
  confirm.textContent="저장 없이 "+(reset?"초기화":confirm.textContent);
  row.classList.add("confirm-save");
  row.prepend(message);row.append(save);
}

// A participant may finish downloading while the reader's dialog is open.
export function refreshSaveWarning(room){
  if(!warning)return;
  const {id,revision,reset,row,confirm,save,message,label,style}=warning;
  if(!room?.active||scope(room)!==id||!row.isConnected||!row.contains(message)||room.table?.revision!==revision){
    warning=null;return;
  }
  const missing=missingDownloads(room,reset);
  if(missing.length){
    message.textContent=warningText(missing);
    return;
  }
  message.remove();save.remove();row.classList.remove("confirm-save");
  confirm.textContent=label;confirm.className=style;warning=null;
}
