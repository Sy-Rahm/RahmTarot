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
 function announce(){
   if(visitor.closed||!room?.joined)return stop();
   const count=(room.members||[]).filter(m=>!m.isReader&&m.id!==room.reader?.id).length;
   bus.postMessage({tab:{uid,name:locked?"비밀방":room.name,locked:!!locked,count,capacity:room.capacity}});
 }
 const request=visitor.request.bind(visitor);
 visitor.request=async(op,...rest)=>{
  const res=await request(op,...rest);
  if(active){
   if(res.closed||op==="leave")stop();
   else if(res.room)room=res.room;
  }
  return res;
 };
 const oldEnd=visitor.line.ended;
 visitor.line.ended=()=>{stop();oldEnd?.()};
 bus.onmessage=({data})=>{
   if(data?.list===true)announce();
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

