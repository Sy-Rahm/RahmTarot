import { atlasCards } from "../public/atlas-data.js";

export const tarotKeywords = Object.fromEntries(
  atlasCards.map(card => [card.id, [card.upright.keywords, card.reversed.keywords]])
);
