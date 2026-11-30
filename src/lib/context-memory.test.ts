import assert from "node:assert/strict";
import test from "node:test";
import {
  compactEntries,
  createMemoryStore,
  formatContextLines,
  isExpired,
  looksLikeSecret,
  normalizeMemoryText,
  planContext,
} from "./context-memory.ts";
import type { MemoryEntry } from "./context-memory.ts";

function clock(start = 1_000) {
  let value = start;
  return () => {
    value += 10;
    return value;
  };
}

function memory(text: string, overrides: Partial<MemoryEntry> = {}): MemoryEntry {
  return {
    id: `m-${text}`,
    kind: "fact",
    text,
    priority: 1,
    createdAt: 1_000,
    expiresAt: null,
    source: null,
    ...overrides,
  };
}

test("une entrée est normalisée, ajoutée et listée", () => {
  const store = createMemoryStore({ now: clock() });
  const result = store.add({ kind: "decision", text: "  Garder   le guard   actif ", priority: 3 });
  if (!result.added) throw new Error("ajout refusé: " + result.reason);
  assert.equal(result.added, true);
  assert.equal(result.entry.text, "Garder le guard actif");
  assert.equal(result.entry.priority, 3);
  assert.equal(store.size(), 1);
  assert.equal(store.list()[0]?.id, result.entry.id);
});

test("doublon insensible à la casse et aux espaces", () => {
  const store = createMemoryStore({ now: clock() });
  const first = store.add({ kind: "fact", text: "Typecheck non exécuté" });
  assert.equal(first.added, true);
  if (!first.added) throw new Error("ajout refusé");

  const second = store.add({ kind: "fact", text: "  typecheck NON exécuté  " });
  assert.equal(second.added, false);
  if (second.added) throw new Error("doublon accepté");
  if (second.reason !== "duplicate") throw new Error("raison inattendue: " + second.reason);
  assert.equal(second.existing.id, first.entry.id);
  assert.equal(store.size(), 1);
});

test("un texte vide ou un secret est refusé", () => {
  const store = createMemoryStore({ now: clock() });
  const empty = store.add({ kind: "fact", text: "   " });
  assert.equal(empty.added, false);
  if (empty.added) throw new Error("vide accepté");

  const secret = store.add({ kind: "fact", text: "api_key = abcdefgh12345678" });
  assert.equal(secret.added, false);
  if (secret.added) throw new Error("secret accepté");
  assert.equal(secret.reason, "secret");
  assert.equal(store.size(), 0);
  assert.equal(looksLikeSecret("-----BEGIN OPENSSH PRIVATE KEY-----"), true);
  assert.equal(looksLikeSecret("décision de prioriser le contenu"), false);
});

test("expiration : purge et exclusion du contexte", () => {
  const store = createMemoryStore({ now: clock() });
  const added = store.add({ kind: "task", text: "tâche temporaire", ttlMs: 100 });
  assert.equal(added.added, true);
  if (!added.added) throw new Error("ajout refusé");
  assert.equal(added.entry.expiresAt, added.entry.createdAt + 100);
  assert.equal(isExpired(added.entry, added.entry.createdAt + 99), false);
  assert.equal(isExpired(added.entry, added.entry.createdAt + 100), true);
  assert.equal(store.purgeExpired(added.entry.createdAt + 1_000), 1);
  assert.equal(store.size(), 0);

  const plan = planContext([added.entry], { maxChars: 1_000, now: added.entry.createdAt + 500 });
  assert.deepEqual(plan.selected, []);
});

test("éviction de la priorité la plus basse quand la capacité est atteinte", () => {
  const store = createMemoryStore({ now: clock(), maxEntries: 2 });
  const low = store.add({ kind: "fact", text: "détail oubliable", priority: 0 });
  const mid = store.add({ kind: "fact", text: "fait utile", priority: 1 });
  const high = store.add({ kind: "constraint", text: "ne pas élargir DEV_TOOLS", priority: 3 });
  assert.equal(low.added && mid.added && high.added, true);
  if (!high.added) throw new Error("ajout refusé");
  assert.equal(high.evicted.length, 1);
  assert.equal(high.evicted[0]?.text, "détail oubliable");
  assert.equal(store.size(), 2);
});

test("le budget de contexte respecte les caractères et signale la troncature", () => {
  const entries = [
    memory("aaaa", { priority: 2 }),
    memory("bbbbbb", { priority: 0 }),
    memory("cc", { priority: 3 }),
  ];
  const plan = planContext(entries, { maxChars: 6 });
  assert.deepEqual(plan.selected.map((entry) => entry.text), ["cc", "aaaa"]);
  assert.deepEqual(plan.dropped.map((entry) => entry.text), ["bbbbbb"]);
  assert.equal(plan.usedChars, 6);
  assert.equal(plan.truncated, true);
});

test("à priorité égale, la plus récente passe d'abord", () => {
  const entries = [
    memory("ancienne", { createdAt: 1 }),
    memory("récente", { createdAt: 2 }),
  ];
  const plan = planContext(entries, { maxChars: 100 });
  assert.deepEqual(plan.selected.map((entry) => entry.text), ["récente", "ancienne"]);
});

test("compactEntries déduplique et garde la meilleure priorité", () => {
  const entries = [
    memory("Même décision", { id: "a", priority: 1 }),
    memory("même décision", { id: "b", priority: 3 }),
    memory("expirée", { id: "c", expiresAt: 5 }),
  ];
  const compacted = compactEntries(entries, { maxEntries: 10, now: 10 });
  assert.equal(compacted.length, 1);
  assert.equal(compacted[0]?.id, "b");
});

test("compactEntries borne le nombre d'entrées", () => {
  const entries = [
    memory("un", { id: "1", priority: 1 }),
    memory("deux", { id: "2", priority: 2 }),
    memory("trois", { id: "3", priority: 3 }),
  ];
  const compacted = compactEntries(entries, { maxEntries: 2, now: 10 });
  assert.deepEqual(compacted.map((entry) => entry.id), ["3", "2"]);
});

test("suppression et instantané indépendant", () => {
  const store = createMemoryStore({ now: clock() });
  const added = store.add({ kind: "fact", text: "à retirer" });
  if (!added.added) throw new Error("ajout refusé");
  assert.equal(store.remove(added.entry.id), true);
  assert.equal(store.remove(added.entry.id), false);
  assert.equal(store.size(), 0);

  const again = store.add({ kind: "fact", text: "conservé" });
  if (!again.added) throw new Error("ajout refusé");
  const snapshot = store.snapshot();
  snapshot[0] = { ...snapshot[0], text: "modifié" };
  assert.equal(store.list()[0]?.text, "conservé");
});

test("formatage du contexte et normalisation", () => {
  const lines = formatContextLines([
    memory("contrainte A", { kind: "constraint" }),
    memory("fait B", { kind: "fact" }),
  ]);
  assert.deepEqual(lines, ["- (constraint) contrainte A", "- (fact) fait B"]);
  assert.equal(normalizeMemoryText("  a \n b  "), "a b");
});

test("une priorité hors bornes est ramenée dans [0, 3]", () => {
  const store = createMemoryStore({ now: clock() });
  const high = store.add({ kind: "decision", text: "haute", priority: 9 });
  const low = store.add({ kind: "decision", text: "basse", priority: -4 });
  if (!high.added || !low.added) throw new Error("ajout refusé");
  assert.equal(high.entry.priority, 3);
  assert.equal(low.entry.priority, 0);
});
