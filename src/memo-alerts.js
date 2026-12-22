// Compare only notes in the guest's current projection. Never transmit read
// receipts or persist note contents beyond this reading.
export function memoAlerts(){
  let previous=null,scope="";
  const unread=new Map(),seenCards=new Set();
  function observe(room){
    const table=room?.table;
    const identity=table ? JSON.stringify([room.id,room.me.id,room.active.roundId,table.fieldId]) : "";
    if(identity!==scope){
      unread.clear();seenCards.clear();
      previous=null;
      scope=identity;
    }
    if(!table||previous===table)return;
    const visible=new Set();
    function check(key,kind,target,note,before){
      if(!note)return;
      visible.add(key);
      if(previous && note!==before)unread.set(key,{kind,target});
    }
    const oldCards=new Map(previous?.cards.map(c=>[c.image,c.note]));
    for(const card of table.cards){
      // A returned card keeps its old note. Drawing it again is not an edit.
      // A draw and a first edit may arrive in the same update.
      if(oldCards.has(card.image)||!seenCards.has(card.image)){
        check(card.image,"card","card-"+card.number,card.note,oldCards.get(card.image));
      }
      seenCards.add(card.image);
    }
    if(previous?.spread===table.spread){
      table.slots.forEach((slot,i)=>check("slot/"+i,"slot","slot-"+i,slot.note,previous?.slots[i]?.note));
    }
    check("summary","summary","summary",table.summary,previous?.summary);
    for(const key of unread.keys())if(!visible.has(key))unread.delete(key);
    previous=table;
  }
  function read(kind){
    for(const [key,item] of unread)if(item.kind===kind)unread.delete(key);
  }
  return {observe,read,first:()=>unread.values().next().value?.target,
    count:kind=>kind?[...unread.values()].filter(i=>i.kind===kind).length:unread.size};
}
