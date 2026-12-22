export function updateGate(a){
  const b=document.getElementById("invite-room");
  if(!b||!a)return;
  b.dataset.locked=String(a.paused);
  b.textContent=a.automatic?"자동 잠금 해제":a.paused?"새 입장 허용":"새 입장 잠금";
  b.title="참여 중인 사람은 그대로 리딩을 이어가요.";
  const status=document.getElementById("gate-info");
  if(status){status.hidden=!a.paused;status.textContent=a.automatic?"입장 시도 초과 (1분간 잠금)":"새 입장 잠금 중";}
}
