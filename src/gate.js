export const reissueInvite="[게스트 초대]에서 링크를 재발급해 주세요.";

export function updateGate(a,needsInvite=false){
  const b=document.getElementById("invite-room");
  if(!b||!a)return;
  b.dataset.locked=String(a.paused);
  b.dataset.needsInvite=String(needsInvite);
  b.textContent=a.automatic?"자동 잠금 해제":a.paused?"신규 입장 허용":"신규 입장 제한";
  b.title="참여 중인 사람은 그대로 리딩을 이어가요.";
  const status=document.getElementById("gate-info");
  if(status){
    status.hidden=!a.paused&&!needsInvite;
    status.textContent=a.paused
      ? (a.automatic?"입장 시도 초과 (1분간 잠금)":"신규 입장 제한 중")
      : needsInvite?reissueInvite:"";
  }
}
