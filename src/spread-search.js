// Both views search the same participant placeholders (A–H), never room nicknames.
const normalize = value => value.normalize("NFKC").toLowerCase().replace(/[\s,\u00b7()_-]/g,"");

export function matchesName(spec, value) {
  const people = spec.participantCount ?? spec.people ?? 0;
  const count = spec.count ?? spec.slots.length;
  const words = value.normalize("NFKC").trim()
    .replace(/^(\d{1,2})\s*\u00b7\s*/, "$1. ").replace(/[,/\u00b7]/g," ")
    .replace(/^(\d+)\s*장(?=\S)/,"$1장 ").split(/\s+/);
  const searchWords = words.length > 1 ? words.filter(word=>word!=="스프레드") : words;
  const terms = spec.title
    ? [spec.title, spec.question, spec.order, spec.aliases || ""]
    : [spec.name, spec.terms ?? spec.keywords, people ? people+"인 지정 다인" : "1인 개인",
       spec.straight ? "일자형 직선" : "", spec.quick ? "대표" : ""];
  const index = normalize(terms.join(" "));
  return searchWords.every(word=>{
    const cards = /^(\d+)장?$/.exec(word);
    if(cards) return Number(cards[1])===count;
    const participants = /^(\d+)인$/.exec(word);
    if(participants && !spec.title) return Number(participants[1])===(people || 1);
    return index.includes(normalize(word));
  });
}
