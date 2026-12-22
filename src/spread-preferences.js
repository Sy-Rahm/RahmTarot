const key="rahmtarot.spreads.v1";
let fallback={favorites:[], recent:[]}, memoryOnly=false;
function uniqueIDs(value) {
  return Array.isArray(value) ? [...new Set(value.filter(id=>typeof id==="string" && id!=="order"))] : [];
}
export function preferences(){
  if(memoryOnly)return fallback;
  try {
    const stored=JSON.parse(localStorage.getItem(key)||"{}");
    fallback={favorites:uniqueIDs(stored?.favorites),recent:uniqueIDs(stored?.recent).slice(0,3)};
  } catch {}
  return fallback;
}
function write(prefs){
  fallback=prefs;
  try {localStorage.setItem(key,JSON.stringify(prefs));memoryOnly=false;return true;} catch {memoryOnly=true;return false;}
}
export function toggleFavorite(id){
  const {favorites,recent}=preferences();
  return write({favorites:favorites.includes(id)?favorites.filter(s=>s!==id):[id,...favorites],recent});
}
export function rememberSpread(id){
  if(!id||id==="order")return;
  const {favorites,recent}=preferences();
  write({favorites,recent:uniqueIDs([id,...recent]).slice(0,3)});
}
export function rankSpreads(items,{favorites}){
  const order=new Map(uniqueIDs(favorites).map((id,i)=>[id,i]));
  return [...items].sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity));
}
export function replacePreference(before,after) {
  const prefs=preferences();
  const update=ids=>ids.map(id=>id===before?after:id).filter(Boolean);
  return write({favorites:update(prefs.favorites),recent:update(prefs.recent)});
}
