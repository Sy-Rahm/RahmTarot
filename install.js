import {bindLaunch} from "./launch-reader.js?v=1.6.2";
const retry=document.getElementById("retry");
if(location.hash==="#macros"){
 retry.dataset.launchReader="macros";
 retry.textContent="매크로 편집";
}
if(location.hash==="#home"){retry.dataset.launchReader="home";retry.textContent="내가 연 방"}
if(["#create","#macros","#home"].includes(location.hash)){
 const status=document.getElementById("launch-status");
 status.textContent= /^win/i.test(globalThis.navigator?.userAgentData?.platform||globalThis.navigator?.platform||"")?"리더 창이 열리지 않으면 1.6.2를 설치하거나 업데이트하세요.":"방 만들기는 Windows 10·11에서만 지원합니다.";
 status.hidden=false;
}
bindLaunch();

const filename="RahmTarot-Setup-1.6.2.zip", bytes=43165671, partCount=15, chunkSize=3000000;
const expected="121825f7866354cb3c54af2558c110ce1d24a7dbba33df5fc68dbd32698fcd23";
class DownloadError extends Error {}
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
   if(attempt===2||signal.aborted)throw new DownloadError("다운로드 실패. 연결을 확인하고 다시 시도하세요.");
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
  if(!globalThis.crypto?.subtle)throw new DownloadError("Chrome 또는 Edge에서 다시 시도하세요.");
  report("다운로드 중 0%");
  const data=new Uint8Array(bytes);
  let next=0,done=0;
  async function collect(){
   while(next<partCount&&!controller.signal.aborted){
    const i=next++;
    const buf=await readPart(i,import.meta.url,controller.signal);
    data.set(buf,i*chunkSize);done+=buf.length;
    report("다운로드 중 "+Math.floor(100*done/bytes)+"%");
   }
  }
  await Promise.all(Array.from({length:4},collect));
  report("파일 확인 중");
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),x=>x.toString(16).padStart(2,"0")).join("");
  if(sha!==expected)throw new DownloadError("파일이 원본과 일치하지 않습니다. 새로고침 후 다시 시도하세요.");
  const link=document.createElement("a");
  const url=URL.createObjectURL(new Blob([data],{type:"application/zip"}));
  try{
   link.href=url;link.download=filename;
   document.body.append(link);link.click();
   report("파일 확인 완료. 다운로드한 ZIP 파일의 압축을 푸세요.");
  }finally{
   link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
 }catch(e){
  controller.abort();
  report(e instanceof DownloadError?e.message:"다운로드 실패. 잠시 후 다시 시도하세요.");
 }finally{busy=false;download.removeAttribute("aria-disabled")}
}
download.addEventListener("click",getInstaller);
