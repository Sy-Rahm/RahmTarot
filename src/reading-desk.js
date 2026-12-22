const $ = id => document.getElementById(id);

export function deskWidths(width){
  const min=Math.min(268,Math.max(220,Math.floor(width*.22)));
  const max=Math.max(min,Math.min(560,Math.floor(width*.42),width-576));
  return {min,max,normal:Math.min(max,Math.max(min,Math.min(340,Math.round(width*.21))))};
}

export function setupReadingDesk() {
  const desk = document.querySelector(".desk"), grip = $("desk-divider");
  const layout = desk.closest("main");
  const extras = document.createElement("div");
  extras.id = "desk-extras";
  extras.hidden = true;
  const side = desk.querySelector(".deck-side");
  const list=side.querySelector(".laid-section");
  const close=document.createElement("button");
  close.type="button";close.className="extras-close";close.textContent="×";close.setAttribute("aria-label","닫기");
  extras.append(close,list);
  $("desk-menu").after(extras);
  const board=$("board"),header=board.querySelector(".board-head"),footer=board.querySelector(".board-foot");
  const fitList=new ResizeObserver(()=>{
    const available=Math.max(105,board.clientHeight-header.offsetHeight-footer.offsetHeight-4);
    if(extras.style.getPropertyValue("--list-height")!==available+"px")
      extras.style.setProperty("--list-height",available+"px");
  });
  fitList.observe(board);
  fitList.observe(header);
  fitList.observe(footer);
  const queue=$("queue-toggle"),cards=$("desk-menu"),guests=$("guest-toggle");
  const buttons=[queue,cards,guests], guestList=$("guest-list");
  let opened=null;
  function panels(open) {
    opened=open;
    for(const button of buttons)button.setAttribute("aria-expanded",String(open === button));
    extras.hidden=open!==cards;
    guestList.hidden=open!==guests;
    if(open===guests)guestList.scrollTop=0;
    document.body.classList.toggle("queue-open",open===queue);
    if(open===cards){
      const current=list.querySelector('[aria-pressed=true]');
      if(current)current.scrollIntoView({block:"nearest"});
    }
  }
  function dismiss(){const trigger=opened;panels(null);trigger?.focus({preventScroll:true})}
  close.onclick=dismiss;
  for (const button of buttons)button.addEventListener("click",()=>panels(opened===button?null:button));
  document.addEventListener("click", e => {
    if(!opened)return;
    if (!e.target.closest("#queue-toggle,#queue-area,#desk-menu,#desk-extras,#guest-menu") ||
      e.target.closest("#desk-extras button,#queue-area button")) panels(null);
  });
  document.addEventListener("keydown", e => {
    if (e.key!=="Escape"||e.isComposing||e.defaultPrevented||$("dialog").open||!opened)return;
    e.preventDefault();e.stopImmediatePropagation();dismiss();
  });
  const watcher=new MutationObserver(()=>{
    if(opened&&(opened.hidden||(opened!==guests&&document.body.matches(".waiting-room"))||
      (opened!==cards&&document.body.matches(".field-open"))))panels(null);
  });
  watcher.observe(document.body,{attributes:true,attributeFilter:["class"]});
  watcher.observe(queue,{attributes:true,attributeFilter:["hidden"]});
  watcher.observe(cards,{attributes:true,attributeFilter:["hidden"]});

  const widthsKey="rahmtarot.desk-widths";
  let preferred=0;
  try {
    const saved=JSON.parse(localStorage.getItem(widthsKey));
    if(Number.isFinite(saved?.chat))preferred=saved.chat;
  } catch {}
  function saveWidths(){
    try {localStorage.setItem(widthsKey,JSON.stringify({chat:preferred}));} catch {}
  }
  function size(value) {
    if (!layout.clientWidth || window.matchMedia("(max-width:700px)").matches) return;
    const {min,max,normal}=deskWidths(layout.clientWidth);
    const px=Math.round(Math.max(min,Math.min(max,value || normal)));
    document.body.style.setProperty("--desk-chat",px+"px");
    for (const [key,v] of Object.entries({min,max,now:px})) grip.setAttribute("aria-value"+key,String(Math.round(v)));
    grip.setAttribute("aria-valuetext","채팅창 "+px+"픽셀");
  }
  function bindDivider(handle){
    function resize(value){
      const bound=key=>Number(handle.getAttribute("aria-value"+key));
      const px=value===null?0:Math.round(Math.max(bound("min"),Math.min(bound("max"),value)));
      preferred=px;
      size(preferred);
    }
    handle.addEventListener("pointerdown",e=>{
      if(e.button!==0)return;
      e.preventDefault();handle.setPointerCapture(e.pointerId);handle.classList.add("resizing");
    });
    handle.addEventListener("pointermove",e=>{
      if(!handle.hasPointerCapture(e.pointerId))return;
      const box=layout.getBoundingClientRect();
      resize((e.clientX-box.left)-handle.offsetWidth/2);
    });
    handle.addEventListener("lostpointercapture",()=>{handle.classList.remove("resizing");saveWidths();});
    handle.addEventListener("dblclick",()=>{resize(null);saveWidths();});
    handle.addEventListener("keydown",e=>{
      const width=Number(handle.getAttribute("aria-valuenow")),step=16;
      const keys={ArrowLeft:width-step,ArrowRight:width+step,Enter:null,Home:1,End:9999};
      if(!Object.hasOwn(keys,e.key))return;
      e.preventDefault();resize(keys[e.key]);saveWidths();
    });
  }
  bindDivider(grip);
  const watchWidth=new ResizeObserver(()=>size(preferred));
  watchWidth.observe(layout);
  watchWidth.observe(grip);
}

export function memoTarget(table, card, kind) {
  if (!table) return null;
  if (kind === "summary") return {entry:{note:table.summary||""},key:"summary",params:{target:kind}};
  if (!card) return null;
  if (kind === "card") return {entry:card,key:"card/"+card.image,params:{target:kind,number:card.number}};
  const main=card.parent ? table.cards.find(c=>c.number===card.parent) : card;
  const slot=main?.slot;
  if (!Number.isInteger(slot) || !table.slots[slot]) return null;
  return {entry:table.slots[slot],key:"slot/"+(table.spread||"order")+"/"+slot,params:{target:kind,slot,spread:table.spread||null}};
}
