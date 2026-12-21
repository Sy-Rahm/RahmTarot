// Browsers do not give an ordinary page a reliable installed-program check.
// Only an explicit button press launches the fixed application scheme.
export const requiredRelease="1.6.1";
const scheme="rahmtarot-v"+requiredRelease.replaceAll(".","-");
export function launchReader(target,env=window){
 const doc=env.document;
 const status=doc.getElementById("launch-status");
 const install=new URL("https://sy-rahm.github.io/RahmTarot/install.html?v=1.6.1");
 const action=target==="macros"?"macros":target==="home"?"home":"create";
 const here=new URL(env.location.href);
 const onGuide=here.origin===install.origin && here.pathname===install.pathname;
 const say=text=>{if(status){status.hidden=false;status.textContent=text}};
 const help=()=>{
  if(onGuide){say("리더 창이 열리지 않으면 1.6.1을 설치하거나 업데이트하세요.");return}
  env.location.assign(install.href+"#"+action);
 };
 const platform=env.navigator.userAgentData?.platform||env.navigator.platform||"";
 if(platform&&!/^win/i.test(platform)){if(onGuide)say("Windows 10·11에서만 실행할 수 있습니다.");else help();return}
 if(launchReader.stop)launchReader.stop();
 let timer,away=false;
 function finish(){
  env.clearTimeout(timer);
  doc.removeEventListener("visibilitychange",changed);
  env.removeEventListener("pagehide",finish);
  launchReader.stop=null;
 }
 function changed(){
  if(doc.hidden){away=true;finish();if(status)status.hidden=true}
 }
 launchReader.stop=finish;
 doc.addEventListener("visibilitychange",changed);
 env.addEventListener("pagehide",finish);
 say("브라우저에서 ‘열기’를 선택하세요.");
 timer=env.setTimeout(()=>{finish();if(!away&&!doc.hidden)help()},3400);
 let tint="";
 try{const choice=env.localStorage?.getItem("tarot.theme");if(choice==="light"||choice==="dark")tint="-"+choice}catch{}
 try{env.location.assign(scheme+"://"+action+tint)}
 catch{finish();help()}
}
export function bindLaunch(){
 for(const el of document.querySelectorAll("[data-launch-reader]")){
  el.onclick=()=>launchReader(el.dataset.launchReader);
 }
}
if(typeof document!=="undefined")bindLaunch();
