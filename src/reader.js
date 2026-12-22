import {current} from './session.js';
import {siteRoot,startRoom} from './transport.js';
async function boot(){
 current.id=await startRoom();
 if(!current.id){location.replace(siteRoot+'#closed');return}
 await import('./client.js');
}
boot().catch(()=>{document.getElementById('notice').textContent="방을 열지 못했어요. 로비에서 다시 시도해 주세요."});
