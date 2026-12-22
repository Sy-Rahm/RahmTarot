import { actionId, guestRequest, roomApi } from "./profile.js";

// Only explicit reader selections are shared. Coalesce fast clicks, and never
// send a queued selection to a new field after a reset or a change of reader.
export function setupHighlight({current,acceptRoom,notify,request=guestRequest}) {
  let sending=false, pending=null;
  return async function select(number) {
    const room=current();
    if(!room?.me.isReader || !room.table || (number!==null && !room.table.cards.some(c=>c.number===number)))return;
    pending={id:room.id,roundId:room.active.roundId,fieldId:room.table.fieldId,number};
    if(sending)return;
    sending=true;
    try {
      while(pending) {
        const {id,roundId,fieldId,number}=pending;
        pending=null;
        const live=current();
        if(!live?.me.isReader || live.id!==id || live.active?.roundId!==roundId || live.table?.fieldId!==fieldId ||
          (live.highlight??null)===number || (number!==null && !live.table.cards.some(c=>c.number===number)))continue;
        try {
          const result=await request(roomApi(id)+"/highlight",{actionId:actionId(),roundId,fieldId,number});
          acceptRoom(result.room);
        } catch(error) {
          if(error.room)acceptRoom(error.room);
          if(!pending && current()?.table?.fieldId===fieldId)notify(error.message);
        }
      }
    } finally {sending=false;}
  };
}
