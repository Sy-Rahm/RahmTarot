import { exportImage, exportNotes } from "./export-reading.js";
import { markDownload, previousMissing } from "./download-history.js";
import { roomApi, guestRequest, actionId } from "./profile.js";

const $=id=>document.getElementById(id);
function element(tag,text,style){
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  if(style)node.className=style;
  return node;
}

// Exclude chat and presence updates. A question edit need not change the board.
function version(room){
  if(!room?.active||!room.table)return null;
  const {active,table}=room;
  return JSON.stringify([room.id,active.roundId,table.fieldId,table.revision,
    active.questionRevision,active.question,active.nickname,active.readerOnly,
    active.memosPublic,active.privateField,active.pendingSave,room.readingChat?.id]);
}

export function setupReadingExport({current,modal,notify,geometry,notes,acceptRoom}){
  const dialog=$("dialog");
  let view=null;
  function connected(v){
    return view===v && dialog.open && v.root.isConnected;
  }
  function dispose(){
    if(!view)return;
    for(const url of view.urls)URL.revokeObjectURL(url);
    view=null;
  }
  dialog.addEventListener("close",()=>{if(!dialog.open)dispose();});

  function record(room,kind){
    markDownload(room,kind);
    // Private notes are never acknowledged on behalf of other participants.
    if(kind==="previous"||(!room.me.isReader&&!room.readingChat?.members.includes(room.me.id)))return;
    const payload={actionId:actionId(),type:"download",kind,roundId:room.active.roundId,
      fieldId:room.table.fieldId,revision:room.table.revision};
    if(kind==="txt")payload.question=room.active.question||"";
    guestRequest(roomApi(room.id)+"/download",payload).then(({room})=>acceptRoom(room)).catch(error=>{
      if(error.room)acceptRoom(error.room);
      if(current()?.active?.roundId!==payload.roundId)return;
      const message=error.status===409?error.message:"다운로드 기록을 공유하지 못했습니다. 기기의 다운로드 목록을 확인해 주세요.";
      if(view&&connected(view)){
        view.feedback.textContent=message;
        view.feedback.hidden=false;
      }else notify(message);
    });
  }
  function link(v,file,kind){
    const a=element("a",file.label,"outline");
    a.href=URL.createObjectURL(file.blob);
    v.urls.push(a.href);
    a.download=file.filename;
    a.dataset.format=kind;
    a.onclick=event=>{
      const room=current();
      // Check before the browser follows a stale blob URL, including a detached link.
      if(!connected(v)||version(room)!==v.key||notes.hasPending()){
        event.preventDefault();
        if(connected(v))open();
        return;
      }
      record(room,kind);
      if(kind==="previous")a.className="outline";
    };
    return a;
  }

  async function prepareImage(v,room,row,status){
    status.replaceChildren();
    status.hidden=false;
    status.textContent="저장할 파일을 준비하고 있어요.";
    try{
      const file=await exportImage(room,room.table,geometry);
      if(!connected(v)||v.key!==version(current()))return;
      status.hidden=true;
      row.prepend(link(v,file,"png"));
    }catch{
      if(!connected(v)||v.key!==version(current()))return;
      const retry=element("button","다시 시도","outline");
      retry.type="button";
      retry.onclick=()=>prepareImage(v,room,row,status);
      status.replaceChildren(element("span","카드 이미지를 저장할 수 없어요."),document.createTextNode(" "),retry);
    }
  }
  async function open(){
    const start=current();
    dispose();
    if(!start?.active||!start.table){dialog.close();return;}
    const root=element("div","","reading-export"),status=element("div","저장할 파일을 준비하고 있어요.");
    status.setAttribute("role","status");
    const feedback=element("div");
    feedback.hidden=true;
    feedback.setAttribute("role","alert");
    root.append(status,feedback);
    const v=view={root,feedback,urls:[],round:start.active.roundId,key:null};
    modal("리딩 저장",root);
    try{
      const saved=await notes.flushAll();
      if(!connected(v))return;
      const room=current();
      if(!room?.table||room.active?.roundId!==v.round){dialog.close();return;}
      if(!saved){
        status.textContent="저장하지 못한 메모가 있습니다. 저장창을 닫고 [메모]에서 확인해 주세요.";
        return;
      }
      v.key=version(room);
      const [notesFile,previous]=exportNotes(room,room.table);
      const row=element("div","","modal-actions");
      row.append(link(v,notesFile,"txt"));
      root.append(row);
      if(previous){
        const privateRow=element("div","","modal-actions");
        const count=room.table.previousNotes.length;
        const cards=room.table.previousNotes.filter(note=>note.kind==="card").length;
        const labels=[cards&&"카드 메모 "+cards+"개",count>cards&&"자리 메모 "+(count-cards)+"개"].filter(Boolean);
        const archive=link(v,previous,"previous");
        if(previousMissing(room))archive.className="primary";
        privateRow.append(element("small",labels.join(" / ")),archive);
        root.append(privateRow);
      }
      if(room.me.isReader&&room.active.pendingSave){
        const finish=element("button","이번 질문 마치기","primary");
        finish.type="button";
        finish.onclick=()=>$("finish-round").click();
        root.append(finish);
      }
      if(room.table.cards.length)void prepareImage(v,room,row,status);
      else status.hidden=true;
    }catch{
      if(connected(v))status.textContent="파일을 준비하지 못했습니다. 저장창을 닫고 다시 열어 주세요.";
    }
  }
  $("export-reading").onclick=open;
  return function refresh(room){
    if(!view)return;
    if(!connected(view)){dispose();return;}
    if(!room?.table||room.active?.roundId!==view.round){dispose();dialog.close();return;}
    if(view.key!==null&&version(room)!==view.key)void open();
  };
}
