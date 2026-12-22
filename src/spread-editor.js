import {captureLayout, changeSaved, templateOf} from "./custom-spreads.js";
import {replacePreference} from "./spread-preferences.js";

export function spreadEditor({table,previous,blank,modal,back,canSave,onFavorite}) {
  const captured=captureLayout(table);
  let slots=blank ? [] : structuredClone(previous?.slots || captured), index=0;
  const outside=s=>s.x<0 || s.x>1 || s.y<0 || s.y>1;
  let full=slots.some(outside);
  const node=document.createElement("div");
  node.className="sp-picker sp-editor";
  node.innerHTML=
    '<div class="se-head"><label>배열 이름<input class="se-name" maxlength="48" autocomplete="off" placeholder="배열 이름"></label>'+
    '<button class="se-source">현재 배치</button><button class="se-new">새로 만들기</button></div>'+
    '<div class="se-body"><div class="se-hint"><span>빈 곳을 눌러 자리를 추가하고 끌어서 옮깁니다.</span><button class="se-full"></button></div>'+
    '<div class="se-plane"><div class="se-grid"></div></div>'+
    '<div class="se-tools"><select class="se-index" aria-label="자리 선택"></select>'+
    '<input class="se-label" maxlength="48" aria-label="자리 이름" placeholder="자리 이름" autocomplete="off">'+
    '<button class="se-add">자리 추가</button><button class="se-prev">앞으로</button><button class="se-next">뒤로</button>'+
    '<button class="se-turn">90° 회전</button><button class="se-remove">자리 삭제</button></div>'+
    '<div class="se-message" role="status"></div></div>'+
    '<div class="sp-foot"><span class="se-storage">이 브라우저에만 저장됩니다.</span><button class="se-cancel">취소</button>'+
    '<button class="sp-apply se-save">저장</button></div>';
  const get=cls=>node.querySelector(".se-"+cls);
  const name=get("name"),grid=get("grid"),select=get("index"),label=get("label"),message=get("message");
  name.value=previous?.name || "";
  get("source").disabled=!captured.length;
  const slotName=i=>slots[i].name.trim() || (i+1)+"번 자리";
  function position(b,s){
    b.style.left=(full?25+50*s.x:100*s.x)+"%";
    b.style.top=(full?25+50*s.y:100*s.y)+"%";
    b.classList.toggle("se-across",!!s.turn);
  }
  function selectSlot(i) {
    index=Math.max(0,Math.min(i,slots.length-1));
    const slot=slots[index];
    select.value=String(index);
    label.value=slot?.name||"";
    label.placeholder=slot?(index+1)+"번 자리":"자리 이름";
    for (const el of [label,select,get("turn"),get("remove")]) el.disabled=!slot;
    get("prev").disabled=!index;
    get("next").disabled=index>=slots.length-1;
    get("add").disabled=slots.length>=78;
    get("save").disabled=!slot;
    Array.from(grid.children).forEach((b,j)=>b.setAttribute("aria-pressed",String(j===index)));
    message.textContent="";
  }
  function redraw() {
    grid.replaceChildren();select.replaceChildren();
    grid.classList.toggle("se-wide",full);
    get("full").textContent=full?"기본 범위":"전체 필드";
    slots.forEach((s,i)=>{
      select.add(new Option((i+1)+"번",String(i)));
      const b=document.createElement("button");
      b.type="button";b.className="se-slot";b.textContent=i+1;
      b.title=slotName(i);
      b.setAttribute("aria-label",(i+1)+"번 "+slotName(i));
      position(b,s);grid.append(b);
      b.onfocus=()=>selectSlot(i);
      b.onclick=()=>selectSlot(i);
      b.onpointerdown=e=>{
        if (e.button!==0 || !e.isPrimary) return;
        selectSlot(i);
        const start={x:s.x,y:s.y}, rect=grid.getBoundingClientRect();
        b.setPointerCapture(e.pointerId);
        b.onpointermove=m=>{
          if (!b.hasPointerCapture(m.pointerId))return;
          move(start.x+(m.clientX-e.clientX)/rect.width*(full?2:1),
            start.y+(m.clientY-e.clientY)/rect.height*(full?2:1),i);
        };
        b.onlostpointercapture=()=>{b.onpointermove=null};
      };
      b.onkeydown=e=>{
        const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
        if (!d) return;
        e.preventDefault();e.stopPropagation();
        const step=e.shiftKey ? .05 : .01;
        move(s.x+d[0]*step,s.y+d[1]*step,i);
      };
    });
    if (!slots.length)select.add(new Option("0장","0"));
    selectSlot(index);
  }
  function clamp(n) {
    const m=full ? .5 : 0;
    return Math.min(1+m,Math.max(-m,Math.round(n*1000)/1000));
  }
  function move(x,y,i){
    const s=slots[i];
    s.x=clamp(x);s.y=clamp(y);
    position(grid.children[i],s);
    message.textContent="";
  }
  function add(x,y) {
    if (slots.length>=78) {message.textContent="78장까지 추가할 수 있습니다.";return}
    slots.push({name:"",x:clamp(x),y:clamp(y)});
    index=slots.length-1;redraw();
    grid.children[index].focus({preventScroll:true});
  }
  grid.onclick=e=>{
    if (e.target!==grid) return;
    const rect=grid.getBoundingClientRect();
    const axis=v=>full?2*v-.5:v;
    add(axis((e.clientX-rect.left)/rect.width),axis((e.clientY-rect.top)/rect.height));
  };
  get("add").onclick=()=>{
    const space=p=>Math.min(...slots.map(s=>Math.hypot(s.x-p.x,(s.y-p.y)*.6)));
    const grid=Array.from({length:91},(_,i)=>({x:(i%13+.5)/13,y:(Math.floor(i/13)+.5)/7}));
    const best=slots.length?grid.reduce((a,b)=>space(a)>=space(b)?a:b):{x:.5,y:.5};
    add(best.x,best.y);
  };
  select.onchange=()=>selectSlot(+select.value);
  label.oninput=()=>{
    slots[index].name=label.value;
    const b=grid.children[index];b.title=slotName(index);
    b.setAttribute("aria-label",(index+1)+"번 "+b.title);
    message.textContent="";
  };
  function swap(d) {
    const next=index+d;
    [slots[index],slots[next]]=[slots[next],slots[index]];
    index=next;redraw();
  }
  get("prev").onclick=()=>swap(-1);
  get("next").onclick=()=>swap(1);
  get("turn").onclick=()=>{
    const s=slots[index];s.turn=s.turn?0:90;
    position(grid.children[index],s);
  };
  get("remove").onclick=()=>{slots.splice(index,1);redraw()};
  get("full").onclick=()=>{
    if (full && slots.some(outside)) {message.textContent="기본 범위 밖에 자리가 있습니다.";return}
    full=!full;redraw();
  };
  get("source").onclick=()=>{slots=structuredClone(captured);full=slots.some(outside);index=0;redraw()};
  get("new").onclick=()=>{slots=[];index=0;full=false;redraw()};
  get("cancel").onclick=()=>back(previous?.id);
  get("save").onclick=()=>{
    if (!canSave()) {message.textContent="필드를 확인하고 다시 저장해 주세요.";return}
    if (!name.value.trim()) {message.textContent="배열 이름을 입력해 주세요.";name.focus();return}
    const next=templateOf({id:"custom-"+crypto.randomUUID(),name:name.value,
      slots:slots.map((s,i)=>({...s,name:slotName(i)}))});
    if (!next) {message.textContent="겹친 자리를 옮겨 주세요.";return}
    if (previous && previous.name===next.name && JSON.stringify(previous.slots)===JSON.stringify(next.slots)){
      back(previous.id);return;
    }
    const error=changeSaved(previous,next);
    if (error) {message.textContent=error;return}
    if (previous) onFavorite?.(replacePreference(previous.id,next.id));
    back(next.id);
  };
  redraw();
  modal(previous?"배열 수정":blank?"새 배열":"배열 저장",node);
  if (!matchMedia("(max-width: 775px)").matches) name.focus();
  return node;
}
