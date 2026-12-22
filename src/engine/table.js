import { validCoordinate } from "../field-space.js";
import { catalog } from "./cards.js";

export class TableError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function randomBelow(n) {
  const limit = 0x100000000 - (0x100000000 % n);
  const bits = new Uint32Array(1);
  do { crypto.getRandomValues(bits); } while (bits[0] >= limit);
  return bits[0] % n;
}

function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function newTable(allowReversed = true) {
  const deck = shuffle(catalog.map((_, id) => ({ id, reversed: allowReversed && randomBelow(2) === 1 })));
  return { deck, hand: null, laid: [], next: 1, ...(allowReversed ? {} : {allowReversed:false}) };
}

// The server chooses orientation. Changing the setting does not touch the spread,
// deck order, draw tokens, or any card that has already been placed.
function orient(cards, enabled) {
  const coins = enabled && crypto.getRandomValues(new Uint8Array(cards.length));
  cards.forEach((card,i)=>{card.reversed = enabled && Boolean(coins[i] & 1);});
}
export function setReversals(state, enabled) {
  if (typeof enabled !== "boolean") throw new TableError(400,"역방향 설정을 확인해 주세요.");
  if ((state.allowReversed !== false) === enabled) return;
  state.allowReversed = enabled;
  orient(state.hand ? [...state.deck,state.hand] : state.deck,enabled);
}

export function position(data) {
  const { x, y } = data;
  if (![x, y].every(validCoordinate)) throw new TableError(400, "필드 안의 자리를 선택해 주세요.");
  return { x, y };
}

function draw(state) {
  if (state.hand) throw new TableError(409, "손에 든 카드를 먼저 놓아주세요.");
  if (!state.deck.length) throw new TableError(409, "덱에 남은 카드가 없어요.");
  state.hand = state.deck.pop();
}

function place(state, point) {
  if (!state.hand) throw new TableError(409, "덱에서 먼저 한 장을 뽑아주세요.");
  if (state.allowReversed === false) state.hand.reversed = false;
  const number = state.next++;
  delete state.hand.returnedFrom;
  state.laid.push({ ...state.hand, ...point, number, faceUp: true });
  state.hand = null;
}

function returnLaidCard(state, data) {
  const laidIndex = state.laid.findIndex(card => card.number === data.number);
  const card = state.laid[laidIndex];
  if (!card || (state.fieldId && (data.fieldId !== state.fieldId || data.drawChoice !== card.choice))) {
    throw new TableError(409, "선택한 카드가 바뀌었어요. 현재 필드를 확인해 주세요.");
  }
  const back = { id:card.id, reversed:state.allowReversed !== false && card.reversed, returnedFrom:card.number };
  if (card.note !== undefined) back.note = card.note;
  if (state.fieldId) back.choice = crypto.randomUUID();
  const deckIndex = randomBelow(state.deck.length + 1);
  state.laid.splice(laidIndex, 1);
  state.deck.splice(deckIndex, 0, back);
}

export function applyAction(state, data) {
  switch (data.type) {
    case "draw": draw(state); break;
    case "place": place(state, position(data)); break;
    case "draw-place": {
      const point = position(data);
      draw(state);
      place(state, point);
      break;
    }
    case "cancel":
      if (!state.hand) throw new TableError(409, "손에 든 카드가 없어요.");
      state.deck.push(state.hand);
      state.hand = null;
      break;
    case "return-card": returnLaidCard(state, data); break;
    case "shuffle": {
      if (state.hand) throw new TableError(409, "손에 든 카드를 먼저 놓아주세요.");
      if (state.deck.length < 2) throw new TableError(409, "섞으려면 두 장 이상 남아 있어야 해요.");
      shuffle(state.deck);
      orient(state.deck, state.allowReversed !== false);
      break;
    }
    case "reset": return newTable(state.allowReversed !== false);
    case "rotate-90":
    case "rotate":
    case "move": {
      const i = state.laid.findIndex(card => card.number === data.number);
      if (i < 0) throw new TableError(409, "필드에서 카드를 찾을 수 없어요.");
      const card = state.laid[i];
      if (data.type === "rotate-90") card.turn = ((card.turn || 0) + 90) % 360;
      if (data.type === "rotate") {
        if (state.allowReversed === false && !card.reversed)
          throw new TableError(409, "역방향 사용이 꺼져 있어요.");
        card.reversed = !card.reversed;
      }
      if (data.type === "move") {
        Object.assign(card, position(data));
        state.laid.splice(i, 1);
        state.laid.push(card);
      }
      break;
    }
    default: throw new TableError(400, "지원하지 않는 동작이에요.");
  }
  return state;
}

export function tableView(id, revision, state) {
  return {
    id, revision, remaining: state.deck.length, holding: Boolean(state.hand),
    cards: state.laid.map(({ id: cardId, number, x, y, reversed, turn }) =>
      ({ number, x, y, faceUp:true, reversed, ...(turn ? {turn} : {}), ...catalog[cardId] }))
  };
}
