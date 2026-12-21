import {cardArt} from "./transport.js";
import { atlasCards } from "./atlas-data.js";

// The lobby gallery only samples the public catalogue. It never touches a room's deck.
const lastFan = "p2p.rahmtarot.lobby-art";

export function pickArtwork(previous = [], random = Math.random) {
  const pool = atlasCards.filter(card => !previous.includes(card.id));
  const drawn = [];
  for (let i = 0; i < 5; i++) {
    const index = Math.floor(random() * pool.length);
    drawn.push(pool.splice(index, 1)[0]);
  }
  return drawn;
}

function lastSelection() {
  try {
    return (sessionStorage.getItem(lastFan) || "").split(",").slice(0, 5);
  } catch {
    return [];
  }
}

async function printLink(card) {
  const link = document.createElement("a");
  const image = new Image();
  link.href = "/RahmTarot/p2p/atlas.html#" + card.id;
  image.alt = card.name;
  image.fetchPriority = "high";
  image.src = cardArt("/cards/" + card.id + ".webp");
  link.append(image);
  await image.decode();
  return link;
}

export function mountArtwork(fan, change) {
  let previous = lastSelection();
  async function refresh() {
    if (fan.hasAttribute("aria-busy")) return;
    fan.setAttribute("aria-busy", "true");
    change.setAttribute("aria-disabled", "true");
    try {
      const cards = pickArtwork(previous);
      const links = await Promise.all(cards.map(printLink));
      fan.replaceChildren(...links);
      previous = cards.map(card => card.id);
      try { sessionStorage.setItem(lastFan, previous.join(",")); } catch { /* Optional. */ }
    } catch {
      // Leave the existing pictures and their matching links in place if loading fails.
      if (!fan.childElementCount) {
        const link = document.createElement("a");
        link.href = "/RahmTarot/p2p/atlas.html";
        link.className = "art-fallback";
        link.textContent = "카드 도감";
        fan.replaceChildren(link);
      }
    } finally {
      fan.removeAttribute("aria-busy");
      change.removeAttribute("aria-disabled");
      change.hidden = false;
    }
  }
  change.addEventListener("click", refresh);
  return refresh();
}

if (typeof document !== "undefined") {
  mountArtwork(document.getElementById("lobby-fan"), document.getElementById("change-art"));
}
