import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const cover = readFileSync("src/components/content/specialty-cover.tsx", "utf8");
const variants = readFileSync("src/components/content/specialty-variant.ts", "utf8");

test("every dedicated specialty variant has a corresponding SVG illustration", () => {
  const list = variants.match(/export const SPECIALTY_VARIANTS = \[([\s\S]*?)\] as const/);
  assert.ok(list, "SPECIALTY_VARIANTS must be declared");
  const names = [...list[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  const cases = new Set([...cover.matchAll(/case "([^"]+)"/g)].map((match) => match[1]));
  assert.ok(names.length >= 20, "the atlas should cover the full specialty set");
  for (const name of names) {
    assert.ok(cases.has(name), `missing SVG art for specialty variant: ${name}`);
  }
});

test("Neurology and psychiatry use distinct clinical visual metaphors", () => {
  const neuroStart = cover.indexOf('case "neuro"');
  const nextNeuroCase = cover.indexOf('case "', neuroStart + 10);
  const neuroEnd = nextNeuroCase > neuroStart ? nextNeuroCase : cover.indexOf("default:", neuroStart);
  const psychStart = cover.indexOf('case "psychiatrie"');
  const psychEnd = cover.indexOf('case "', psychStart + 10);
  assert.ok(neuroStart >= 0 && neuroEnd > neuroStart);
  assert.ok(psychStart >= 0 && psychEnd > psychStart);
  const neuro = cover.slice(neuroStart, neuroEnd);
  const psychiatry = cover.slice(psychStart, psychEnd);
  assert.match(neuro, /cordon médullaire/);
  assert.match(neuro, /vertèbres/);
  assert.match(psychiatry, /ondes cérébrales/);
  assert.match(psychiatry, /const head/);
  assert.doesNotMatch(neuro, /ondes cérébrales/);
  assert.doesNotMatch(psychiatry, /cordon médullaire/);
});

test("specialty covers remain duotone SVG plates without external images or filters", () => {
  assert.match(cover, /viewBox="0 0 400 240"/);
  assert.match(cover, /var\(--app-paper\)/);
  assert.match(cover, /var\(--app-primary\)/);
  assert.match(cover, /var\(--app-accent\)/);
  assert.doesNotMatch(cover, /<img\b|https?:\/\/|<linearGradient\b|<filter\b/);
  assert.doesNotMatch(cover, /#[0-9a-f]{3,8}\b/i);
});
