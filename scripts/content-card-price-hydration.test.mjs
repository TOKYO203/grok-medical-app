import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync("src/components/content/content-card.tsx", "utf8");
const start = source.indexOf("function LockedDeckPrice()");
const end = source.indexOf("function ContentLinkWrap(", start);
assert.ok(start >= 0 && end > start, "LockedDeckPrice must be a standalone component");
const priceComponent = source.slice(start, end);
const cardRender = source.slice(source.indexOf("export function ContentCard"));

test("locked deck price is stable for SSR and first client render", () => {
  assert.match(priceComponent, /useState<Currency>\("MGA"\)/);
  assert.match(priceComponent, /useEffect\(\(\) => \{\s*setCurrency\(detectPreferredCurrency\(\)\);\s*\}, \[\]\)/);
  assert.match(cardRender, /item\.locked && item\.kind === "deck" \? <LockedDeckPrice \/> : null/);
  assert.doesNotMatch(cardRender, /detectPreferredCurrency\s*\(/);
});

test("preferred currency is detected only after mount, not during render", () => {
  assert.equal((priceComponent.match(/detectPreferredCurrency\s*\(/g) ?? []).length, 1);
  assert.match(priceComponent, /useEffect\(/);
});
