import {spreadTotal} from "./spread-families.js";
import { chapters } from "./chapters.js";
import { currentRelease, previousRelease } from "./handbook-data.js";
import { showTerms, showLayouts } from "./catalogue.js";

const titles = {patches:"패치노트",start:"접속 방법",reader:"리더 사용법",guest:"게스트 사용법",reconnect:"재접속 및 퇴장",glossary:"용어집",spreads:"스프레드 도감",art:"카드 원화와 판본"};
const groups = [
  ["사용 설명서","start","reader","guest","reconnect","patches"],
  ["카드와 스프레드","glossary","atlas","spreads","art"]
];
const labels = (key, active) => key==="atlas" ? '<a href="/RahmTarot/atlas.html">카드 도감</a>' :
  `<a href="#${key}" ${key===active?'aria-current="page"':""}>${titles[key]}</a>`;

export function mountGuide(root, path, embedded=false) {
  const [section,version] = path.split("/");
  const key=Object.hasOwn(titles,section)?section:"reader";
  const spread=key==="spreads";
  const navigation = groups.map(([title,...keys])=>`<div><strong>${title}</strong>${keys.map(k=>labels(k,key)).join("")}</div>`).join("");
  root.classList.add("hb");
  root.classList.toggle("hb-wide", spread && !embedded);
  root.innerHTML = `<nav aria-label="안내 목차" class="hb-toc">${navigation}</nav>
    <div class="hb-page">
      <header class="hb-title"><h1 tabindex="-1">${titles[key]}</h1>
        <select class="hb-mobile-menu" aria-label="안내 목차">${groups.map(([title,...keys])=>`<optgroup label="${title}">${keys.map(k=>`<option value="${k}" ${k===key?"selected":""}>${titles[k]||"카드 도감"}</option>`).join("")}</optgroup>`).join("")}</select>
        ${spread?'<span class="hb-total">' + spreadTotal + '</span>':""}
      </header>
      <div class="hb-content"></div>
    </div>`;
  const content=root.querySelector(".hb-content");
  if(spread) showLayouts(content,version,embedded?null:id=>{
    history.replaceState(null,"","#spreads/"+encodeURIComponent(id));
  });
  else if(key==="glossary") showTerms(content);
  else if(key==="patches"){
    const release=({version,date,title,sections})=>'<h2>람타로 '+version+' '+title+'</h2><p>'+date+'</p>'+
      Object.entries(sections).map(([label,items])=>'<h3>'+label+'</h3><ul>'+items.map(item=>'<li>'+item+'</li>').join('')+'</ul>').join('');
    content.innerHTML=release(currentRelease)+release(previousRelease)+
      '<p><a href="#spreads">스프레드 도감 보기</a></p>';
  } else content.innerHTML=chapters[key];

  function navigate(next) {
    if(embedded) mountGuide(root,next,true);
    else location.hash=next;
  }
  root.querySelector(".hb-mobile-menu").onchange=e=>{
    if(e.target.value==="atlas") {
      e.target.value=key;
      if(embedded) window.open("/RahmTarot/atlas.html","_blank","noopener");
      else location.assign("/RahmTarot/atlas.html");
    } else navigate(e.target.value);
  };
  if(embedded){
    root.querySelectorAll("a").forEach(a=>{
      const href=a.getAttribute("href");
      if(href.startsWith("#")){
        a.href="/RahmTarot/guide.html"+href;
        a.onclick=e=>{e.preventDefault();navigate(href.slice(1));};
      } else {a.target="_blank";a.rel="noopener noreferrer";}
    });
    root.scrollTop=0;
    if (root.closest("dialog[open]")) root.querySelector("h1").focus({preventScroll:true});
  } else {
    document.title=titles[key]+" | 람타로 정식 버전 "+currentRelease.version;
    for(const node of document.querySelectorAll("[data-section]")){
      if(node.dataset.section===(spread?"spreads":"guide")) node.setAttribute("aria-current","page");
      else node.removeAttribute("aria-current");
    }
    window.scrollTo(0,0);
  }
}

export function openTableGuide(key) {
  let dialog=document.getElementById("table-handbook");
  if(!dialog){
    dialog=document.createElement("dialog");
    dialog.id="table-handbook";
    dialog.setAttribute("aria-label","리딩 중 이용 안내");
    dialog.innerHTML='<header><strong>사용 방법</strong><form method="dialog"><button class="icon-only" autofocus aria-label="사용 방법 닫기"><i class="ico i-close" aria-hidden="true"></i></button></form></header><div class="hb-holder"></div>';
    document.body.append(dialog);
    dialog.addEventListener("click",e=>{
      if(e.target!==dialog) return;
      const rect=dialog.getBoundingClientRect();
      if(e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom) dialog.close();
    });
    dialog.addEventListener("close",()=>dialog.querySelector(".hb-holder").replaceChildren());
  }
  mountGuide(dialog.querySelector(".hb-holder"),key,true);
  if(!dialog.open) dialog.showModal();
}

const standalone=document.getElementById("handbook");
if(standalone){
  const display=()=>mountGuide(standalone,location.hash.slice(1));
  window.addEventListener("hashchange",display);
  display();
}
