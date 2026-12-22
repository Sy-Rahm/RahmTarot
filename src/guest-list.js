// Keep the room's member order. The question queue is a separate list.
export function guestRows(room) {
  const reading=new Set();
  if(room.active && !room.privateReading) {
    if(room.active.memberId)reading.add(room.active.memberId);
    for(const guest of room.table?.participants || [])reading.add(guest.id);
  }
  const offline=new Set(room.offlineGuestIds);
  return room.members.filter(m=>!m.isReader).map(m=>({
    name:m.nickname,reading:reading.has(m.id),...(offline.has(m.id)?{offline:true}:{})
  }));
}

let last="";
export function renderGuestList(room) {
  const rows=guestRows(room),key=JSON.stringify([room.capacity,rows]);
  if(key===last)return;
  last=key;
  document.getElementById("guest-menu").hidden=false;
  const online=rows.filter(g=>!g.offline).length;
  const total=document.getElementById("guest-total");
  total.textContent="게스트 "+rows.length+"/"+(room.capacity??8);
  if(online<rows.length){
    const waiting=document.createElement("small");
    waiting.textContent="재접속 대기 "+(rows.length-online)+"명";
    total.append(document.createElement("br"),waiting);
  }
  document.getElementById("guest-toggle").title=online===rows.length?"게스트 목록":"접속 중 "+online+"명, 연결 끊김 "+(rows.length-online)+"명";
  const list=document.getElementById("guest-list");
  const entries=rows.map(({name,reading,offline})=>{
    const row=document.createElement("li");
    const label=document.createElement("bdi");
    label.textContent=name;
    row.append(label);
    if(offline){
      row.className="disconnected";
      const state=document.createElement("small");state.textContent="연결 끊김";row.append(state);
    }
    if(reading) {
      const badge=document.createElement("span");
      badge.textContent="리딩 중";
      row.append(badge);
    }
    return row;
  });
  if(!entries.length) {
    const empty=document.createElement("li");
    empty.textContent="아직 게스트가 없어요.";
    entries.push(empty);
  }
  list.replaceChildren(...entries);
}
