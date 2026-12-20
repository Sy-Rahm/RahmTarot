const majors = [
  "바보", "마법사", "여사제", "여황제", "황제", "교황", "연인", "전차",
  "힘", "은둔자", "운명의 수레바퀴", "정의", "매달린 사람", "죽음", "절제",
  "악마", "탑", "별", "달", "태양", "심판", "세계"
];
const suits = ["완드", "컵", "소드", "펜타클"];
const ranks = ["에이스", "2", "3", "4", "5", "6", "7", "8", "9", "10", "페이지", "나이트", "퀸", "킹"];

export const catalog = [
  ...majors.map((name, i) => ({ name, family: "메이저 아르카나", image: "/cards/m" + String(i).padStart(2, "0") + ".webp" })),
  ...suits.flatMap((suit, s) => ranks.map((rank, r) => ({
    name: suit + " " + rank, family: "마이너 아르카나", image: "/cards/" + ["w", "c", "s", "p"][s] + String(r + 1).padStart(2, "0") + ".webp"
  })))
];
