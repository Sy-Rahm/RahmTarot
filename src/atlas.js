import {cardArt} from "./paths.js";
import { atlasCards } from "./atlas-data.js";
import { numberedCard } from "./card-search.js";

const search = document.getElementById("search");
const list = document.getElementById("cards");
const detail = document.getElementById("card-detail");
const filters = document.querySelectorAll(".atlas-suits button");
let suit = "";

function openDetail(card) {
  document.getElementById("detail-name").textContent = card.name;
  document.getElementById("detail-art").src = cardArt("/RahmTarot/cards/" + card.id + ".webp");
  for (const direction of ["upright", "reversed"]) {
    document.getElementById(direction + "-keywords").textContent = card[direction].keywords;
    document.getElementById(direction + "-meaning").textContent = card[direction].meaning;
  }
  detail.showModal();
}

function cardTile(card) {
  const item = document.createElement("li");
  const button = document.createElement("button");
  const art = document.createElement("img");
  const title = document.createElement("strong");
  button.type = "button";
  button.setAttribute("aria-haspopup", "dialog");
  art.src = cardArt("/RahmTarot/cards/" + card.id + ".webp");
  art.loading = "lazy";
  art.alt = "";
  title.textContent = card.name;
  button.append(art, title);
  button.addEventListener("click", () => openDetail(card));
  item.append(button);
  return item;
}

function normalize(text) {
  return text.normalize("NFKC").toLowerCase().replace(/[\s,\u00b7]+/g, "");
}

const majorNames = [
  "The Fool", "The Magician", "The High Priestess", "The Empress", "The Emperor",
  "The Hierophant", "The Lovers", "The Chariot", "Strength", "The Hermit",
  "Wheel of Fortune", "Justice", "The Hanged Man", "Death", "Temperance", "The Devil",
  "The Tower", "The Star", "The Moon", "The Sun", "Judgement Judgment", "The World"
];
const suitNames = { w: "Wand", c: "Cup", s: "Sword", p: "Pentacle" };
const ranks = ["Ace", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Page", "Knight", "Queen", "King"];

function searchTerms(card) {
  const prefix = card.id[0], number = Number(card.id.slice(1));
  const terms = [card.name, card.suit, card.upright.keywords, card.reversed.keywords];
  if (prefix === "m") terms.push(majorNames[number]);
  else {
    const suit = suitNames[prefix], rank = ranks[number - 1];
    terms.push(rank + " of " + suit + "s", suit + " " + rank, suit + " " + number, suit + "s " + number);
  }
  return terms.map(normalize);
}

const searches = new Map(atlasCards.map(card => [card.id, searchTerms(card)]));

function render() {
  const query = normalize(search.value);
  const id = numberedCard(query);
  const cards = atlasCards.filter(card => {
    if (suit && card.suit !== suit) return false;
    if (id !== null) return id === card.id;
    return !query || searches.get(card.id).some(part => part.includes(query));
  });
  list.replaceChildren(...cards.map(cardTile));
  document.getElementById("count").textContent = cards.length + "장";
  document.getElementById("empty").hidden = cards.length > 0;
}

for (const filter of filters) {
  filter.addEventListener("click", () => {
    suit = filter.dataset.suit;
    for (const button of filters) button.setAttribute("aria-pressed", String(button === filter));
    render();
  });
}
search.addEventListener("input", render);
render();

function visitPrint() {
  const card = atlasCards.find(entry => entry.id === location.hash.slice(1));
  if (card && !detail.open) openDetail(card);
}
detail.addEventListener("close", () => {
  if (atlasCards.some(card => "#" + card.id === location.hash))
    history.replaceState(null, "", location.pathname + location.search);
});
addEventListener("hashchange", visitPrint);
visitPrint();
