// One draft per physical card or spread position, shared across both memo views.
export function createNoteSync({current,write,notify=()=>{}}) {
  const drafts=new Map();
  // Private to the authoring tab and this reading. Never include these in writes or exports.
  const recovered=new Set();
  let reading=null;
  const lineup=table=>JSON.stringify([table.spread||null,...(table.participants||[]).map(m=>m.id)]);
  let refresh=()=>{};
  const scope=()=>{
    const room=current();
    return room?.me?.isReader && room.active && room.table
      ? JSON.stringify([room.id,room.me.id,room.active.roundId,room.table.id,room.table.fieldId]) : null;
  };
  function observe() {
    const active=scope();
    const room=current();
    const next=active && JSON.stringify([room.id,room.me.id,room.active.roundId,room.table.id]);
    const sameReading=next && reading===next;
    if(!sameReading)recovered.clear();
    reading=next;
    const before=recovered.size;
    for(const [key,d] of drafts){
      if(d.scope!==active){
        clearTimeout(d.timer);
        drafts.delete(key);
        if(sameReading && d.text.trim() && d.text.trim()!==d.base) {
          recovered.add({key:d.key,text:d.text,base:d.base,params:d.params,lineup:d.lineup,label:d.label});
        }
        continue;
      }
      const target=resolve(d);
      if(d.flight)continue;
      if(!target){
        clearTimeout(d.timer);
        d.detached=true;
      }else if((target.entry.note||"")===d.text.trim()){
        clearTimeout(d.timer);
        drafts.delete(key);
      }else if(d.detached){
        d.detached=false;
        d.timer=setTimeout(()=>flush(key),300);
      }
    }
    if(recovered.size>before)notify("저장 전 필드가 바뀌었어요. 메모에서 이전 초안을 확인해 주세요.");
  }
  function resolve(d){
    if(d.scope!==scope() || drafts.get(d.key)!==d)return null;
    const {table}=current();
    if(d.params.target==="summary")return {entry:{note:table.summary||""},params:d.params};
    if(d.params.target==="card"){
      const card=table.cards.find(c=>"card/"+c.image===d.key) ??
        table.returnedCards?.find(c=>"card/"+c.image===d.key);
      return card && {entry:card,params:{target:"card",number:card.number}};
    }
    const {slot,spread}=d.params;
    if(spread!==(table.spread||null) || !table.slots[slot])return null;
    return {entry:table.slots[slot],params:d.params};
  }
  function view(target){
    const d=drafts.get(target?.key);
    const saved=target?.entry.note||"";
    const conflict=!!d && !d.flight && d.base!==saved && d.text.trim()!==saved;
    return {text:d?.text??saved,conflict,failed:!!d?.failed&&!conflict,
      label:conflict?"변경 확인":d?.failed?"다시 시도":d?.flight?"저장 중…":d?"입력 중":saved?"저장됨":"자동 저장"};
  }
  function discard(key){
    const d=drafts.get(key);
    if(!d || d.flight)return;
    clearTimeout(d.timer);
    drafts.delete(key);
    refresh();
  }
  function input(target,text,composing=false){
    observe();
    const id=scope();
    if(!id || !target)return;
    const {key,params,entry}=target;
    let d=drafts.get(key);
    if(!d){
      if(text.trim()===(entry.note||""))return;
      const table=current().table;
      const label=params.target==="slot"?(params.slot+1)+"번 "+entry.name:
        params.target==="card"?entry.name+" 카드 메모":"종합 메모";
      d={scope:id,key,params,base:entry.note||"",since:Date.now(),lineup:lineup(table),label};
      drafts.set(key,d);
    }
    clearTimeout(d.timer);
    d.timer=null;
    d.text=text;
    d.failed=false;
    if(!d.flight && text.trim()===(entry.note||""))return discard(key);
    // Korean IMEs can leave the last syllable under composition until the next key.
    // Snapshot the visible string after a pause, without ending the browser's composition.
    if(composing || !d.flight){
      const delay=composing ? 600 : Math.min(300,Math.max(0,1200-(Date.now()-d.since)));
      d.timer=setTimeout(()=>flush(key),delay);
    }
    refresh();
  }
  async function flush(key){
    const d=drafts.get(key);
    if(!d)return true;
    clearTimeout(d.timer);
    d.timer=null;
    if(d.flight)return d.flight;
    const target=resolve(d);
    if(!target)return false;
    const saved=target.entry.note||"", text=d.text.trim();
    if(saved===text){discard(key);return true;}
    if(saved!==d.base){refresh();return false;}
    const {active,table}=current();
    const data={type:"note",...target.params,roundId:active.roundId,fieldId:table.fieldId,
      revision:table.revision,baseText:saved,text};
    d.failed=false;
    // A late response must never replace characters typed after this request began.
    d.flight=(async()=>{
      try { await write(data); }
      catch { /* A poll may have confirmed the write even when its response was lost. */ }
      d.flight=null;
      const latest=resolve(d);
      if(!latest){d.detached=true;return false;}
      const stored=latest.entry.note||"";
      if(stored===text || stored===d.text.trim()){
        d.base=stored;
        d.since=Date.now();
        if(stored===d.text.trim()){discard(key);return true;}
        // A more recent composition still has its own idle deadline.
        if(d.timer!==null){refresh();return false;}
        return flush(key);
      }
      d.failed=true;
      refresh();
      notify(stored===saved?"메모 저장에 실패했습니다. 작성한 내용은 현재 탭에 남아 있습니다.":"다른 창에서 수정한 메모를 확인해 주세요.");
      return false;
    })();
    refresh();
    return d.flight;
  }
  // Include pending deck notes in the flush before export or closing the room.
  const pending=()=>Array.from(drafts.values()).filter(d=>d.flight || resolve(d));
  async function flushAll(){
    observe();
    const results=await Promise.all(pending().map(d=>flush(d.key)));
    return results.every(Boolean) && pending().length===0;
  }
  function recoveryTarget(item) {
    const table=current()?.table;
    if(!scope() || !recovered.has(item) || lineup(table)!==item.lineup || drafts.has(item.key))return null;
    const {key,params}=item;
    const entry=params.target==="slot"?table.slots[params.slot]:params.target==="card"?
      table.cards.find(c=>"card/"+c.image===key):{note:table.summary||""};
    return entry && (entry.note||"")===item.base ? {key,params,entry} : null;
  }
  function recover(item) {
    observe();
    const target=recoveryTarget(item);
    if(!target)return false;
    recovered.delete(item);
    input(target,item.text);
    return true;
  }
  return {observe,view,input,flush,flushAll,discard,hasPending:()=>pending().length>0,
    recovered:()=>[...recovered],canRecover:item=>!!recoveryTarget(item),recover,
    dismiss:item=>{recovered.delete(item);refresh();},
    setRefresh:fn=>{refresh=fn;}};
}

