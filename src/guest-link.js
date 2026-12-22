export function parseLink(fragment){
 const m=/^W1\.([\w-]{43})\.([\w-]{87})\.([\w-]{43})\.(\d{13})\.([01])$/.exec(fragment);
 if(!m||Number(m[4])<=Date.now()||Number(m[4])>Date.now()+31*60000)throw Error("초대가 만료됐거나 링크가 잘못됐어요. 새 링크를 받아 주세요.");
 return {relay:{id:m[1],pub:m[2]},key:m[3],until:+m[4],locked:m[5]==='1'};
}
