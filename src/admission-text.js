// Keep the relay, the room and the two guest entry paths consistent.
export const admissionDenied = "입장이 불가능합니다.\n리더에게 새 초대 링크를 요청해 주세요.";
export const admissionLimited = "일시적으로 입장이 제한됩니다. 잠시 후 다시 시도해 주세요.";
export const admissionPaused = "리더가 신규 입장을 제한했습니다.";
export const admissionAutoPaused = "비밀번호 입력 실패가 누적되어 1분간 신규 입장이 제한됩니다.";
export const removeGuestDenied = "리더만 게스트를 내보낼 수 있습니다.";
export const issuingInvite = "초대 링크 발급 중";
export const inviteExpired = "초대 링크가 만료되었습니다.\n리더에게 새 링크를 요청해 주세요.";
export function roomFull(capacity) {
  return "게스트 정원이 찼습니다." + (capacity ? " (" + capacity + "/" + capacity + ")" : "");
}
