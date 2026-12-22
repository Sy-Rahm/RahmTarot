// Compare only the projection already authorized for this guest. One instance per
// ordered transport. Absence means delete; never carry a removed field forward.
export function encodeUpdates(){
 let last;
 return (message,chatDelta=false)=>{
  const next=message?.state?.room;
  if(!next||typeof next!=='object')return message;
  if(next.me?.isReader)throw Error('role');
  const copy=JSON.parse(JSON.stringify(next)),previous=last;last=copy;
  if(!previous||previous.id!==copy.id||previous.me?.id!==copy.me?.id||previous.revision>=copy.revision)return message;
  const set=Object.entries(copy).filter(([k,x])=>JSON.stringify(x)!==JSON.stringify(previous[k]));
  const removed=Object.keys(previous).filter(k=>!Object.hasOwn(copy,k));
  const diff={base:previous.revision,set,removed};
  // Reuse only an identical suffix from this same recipient's last authorized
  // page. No sequence numbers are assumed consecutive across private rows.
  const slot=chatDelta?set.findIndex(([key])=>key==="messages"):-1;
  if(slot>=0 && previous.messages?.length && copy.messages?.length){
   const skip=previous.messages.findIndex(m=>m.seq===copy.messages[0].seq);
   const keep=previous.messages.length-skip;
   if(skip>=0 && keep<=copy.messages.length &&
      JSON.stringify(previous.messages.slice(skip))===JSON.stringify(copy.messages.slice(0,keep))){
    diff.rows={skip,add:copy.messages.slice(keep)};
    set.splice(slot,1);
   }
  }
  if(JSON.stringify(diff).length>=JSON.stringify(copy).length)return message;
  const {room,...state}=message.state;
  return {...message,state:{...state,diff}};
 };
}
export function decodeUpdates(){
 let last;
 return message=>{
  const state=message?.state;
  if(!state)return message;
  if(state.diff){
   const {base,set,removed}=state.diff;
   if(!last||last.revision!==base||state.room||!Array.isArray(set)||!Array.isArray(removed))throw Error('snapshot');
   const keys=new Map(Object.entries(last));
   for(const key of removed)keys.delete(key);
   for(const [k,v] of set){
    if(typeof k!=='string'||['__proto__','prototype','constructor'].includes(k))throw Error('property');
    keys.set(k,v);
   }
   if(state.diff.rows){
    const {skip,add}=state.diff.rows;
    if(!Array.isArray(last.messages)||!Number.isSafeInteger(skip)||skip<0||
       skip>=last.messages.length||!Array.isArray(add)||keys.get("messages")!==last.messages)throw Error("chat");
    keys.set("messages",last.messages.slice(skip).concat(add));
   }
   const next=Object.fromEntries(keys);
   if(next.id!==last.id||next.me?.id!==last.me?.id||next.me?.isReader||!Number.isSafeInteger(next.revision)||next.revision<=base)throw Error('session');
   state.room=next;delete state.diff;
  }
  if(state.room)last=structuredClone(state.room);
  return message;
 };
}
