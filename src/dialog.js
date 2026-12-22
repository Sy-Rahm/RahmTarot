// Only text nodes and form values, including errors and invitation data.
export function panel(title,back,cancel="닫기"){
  const box=document.getElementById("peer-dialog");
  if(!box.open)box.showModal();
  box.replaceChildren();
  function el(tag,content="",parent=box){
    const node=document.createElement(tag);if(content)node.textContent=content;
    parent.append(node);return node;
  }
  const header=el("div");header.className="peer-head";
  el("h2",title,header).id="peer-title";
  const exit=el("button",cancel,header);exit.type="button";exit.className="bare";exit.onclick=back;
  box.oncancel=e=>{e.preventDefault();back();};
  const body=el("div");body.className="peer-body";
  const status=el("p");status.className="peer-status";status.setAttribute("role","status");
  const actions=el("div");actions.className="peer-actions";
  function note(text,warn=false){const node=el("p",text,body);if(warn)node.className="peer-warn";return node;}
  function action(text,run,primary=false,parent=actions){
    const b=el("button",text,parent);b.type="button";b.className=primary?"primary":"outline";
    b.onclick=async()=>{b.disabled=true;status.textContent="";
      try{await run();}catch(e){status.textContent=e.message||"처리할 수 없어요.";}finally{b.disabled=false;}};
    return b;
  }
  function field(name,kind="text",max=48){
    const label=el("label",name,body),input=el(kind==="area"?"textarea":"input","",label);
    input.autocomplete="off";input.spellcheck=false;input.maxLength=max;
    input.setAttribute("autocapitalize","off");
    if(kind==="area")input.rows=2;else input.type=kind;
    return input;
  }
  function output(name,value,small=false){
    const f=field(name,small?"password":"area",32000);f.readOnly=true;f.value=value;
    f.onclick=()=>f.select();
    action(name+" 복사",async()=>{
      try{await navigator.clipboard.writeText(value);status.textContent=name+"를 복사했어요.";}
      catch{f.type==="password"&&(f.type="text");f.focus();f.select();status.textContent="선택된 내용을 복사하세요.";}
    },false,body);
  }
  return {body,status,action,field,output,note,exit};
}
export function dismiss(){
  const box=document.getElementById("peer-dialog");
  if(box?.open)box.close();if(box){box.oncancel=null;box.replaceChildren();}
}