// Both windows use the same IME, focus, retry and conflict handling.
export function bindNoteEditor(notes,{area,reload,retry,status,indicator}) {
  let target=null, composing=false;
  const apply=()=>target ? notes.flush(target.key) : Promise.resolve(true);
  const edit=event=>{
    if(target && !area.readOnly)notes.input(target,area.value,composing || event?.isComposing===true);
  };
  area.oncompositionstart=()=>{composing=true;};
  area.oncompositionend=()=>{composing=false;edit();};
  area.oninput=edit;
  area.onblur=()=>{
    if(composing){composing=false;edit();}
    return apply();
  };
  area.onkeydown=e=>{
    if(e.key==="Enter" && (e.ctrlKey||e.metaKey) && !composing && !e.isComposing){
      e.preventDefault();apply();
    }
  };
  reload.onclick=()=>{if(target)notes.discard(target.key);};
  retry.onclick=apply;
  return (next,editor,unavailable="")=>{
    const changed=target?.key!==next?.key;
    const previous=target;
    target=next;
    if(changed){
      composing=false;
      if(previous)void notes.flush(previous.key);
    }
    area.readOnly=!next || !editor;
    const {text,conflict,failed,label}=notes.view(next);
    // The server trims notes. Keep the trailing space/newline and cursor while editing.
    const keep=(!changed && !area.readOnly && (area.ownerDocument ?? document).activeElement===area &&
      (composing || area.value.trim()===text.trim()));
    if(!keep && !unavailable && area.value!==text)area.value=text;
    reload.hidden=!editor || !conflict;
    retry.hidden=!editor || !failed;
    indicator.hidden=!editor || !next || failed || conflict;
    if(indicator.textContent!==label)indicator.textContent=label;
    const warning=unavailable || (conflict?"다른 창에서 수정한 메모를 불러오면 작성 중인 내용이 사라집니다.":
      failed?"저장하지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.":"");
    status.hidden=!warning;
    if(status.textContent!==warning)status.textContent=warning;
  };
}
