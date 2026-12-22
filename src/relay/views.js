// Poll slowly while idle. The reader already returns "same" and presence
// when revision matches. Mutations and reconnects always get a fresh snapshot.
export function limitViews(visitor,initial,now=Date.now){
 let last=initial,lastRead=0,lastChange=now(),generation=0;
 const run=visitor.request.bind(visitor);
 visitor.request=async(op,data)=>{
  const read=!op||op==="view";
  if(!read){lastRead=0;generation++}
  const start=generation;
  if(read&&last&&lastRead&&now()-lastChange>20000&&now()-lastRead<3500)return {same:true,room:last};
  let out;
  try{out=await run(op,read&&last?{revision:last.revision,...(last.chatVersion===2?{chatVersion:2}:{})}:data)}
  catch(e){lastRead=0;throw e}
  if(read&&start===generation)lastRead=now();
  if(out.room&&(!last||out.room.revision>last.revision)){
   lastChange=now();last=out.room;
  }else if(out.same&&last){
   last={...last,offlineGuestIds:out.offlineGuestIds};
   return {...out,room:last};
  }
  return out;
 };
}
