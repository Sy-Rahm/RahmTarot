// Advertise only the existence of a tab. No credentials, nicknames or invite data.
export function trackRoom(visitor,first,locked){
 let bus;
 try{bus=new BroadcastChannel("rahm.guests.open.v3")}catch{return}
 const uid=crypto.randomUUID();
 let active=true,room=first;
 function stop(){
   if(!active)return;
   active=false;
   bus.postMessage({remove:uid});bus.close();
 }
 let lastCount;
 function announce(force=false){
   if(visitor.closed||!room?.joined)return stop();
   const count=(room.members||[]).filter(m=>!m.isReader&&m.id!==room.reader?.id).length;
   const reserved=room.offlineGuestIds?.length??0;
   const stamp=count+"/"+reserved;
   if(!force&&stamp===lastCount)return;
   lastCount=stamp;
   bus.postMessage({tab:{uid,name:locked?"비밀방":room.name,locked:!!locked,count,reserved,capacity:room.capacity}});
 }
 const request=visitor.request.bind(visitor);
 visitor.request=async(op,...rest)=>{
  const res=await request(op,...rest);
  if(active){
   if(res.closed||op==="leave")stop();
   else if(res.room&&res.room.revision>=room.revision){room=res.room;announce();}
  }
  return res;
 };
 const oldEnd=visitor.line.ended;
 visitor.line.ended=()=>{stop();oldEnd?.()};
 bus.onmessage=({data})=>{
   if(data?.list===true)announce(true);
   if(data?.focus===uid&&active){
    window.focus();
    if(!document.hasFocus()){
      const title=document.title;
      if(!title.startsWith("● ")){
       document.title="● "+title;
       window.addEventListener("focus",()=>{document.title=title},{once:true});
      }
    }
   }
 };
 window.addEventListener("pagehide",stop,{once:true});announce();
}

