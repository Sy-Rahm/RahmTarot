// Only complete number queries bypass the normal keyword/substring match.
const suits = {완드:"w", 컵:"c", 소드:"s", 펜타클:"p", wand:"w", cup:"c", sword:"s", pentacle:"p"};
export function numberedCard(query) {
  const major = /^(?:메이저)?(\d+)번?$/.exec(query);
  if (major) return "m"+String(Number(major[1])).padStart(2,"0");
  const minor = /^(완드|컵|소드|펜타클|wands?|cups?|swords?|pentacles?)(\d+)번?$/.exec(query);
  if (!minor) return null;
  return suits[minor[1].replace(/s$/,"")]+String(Number(minor[2])).padStart(2,"0");
}
