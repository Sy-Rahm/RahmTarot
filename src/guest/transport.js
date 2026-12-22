export {siteRoot,cardArt,tableRoot} from "../paths.js";
let currentRoom=null;
export function bindRoom(id,session){ currentRoom={id,session}; }

export async function dispatch(path,data){
  const match=/^room\/([0-9a-f-]+)(?:\/([a-z-]+))?$/.exec(path);
  if(!match || !currentRoom || (match[1]!==currentRoom.id&&match[1]!==currentRoom.session.roomId))throw Object.assign(Error("로비에서 다시 입장해 주세요."),{status:404});
  const target=currentRoom.session;
  try{return await target.request(match[2]||"",data);}
  catch(error){
    if(error.status===409&&!error.room){
      try{error.room=(await target.request("")).room;}catch{}
    }
    throw error;
  }
}
