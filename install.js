import {bindLaunch} from "./launch-reader.js?v=164";
const retry=document.getElementById("retry");
if(location.hash==="#macros"){
 retry.dataset.launchReader="macros";
 retry.textContent="매크로 편집 열기";
}
if(location.hash==="#home"){retry.dataset.launchReader="home";retry.textContent="내 방 보기"}
if(["#create","#macros","#home"].includes(location.hash)){
 const status=document.getElementById("launch-status");
 status.textContent="베타 4 창이 이미 열렸다면 그 창에서 계속하세요. 이전 버전만 있다면 Windows용 파일을 내려받아 업데이트하세요.";
 status.hidden=false;
}
bindLaunch();

const filename="RahmTarot-Setup-1.6.0-beta.4.zip", bytes=43107343, partCount=15, chunkSize=3000000;
const expected="253b0ecdcd77026558d291cf70b8c28ce30f3ab3e610487c5e71821289bc3197";
const download=document.getElementById("download");
const status=document.getElementById("download-status");
const report=s=>{status.hidden=false;status.textContent=s};
let busy=false;
async function readPart(i,base,signal){
 const url=new URL(filename+"."+String(i).padStart(3,"0"),base);
 const length=Math.min(chunkSize,bytes-i*chunkSize);
 for(let attempt=0;attempt<3;attempt++){
  const controller=new AbortController();
  const stop=()=>controller.abort();
  signal.addEventListener("abort",stop,{once:true});
  const timer=setTimeout(stop,45000);
  try{
   if(signal.aborted)throw Error();
   const result=await fetch(url,{credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",cache:attempt?"reload":"default",signal:controller.signal});
   if(!result.ok)throw Error();
   const buf=new Uint8Array(await result.arrayBuffer());
   if(buf.length!==length)throw Error();
   return buf;
  }catch{
   if(attempt===2||signal.aborted)throw Error("일부 파일을 받지 못했어요. 연결을 확인한 뒤 다시 눌러 주세요.");
  }finally{
   clearTimeout(timer);
   signal.removeEventListener("abort",stop);
  }
 }
}
async function getInstaller(){
 if(busy)return;
 busy=true;
 download.setAttribute("aria-disabled","true");
 const controller=new AbortController();
 try{
  if(!globalThis.crypto?.subtle)throw Error("최신 Chrome 또는 Edge에서 설치 페이지를 열어 주세요.");
  report("설치 파일을 준비하고 있어요. 0%");
  const data=new Uint8Array(bytes);
  let next=0,done=0;
  async function collect(){
   while(next<partCount&&!controller.signal.aborted){
    const i=next++;
    const buf=await readPart(i,import.meta.url,controller.signal);
    data.set(buf,i*chunkSize);done+=buf.length;
    report("설치 파일을 받고 있어요. "+Math.floor(100*done/bytes)+"%");
   }
  }
  await Promise.all(Array.from({length:4},collect));
  report("파일을 확인하고 있어요.");
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),x=>x.toString(16).padStart(2,"0")).join("");
  if(sha!==expected)throw Error("원본과 일치하지 않아 다운로드를 중단했어요. 페이지를 새로고침하고 다시 시도하세요.");
  const link=document.createElement("a");
  const url=URL.createObjectURL(new Blob([data],{type:"application/zip"}));
  try{
   link.href=url;link.download=filename;
   document.body.append(link);link.click();
   report("원본과 일치해요. 브라우저의 다운로드 목록에서 ZIP 파일을 확인하세요.");
  }finally{
   link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
 }catch(e){
  controller.abort();
  report(e.message?.includes("요.")?e.message:"파일을 받지 못했어요. 잠시 후 다시 눌러 주세요.");
 }finally{busy=false;download.removeAttribute("aria-disabled")}
}
download.addEventListener("click",getInstaller);
