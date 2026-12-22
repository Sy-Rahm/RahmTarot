// Display on submit. Keep a small ordered window of requests on the existing
// socket, leaving room for draws, presence and a simultaneous view request.
export function chatOutbox({send,changed,delivered,now=Date.now,set=setTimeout,clear=clearTimeout}) {
  const pending=[], launches=[];
  let timer,active=0,pausedUntil=0,closed=false;
  const remove=entry=>{
    const at=pending.indexOf(entry);
    if(at>=0)pending.splice(at,1);
    return at>=0;
  };
  function pump() {
    clear(timer);timer=undefined;
    if(closed || active>=3)return;
    const entry=pending.find(item=>!item.inFlight && !item.failed);
    if(!entry)return;
    const time=now();
    while(launches.length && time-launches[0]>=60050)launches.shift();
    const restart=Math.max(pausedUntil,(launches.at(-1)??-Infinity)+65,
      (launches.at(-10)??-Infinity)+3050,(launches.at(-60)??-Infinity)+60050);
    if(restart>time){
      timer=set(pump,restart-time);
      return;
    }
    launches.push(time);
    entry.inFlight=true;active++;
    void run(entry);
    pump();
  }
  async function run(entry) {
    try {
      const reply=await send(entry.payload);
      if(!closed){
        remove(entry);
        delivered(reply);
      }
    } catch(e) {
      if(closed||!pending.includes(entry))return;
      const transient=!e.status || [408,429,502,503,504].includes(e.status);
      if(transient && entry.attempts<4){
        const delay=Math.max(350*2**entry.attempts,Number(e.retryAfter)||0);
        entry.attempts++;
        pausedUntil=Math.max(pausedUntil,now()+Math.min(60100,delay+50));
      }else{
        entry.failed=true;
        entry.stale=e.status===403||e.status===409;
      }
      changed();
    } finally {
      entry.inFlight=false;active--;
      pump();
    }
  }
  return {
    pending,
    submit(payload,row){
      pending.push({payload,row,attempts:0});
      changed(true);
      pump();
    },
    // A poll or a recovered seat can confirm a message whose reply was lost.
    confirm(id){return remove(pending.find(item=>item.payload.actionId===id));},
    scopeChanged(){
      const cancelled=pending.length>0;
      pending.length=0;
      pausedUntil=0;
      clear(timer);
      return cancelled;
    },
    retry(entry){
      if(entry.stale || !pending.includes(entry))return;
      entry.failed=false;entry.attempts=0;changed();pump();
    },
    discard(entry){remove(entry);changed();pump();},
    dispose(){closed=true;clear(timer);pending.length=0;}
  };
}
