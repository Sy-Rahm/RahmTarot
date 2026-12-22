import {inviteExpired} from "./admission-text.js";
export function parseLink(fragment){
 const m=/^W1\.([\w-]{43})\.([\w-]{87})\.([\w-]{43})\.(\d{13})\.([01])$/.exec(fragment);
 const now=Date.now();
 if(!m||Number(m[4])>now+31*60000)throw Error("유효하지 않은 초대 링크입니다.\n리더에게 새 링크를 요청해 주세요.");
 if(Number(m[4])<=now)throw Error(inviteExpired);
 return {relay:{id:m[1],pub:m[2]},key:m[3],until:+m[4],locked:m[5]==='1'};
}
