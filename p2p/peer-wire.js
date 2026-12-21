// Each invitation represents exactly one RTCPeerConnection. Session descriptions
// travel as text, outside the data channel. No rendezvous service is contacted.
const enc=new TextEncoder(), dec=new TextDecoder("utf-8",{fatal:true});
// 78 card notes, 78 position notes and both chat histories can exceed 1 MiB in UTF-8.
const MAX_BYTES=3*1024*1024, BLOCK=12000;
const invalid=()=>new Error("연결 코드를 처음부터 끝까지 다시 복사해 주세요.");
const isId=value=>typeof value==="string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
export function checkSignal(value,type){
  if(!value || value.v!==1 || value.type!==type || !isId(value.id) || !isId(value.ticket)
    || !Number.isSafeInteger(value.expires) || typeof value.sdp!=="string" || value.sdp.length>18000 ||
    !value.sdp.startsWith("v=0") || !value.sdp.includes("m=application ") ||
    /(?:^|\n)m=(?!application )/.test(value.sdp))throw invalid();
  if(value.expires<Date.now())throw Error("초대가 만료됐어요. 새 초대를 받아 주세요.");
  if(type==="offer" && (typeof value.name!=="string" || value.name.length>48 || typeof value.locked!=="boolean"))throw invalid();
  return value;
}
async function transform(bytes,stream,cap){
  const chunks=[],reader=new Blob([bytes]).stream().pipeThrough(stream).getReader();
  let len=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    len+=value.length;
    if(len>cap){await reader.cancel();throw invalid();}
    chunks.push(value);
  }
  const result=new Uint8Array(len);
  let pos=0;
  for(const chunk of chunks){result.set(chunk,pos);pos+=chunk.length;}
  return result;
}
export async function encodeSignal(value){
  const bytes=await transform(enc.encode(JSON.stringify(value)),new CompressionStream("deflate"),16384);
  return "RT1."+btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
}
export async function decodeSignal(input,type){
  let signal;
  try{
    const code=input.trim().split("#join=").at(-1).replace(/\s/g,"");
    if(!/^RT1\.[\w-]{10,22000}$/.test(code))throw invalid();
    const bytes=Uint8Array.from(atob(code.slice(4).replaceAll("-","+").replaceAll("_","/")),c=>c.charCodeAt(0));
    const json=await transform(bytes,new DecompressionStream("deflate"),24576);
    signal=JSON.parse(dec.decode(json));
  }catch{throw invalid();}
  return checkSignal(signal,type);
}

// Local network is the default. A STUN URL can only come from a local user setting.
export function iceSettings(address=""){
  const url=address.trim();
  if(url && !/^stun:[a-z0-9.-]+(?::\d{1,5})?$/i.test(url))throw Error("STUN 주소 형식을 확인해 주세요.");
  return {iceServers:url?[{urls:url}]:[]};
}
export function endpoint(address=""){
  if(!globalThis.RTCPeerConnection)throw Error("이 브라우저는 직접 연결을 지원하지 않아요.");
  const pc=new RTCPeerConnection(iceSettings(address));
  const link=pc.createDataChannel("rahm-1",{negotiated:true,id:0,ordered:true});
  const line=wire(link);
  const close=line.close;
  line.close=()=>{close();pc.close();};
  pc.onconnectionstatechange=()=>{
    if(pc.connectionState==="failed")line.close();
    if(pc.connectionState==="disconnected")setTimeout(()=>{
      if(pc.connectionState==="disconnected")line.close();
    },15000);
  };
  const local=async description=>{
    await pc.setLocalDescription(description);
    if(pc.iceGatheringState!=="complete")await new Promise(resolve=>{
      const done=()=>{clearTimeout(timer);pc.removeEventListener("icegatheringstatechange",check);resolve();};
      const check=()=>{if(pc.iceGatheringState==="complete"||pc.signalingState==="closed")done();};
      const timer=setTimeout(done,5500);
      pc.addEventListener("icegatheringstatechange",check);
      check();
    });
    const sdp=pc.localDescription?.sdp;
    if(pc.signalingState==="closed")throw Error("이미 취소한 초대예요.");
    if(!sdp?.includes("a=candidate:"))throw Error("이 네트워크에서 연결 주소를 찾지 못했어요. 브라우저의 WebRTC 지원을 확인해 주세요.");
    return sdp;
  };
  return {
    line,
    offer:async()=>local(await pc.createOffer()),
    answer:async sdp=>{
      await pc.setRemoteDescription({type:"offer",sdp});
      return local(await pc.createAnswer());
    },
    accept:sdp=>pc.setRemoteDescription({type:"answer",sdp})
  };
}

// Reliable ordered frames. Split UTF-8 at byte boundaries and decode only on completion.
export function wire(channel){
  channel.binaryType="arraybuffer";
  let frame=null,pos=0,done=false;
  const line={
    opened:null, receive:null, ended:null,
    send(payload){
      if(done||channel.readyState!=="open")throw Error("연결이 끊어졌어요.");
      const data=enc.encode(JSON.stringify(payload));
      if(data.length>MAX_BYTES||channel.bufferedAmount>MAX_BYTES*3) {
        line.close(); throw Error("통신량이 너무 많아요. 다시 연결해 주세요.");
      }
      channel.send(String(data.length));
      for(let i=0;i<data.length;i+=BLOCK)channel.send(data.slice(i,i+BLOCK));
    },
    close(){
      if(done)return;
      done=true;frame=null;
      channel.close();line.ended?.();
    }
  };
  channel.onopen=()=>line.opened?.();
  channel.onclose=channel.onerror=()=>line.close();
  channel.onmessage=event=>{
    try{
      if(typeof event.data==="string"){
        const len=Number(event.data);
        if(frame||!Number.isSafeInteger(len)||len<1||len>MAX_BYTES)throw invalid();
        frame=new Uint8Array(len);pos=0;return;
      }
      if(!frame||!(event.data instanceof ArrayBuffer)||event.data.byteLength>BLOCK)throw invalid();
      const bytes=new Uint8Array(event.data);frame.set(bytes,pos);pos+=bytes.length;
      if(pos===frame.length){
        const payload=JSON.parse(dec.decode(frame));
        frame=null;pos=0;line.receive?.(payload);
      }
    }catch{line.close();}
  };
  return line;
}
