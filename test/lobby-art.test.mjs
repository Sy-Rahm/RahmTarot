import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { atlasCards } from "../src/atlas-data.js";
import { currentRelease } from "../src/handbook-data.js";
import { mountArtwork, pickArtwork } from "../src/lobby-art.js";

const file = name => readFileSync(new URL(name.endsWith(".html")?"../dist/"+(name==="table.html"?"reader.html":name):"../public/"+name, import.meta.url), "utf8");

test("lobby artwork covers the full catalogue, excluding repeats within and between draws", () => {
  const ids = atlasCards.map(card => card.id);
  const original = structuredClone(atlasCards);
  for (const [index, id] of ids.entries()) {
    const draw = pickArtwork([], () => (index + .5) / ids.length);
    assert.equal(draw[0].id, id);
    const next = pickArtwork(draw.map(card => card.id), () => 0);
    assert.equal(new Set([...draw, ...next]).size, 10);
  }
  assert.deepEqual(atlasCards, original);
});

test("gallery swaps five matching links together, handles refresh and ignores double clicks", async t => {
  const memory = new Map();
  let fail = false;
  const element = () => ({
    attributes: new Map(),
    hasAttribute(key) { return this.attributes.has(key); },
    setAttribute(key, val) { this.attributes.set(key, val); },
    removeAttribute(key) { this.attributes.delete(key); },
    addEventListener(evt, handler) { this[evt] = handler; },
    replaceChildren(...links) { this.links = links; this.childElementCount = links.length; },
    append(image) { this.image = image; }
  });
  const fake = {
    document: { createElement: element },
    sessionStorage: { getItem: k => memory.get(k), setItem: (k, v) => memory.set(k, v) },
    Image: class { async decode() { if (fail) throw Error("Offline"); } }
  };
  for (const [key, value] of Object.entries(fake)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => before ? Object.defineProperty(globalThis, key, before) : delete globalThis[key]);
  }
  const fan = element(), button = element();
  await mountArtwork(fan, button);
  const check = () => {
    assert.equal(fan.links.length, 5);
    for (const link of fan.links) {
      const card = atlasCards.find(c => "/RahmTarot/atlas.html#" + c.id === link.href);
      assert.equal(link.image.src, "/RahmTarot/cards/" + card.id + ".webp");
      assert.equal(link.image.alt, card.name);
    }
    return fan.links.map(link => link.href);
  };
  const initial = check();
  const before = fan.links;
  const first = button.click(), second = button.click();
  assert.equal(fan.links, before);
  await Promise.all([first, second]);
  const next = check();
  assert.equal(new Set(initial.concat(next)).size, 10);
  await mountArtwork(fan, button);
  assert.equal(new Set(next.concat(check())).size, 10);
  const working = fan.links;
  fail = true;
  await button.click();
  assert.equal(fan.links, working);
  assert.equal(button.hasAttribute("aria-disabled"), false);
  const emptyFan = element();
  await mountArtwork(emptyFan, button);
  assert.equal(emptyFan.links[0].href, "/RahmTarot/atlas.html");
  fail = false;
  await button.click();
  assert.equal(emptyFan.links.length, 5);
});

test("atlas uses divisors of 78 at each breakpoint, without a second auto-fill override", () => {
  const widths = Array.from(file("atlas.css").matchAll(/\.atlas-grid\s*\{[^}]*grid-template-columns:\s*repeat\((\d+),/g), m => Number(m[1]));
  assert.deepEqual(widths, [6, 3, 2]);
  for (const n of widths) assert.equal(atlasCards.length % n, 0);
  assert.doesNotMatch(file("site.css"), /\.atlas-grid\s*\{[^}]*grid-template-columns/);
});

test("lobby shortcuts have distinct destinations and each shared footer has the published web version", () => {
  const home = file("index.html");
  assert.match(home, /src="\/RahmTarot\/web-index-[a-f0-9]{12}\.js"/);
  for (const hash of ["start", "reader", "guest", "glossary", "spreads", "art"]) {
    assert.equal(home.split('href="/RahmTarot/guide.html#' + hash + '"').length, 2, hash);
  }
  for (const page of ["index", "atlas", "guide"]) {
    const footer = file(page + ".html").split("<footer")[1].split("</footer>")[0];
    assert.doesNotMatch(footer, /<nav/);
    assert.match(footer, /#patches/);
    assert.ok(footer.includes("람타로 정식 버전 "+currentRelease.version));
  }
  assert.doesNotMatch(readFileSync(new URL("../src/guide.js",import.meta.url),"utf8"), /"patches","versions","design"/);
});
