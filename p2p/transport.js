// All actions go to the current table's in-browser host, including on Pages.
const bundle = import.meta.url.startsWith("blob:") && globalThis.rahmPortable;
export const siteRoot = bundle ? "?page=index" : import.meta.url.startsWith("file:") ? "/" : new URL("./",import.meta.url).pathname;
export const tableRoot = bundle ? "?page=table&room=" : siteRoot+"table.html?room=";
const assetRoot = siteRoot.endsWith("/p2p/") ? siteRoot.slice(0,-4) : siteRoot;
let currentRoom=null;
export function bindRoom(id,session){ currentRoom={id,session}; }

export async function dispatch(path,data){
  const match=/^room\/([0-9a-f-]+)(?:\/([a-z-]+))?$/.exec(path);
  if(!match || !currentRoom || match[1]!==currentRoom.id)throw Object.assign(Error("로비에서 다시 입장해 주세요."),{status:404});
  const target=currentRoom.session;
  try{return await target.request(match[2]||"",data);}
  catch(error){
    if(error.status===409&&!error.room){
      try{error.room=(await target.request("")).room;}catch{}
    }
    throw error;
  }
}
export function cardArt(image){
  if(bundle)return bundle[image] || "";
  return image?.startsWith("/cards/") ? assetRoot+image.slice(1) : image;
}
