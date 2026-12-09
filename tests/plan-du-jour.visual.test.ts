/**
 * UX-01B — preuve visuelle authentifiée du « Plan du jour ».
 *
 * NATURE DU PROFIL UTILISÉ — à lire avant toute démonstration :
 * ce test crée un **profil de démonstration LOCAL** directement dans le
 * navigateur headless (Playwright, `localStorage` clé `optimus-v2`, plus
 * `optimus.dailyGoal`). Ce profil n'est **pas un compte réel** : aucun
 * utilisateur, aucun serveur d'authentification, aucun paiement, aucun secret
 * n'est utilisé. L'étiquette affichée est explicitement
 * « Profil de démonstration UX-01B ». Aucun accès réseau hors 127.0.0.1.
 *
 * Deux profils sont vérifiés sur le plan rendu par `/` :
 *  - A « compte neuf » : profil onboardé, aucune progression, objectif cible
 *    6 questions/jour → l'étape 1 doit annoncer « rien à réviser » et ne doit
 *    JAMAIS porter le badge « Fait » (régression UX-01B d'origine) ;
 *  - B « compte actif » : progression réelle simulée (3 cartes dues + 2 cartes
 *    révisées aujourd'hui, identifiants de questions réels lus depuis
 *    `src/content/data/decks.json`) → étape 1 marquée `aria-current="step"`
 *    avec un compteur de cartes dues > 0.
 *
 * Chaque rendu est contrôlé : 3 étapes, au moins 2 CTA, aucun débordement
 * horizontal (`scrollWidth <= innerWidth + 1`), aucune erreur `pageerror`.
 * Captures : `.dsh-medical-audit/ux-01b/{desktop-1280x900,mobile-390x844,
 * active-desktop}.png` (chemins absolus journalisés).
 *
 * EXÉCUTION (documentation équivalente au README de tests/ux/, cf. note finale) :
 *   1. démarrer le serveur de dev local (http://127.0.0.1:8080) ;
 *   2. lancer `medical_test_run ["tests/plan-du-jour.visual.test.ts"]` ;
 *   3. sans serveur OU si le bac à sable interdit de lancer un navigateur, le
 *      test est SKIP avec le message exact (pas d'échec trompeur) : c'est un
 *      test d'intégration visuelle, pas un test unitaire.
 *
 * NOTE DE LIVRAISON : le chemin prévu était `tests/ux/plan-du-jour.visual.test.ts`
 * (et un `tests/ux/README.md`). Le guard d'écriture de cet agent refuse de créer
 * un répertoire (« The target directory does not exist ») et n'autorise que les
 * extensions .ts/.tsx/.js/.jsx/.mjs/.cjs/.json — un `.md` est refusé
 * (« Only .ts, .tsx, …, .json files may be written »). Ce fichier porte donc à
 * la fois le test et la documentation ; à replacer sous tests/ux/ une fois le
 * répertoire créé par un outil autorisé à le faire.
 */
import assert from "node:assert/strict";
import { mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { chromium, type Browser, type BrowserContext, type Page } from "playwright";

const BASE_URL = "http://127.0.0.1:8080";
const PLAN_SELECTOR = '[data-today-plan="true"]';
const STEP_SELECTOR = `${PLAN_SELECTOR} > ol > li`;
const OUT_DIR = fileURLToPath(new URL("../.dsh-medical-audit/ux-01b/", import.meta.url));
const SOURCE_DECKS = new URL("../src/content/data/decks.json", import.meta.url);

/** Miroir de `OPTIMUS_PERSIST_VERSION` (src/state/persist-migrations.ts). */
const PERSIST_VERSION = 5;
const PERSIST_KEY = "optimus-v2";
/**
 * Objectif quotidien. La clé `optimus.dailyGoal` stocke un identifiant
 * `DAILY_GOALS` (src/data/onboarding.ts) : `"30min"` est celui dont la cible
 * vaut **6** questions par jour. Une valeur brute `"6"` serait ignorée par
 * `useDailyGoal` (retombée sur la cible par défaut, 10) : c'est la cible
 * réellement rendue (6) que ce test vérifie, pas la chaîne stockée.
 */
const DAILY_GOAL_ID = "30min";
const DAILY_GOAL_TARGET = 6;
/** Étiquette explicite : ce profil est une démonstration locale, pas un compte. */
const DEMO_PROFILE_NAME = "Profil de démonstration UX-01B";
const DEMO_OPTIMUS_ID = "OM-UX01B";
const DEMO_DEVICE_ID = "ux01b-demo-device";
const STEP_LABEL_NOW = /Maintenant|En cours/i;
const REVIEW_DUE_LABEL = /(\d+)\s+cartes?\s+dues?/i;
const REVIEW_NONE_DUE_LABEL = /Rien à réviser|Aucune révision due/i;
const PLAN_TIMEOUT = 30_000;

type SeedDeck = {
  id?: unknown;
  status?: unknown;
  imported?: unknown;
  access_policy?: { tier?: unknown } | null;
  questions?: Array<{ id?: unknown }> | null;
};

/** `todayKey` de src/lib/utils.ts (jour LOCAL, pas UTC). */
function todayKey(ts = Date.now()): string {
  const date = new Date(ts);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function startOfLocalDay(now: number): number {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

async function probeDevServer(): Promise<{ ok: boolean; detail: string }> {
  try {
    const response = await fetch(`${BASE_URL}/`, { signal: AbortSignal.timeout(5_000) });
    return { ok: response.status < 500, detail: `HTTP ${response.status}` };
  } catch (error) {
    return { ok: false, detail: error instanceof Error ? error.message : String(error) };
  }
}

function baseSeed(displayName: string) {
  return {
    state: {
      profile: {
        displayName,
        optimusId: DEMO_OPTIMUS_ID,
        deviceId: DEMO_DEVICE_ID,
        tier: "free",
        studyYear: 5,
        studyLevel: 5,
        country: "Madagascar",
        faculty: "",
        goal: "edn",
        prioritySubjects: ["Cardiologie"],
        avatar: "stethoscope",
        avatarDataUrl: null,
        cover: "hautes-terres",
        coverDataUrl: null,
        onboarded: true,
      },
      xp: 0,
      streak: 0,
      lastActiveDay: "",
      weeklyXp: 0,
      weeklyKey: "",
      daily: { key: todayKey(), answered: 0, xp: 0 },
      progress: {} as Record<string, unknown>,
      importedDecks: [],
      entitlements: [],
      licenseReceipts: [],
      badges: [],
      casesCompleted: [],
      diagnosticsCompleted: [],
      caseSessions: {},
      caseHypotheses: [],
      reviewsSucceeded: 0,
      studyMs: 0,
      syncQueue: [],
      contacts: [],
      purchases: [],
      premiumTrial: null,
      locale: "fr",
    },
    version: PERSIST_VERSION,
  };
}

/**
 * Premier deck gratuit avec assez de questions, lu depuis la SOURCE DE VÉRITÉ
 * (`src/content/data/decks.json`, celle dont dérive le catalogue servi). Aucun
 * identifiant de question n'est inventé : ceux seedés existent réellement.
 */
async function loadFreeDeckWithQuestions(minQuestions: number) {
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(SOURCE_DECKS, "utf8"));
  } catch (error) {
    console.log(
      "[UX-01B] deck source illisible, repli sur l'index public /data/decks.json :",
      error instanceof Error ? error.message : String(error),
    );
    raw = await fetch(`${BASE_URL}/data/decks.json`).then((response) => response.json());
  }
  const decks = (Array.isArray(raw) ? raw : []) as SeedDeck[];
  const candidates = decks
    .filter((deck) => typeof deck.id === "string")
    .filter((deck) => deck.access_policy?.tier === "free")
    .filter((deck) => deck.status !== "draft" && deck.status !== "deprecated")
    .filter((deck) => deck.imported !== true)
    .map((deck) => ({
      deckId: deck.id as string,
      questionIds: (deck.questions ?? [])
        .map((question) => question.id)
        .filter((id): id is string => typeof id === "string"),
    }))
    .filter((deck) => deck.questionIds.length >= minQuestions)
    .sort(
      (a, b) => b.questionIds.length - a.questionIds.length || a.deckId.localeCompare(b.deckId),
    );

  assert.ok(
    candidates.length > 0,
    `aucun deck gratuit avec au moins ${minQuestions} questions dans src/content/data/decks.json`,
  );
  return candidates[0];
}

function reviewStats(overrides: Record<string, number>) {
  return {
    correct: 0,
    wrong: 0,
    lastReview: 0,
    nextReview: 0,
    stability: 0.4,
    difficulty: 0.3,
    repetitions: 0,
    successes: 0,
    failures: 0,
    ...overrides,
  };
}

/** Profil B — progression réelle simulée : 3 cartes dues + 2 révisées aujourd'hui. */
function activeProgress(
  deckId: string,
  questionIds: string[],
  now: number,
): { progress: Record<string, unknown>; dueCount: number; reviewedToday: number } {
  const todayStart = startOfLocalDay(now);
  const yesterdayEvening = todayStart - 4 * 3_600_000; // 20 h la veille
  const thisMorning = todayStart + 9 * 3_600_000; // 9 h aujourd'hui
  const seen: Record<string, unknown> = {};

  for (const id of questionIds.slice(0, 3)) {
    // Échéance dépassée + plus d'erreurs que de réussites → `isReviewDue` vrai.
    seen[id] = reviewStats({
      correct: 1,
      wrong: 2,
      lastReview: yesterdayEvening,
      nextReview: now - 3 * 3_600_000,
      stability: 0.9,
      difficulty: 0.5,
      repetitions: 3,
      successes: 1,
      failures: 2,
    });
  }
  for (const id of questionIds.slice(3, 5)) {
    // Révisées ce matin, prochaine échéance future → ni dues, ni « Fait ».
    seen[id] = reviewStats({
      correct: 2,
      wrong: 0,
      lastReview: thisMorning,
      nextReview: now + 2 * 86_400_000,
      stability: 2.4,
      difficulty: 0.25,
      repetitions: 2,
      successes: 2,
      failures: 0,
    });
  }

  return {
    progress: { [deckId]: { seen, completedLessons: [] } },
    dueCount: 3,
    reviewedToday: 2,
  };
}

/**
 * Démarre un vrai Chromium headless. Toute erreur de démarrage est remontée
 * telle quelle : c'est un problème d'environnement (binaire absent, spawn
 * bloqué par le bac à sable), pas une régression du Plan du jour — l'appelant
 * transforme ce cas en SKIP explicite plutôt qu'en faux échec produit.
 */
async function launchBrowser(): Promise<{ browser: Browser; mode: string }> {
  const attempts: Array<{ mode: string; channel?: "chrome" }> = [
    { mode: 'chrome (channel "chrome")', channel: "chrome" },
    { mode: "chromium embarqué (Playwright)" },
  ];
  const failures: string[] = [];
  for (const attempt of attempts) {
    try {
      const browser = await chromium.launch({ headless: true, channel: attempt.channel });
      console.log(`[UX-01B] navigateur : ${attempt.mode}`);
      return { browser, mode: attempt.mode };
    } catch (error) {
      failures.push(`${attempt.mode} → ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  throw new Error(`aucun navigateur Playwright n'a démarré : ${failures.join(" | ")}`);
}

async function seedContext(context: BrowserContext, seed: unknown, goalId: string): Promise<void> {
  await context.addInitScript(
    ({ storageKey, persistValue, goalStorageKey, goalValue }) => {
      try {
        window.localStorage.setItem(storageKey, persistValue);
        window.localStorage.setItem(goalStorageKey, goalValue);
      } catch {
        /* stockage indisponible : les assertions échoueront explicitement */
      }
    },
    {
      storageKey: PERSIST_KEY,
      persistValue: JSON.stringify(seed),
      goalStorageKey: "optimus.dailyGoal",
      goalValue: goalId,
    },
  );
}

async function readStepTexts(page: Page): Promise<string[]> {
  return page.$$eval(STEP_SELECTOR, (nodes) =>
    nodes.map((node) => (node.textContent ?? "").replace(/\s+/g, " ").trim()),
  );
}

async function waitForPlan(page: Page, context: string): Promise<void> {
  try {
    await page.waitForSelector(PLAN_SELECTOR, { timeout: PLAN_TIMEOUT });
    await page.waitForFunction(
      (selectors) => {
        const steps = document.querySelectorAll(selectors.steps);
        if (steps.length !== 3) return false;
        const progress = document.querySelector('[role="progressbar"]');
        return Boolean(progress?.getAttribute("aria-valuemax"));
      },
      { steps: STEP_SELECTOR },
      { timeout: PLAN_TIMEOUT },
    );
  } catch {
    const body = (await page.textContent("body")) ?? "";
    assert.fail(
      `${context} : le Plan du jour (3 étapes + compteur d'objectif) n'est pas rendu — ` +
        `texte observé : ${JSON.stringify(body.replace(/\s+/g, " ").slice(0, 400))}`,
    );
  }
}

async function waitForStep1(page: Page, matcher: RegExp, context: string): Promise<string> {
  try {
    await page.waitForFunction(
      ({ selectors, source, flags }) => {
        const step = document.querySelector(selectors);
        if (!step) return false;
        return new RegExp(source, flags).test(step.textContent ?? "");
      },
      { selectors: `${STEP_SELECTOR}:first-child`, source: matcher.source, flags: matcher.flags },
      { timeout: PLAN_TIMEOUT },
    );
  } catch {
    const texts = await readStepTexts(page);
    assert.fail(
      `${context} : étape 1 sans le texte attendu ${matcher} — texte observé : ` +
        `${JSON.stringify(texts[0] ?? null)}`,
    );
  }
  const texts = await readStepTexts(page);
  return texts[0] ?? "";
}

async function assertNoHorizontalOverflow(page: Page, context: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth + 1,
    `${context} : débordement horizontal — scrollWidth ${metrics.scrollWidth} > innerWidth ${metrics.innerWidth}`,
  );
  console.log(
    `[UX-01B] ${context} : scrollWidth ${metrics.scrollWidth} / innerWidth ${metrics.innerWidth}`,
  );
}

async function capture(page: Page, fileName: string, context: string): Promise<string> {
  const file = path.join(OUT_DIR, fileName);
  await page.screenshot({ path: file, fullPage: true });
  const info = await stat(file);
  console.log(
    `[UX-01B] capture ${context} : ${file} (${info.size} octets, ${Math.round(info.size / 1024)} Ko)`,
  );
  return file;
}

const server = await probeDevServer();
console.log(`[UX-01B] sonde ${BASE_URL} : ${server.ok ? "OK" : "INJOIGNABLE"} (${server.detail})`);

/**
 * Pré-vol : le serveur doit répondre ET un Chromium doit pouvoir démarrer.
 * Les deux sont des prérequis d'environnement ; sans eux le test est SKIP avec
 * le message exact, jamais un échec qui accuserait l'application à tort.
 */
let session: { browser: Browser; mode: string } | null = null;
let skipReason: string | false = false;
if (!server.ok) {
  skipReason = `serveur de dev absent sur ${BASE_URL} (${server.detail}) — lancez « npm run dev », puis relancez ce test`;
} else {
  try {
    session = await launchBrowser();
  } catch (error) {
    skipReason = `navigateur indisponible dans cet environnement : ${
      error instanceof Error ? error.message : String(error)
    }`;
  }
}
if (skipReason) {
  console.log(`[UX-01B] SKIP : ${skipReason}`);
}

test("Plan du jour — preuve visuelle 1280×900 et 390×844 (profils démo A/B)", { skip: skipReason }, async () => {
  assert.ok(session, "pré-vol navigateur manquant malgré un test non ignoré");
  const { browser, mode } = session;
  const now = Date.now();
  await mkdir(OUT_DIR, { recursive: true });

  const captured: string[] = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      locale: "fr-FR",
    });
    await seedContext(context, baseSeed(DEMO_PROFILE_NAME), DAILY_GOAL_ID);
    const page = await context.newPage();

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });

    // ── Profil A — « compte neuf », aucune progression ─────────────────────
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await waitForPlan(page, "Profil A (compte neuf, 1280×900)");

    const stepsA = await readStepTexts(page);
    assert.equal(stepsA.length, 3, `le plan doit afficher 3 étapes, observé ${stepsA.length}`);
    const step1A = await waitForStep1(page, REVIEW_NONE_DUE_LABEL, "Profil A (compte neuf)");
    assert.doesNotMatch(
      step1A,
      /\bFait\b/,
      `Profil A : aucun badge « Fait » ne doit apparaître sur l'étape 1 — observé : ${step1A}`,
    );
    assert.match(step1A, REVIEW_NONE_DUE_LABEL, "Profil A : état « rien à réviser » attendu");
    const step3A = stepsA[2] ?? "";
    assert.match(
      step3A,
      new RegExp(`0\\s*/\\s*${DAILY_GOAL_TARGET}`),
      `Profil A : objectif quotidien ${DAILY_GOAL_TARGET} attendu — observé : ${step3A}`,
    );

    const goalA = await page.evaluate(() => {
      const progress = document.querySelector('[role="progressbar"]');
      return {
        label: progress?.getAttribute("aria-label") ?? null,
        max: progress?.getAttribute("aria-valuemax") ?? null,
        text: (progress?.textContent ?? "").replace(/\s+/g, " ").trim(),
      };
    });
    assert.equal(
      goalA.max,
      String(DAILY_GOAL_TARGET),
      `Profil A : aria-valuemax doit valoir ${DAILY_GOAL_TARGET} — observé : ${JSON.stringify(goalA)}`,
    );
    assert.match(
      goalA.text,
      new RegExp(`^0\\s*/\\s*${DAILY_GOAL_TARGET}`),
      `Profil A : compteur 0/${DAILY_GOAL_TARGET} attendu — observé : ${goalA.text}`,
    );
    console.log(`[UX-01B] Profil A — étape 1 : ${step1A}`);
    console.log(`[UX-01B] Profil A — compteur objectif : ${goalA.label} (${goalA.text})`);

    const linksA = await page.$$eval(`${PLAN_SELECTOR} a[href]`, (nodes) =>
      nodes.map((node) => (node.textContent ?? "").trim()),
    );
    assert.ok(
      linksA.length >= 2,
      `Profil A : au moins 2 CTA attendus dans le plan — observé ${linksA.length} : ${JSON.stringify(linksA)}`,
    );
    console.log(`[UX-01B] Profil A — CTA visibles (${linksA.length}) : ${linksA.join(" | ")}`);
    await assertNoHorizontalOverflow(page, "Profil A 1280×900");
    captured.push(await capture(page, "desktop-1280x900.png", "Profil A 1280×900"));

    // Rechargement réel en viewport mobile (même contexte, même seed).
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForPlan(page, "Profil A (mobile 390×844)");
    await waitForStep1(page, REVIEW_NONE_DUE_LABEL, "Profil A (mobile 390×844)");
    await assertNoHorizontalOverflow(page, "Profil A 390×844");
    captured.push(await capture(page, "mobile-390x844.png", "Profil A 390×844"));

    assert.deepEqual(
      pageErrors,
      [],
      `Profil A : erreurs de page (uncaught) détectées : ${JSON.stringify(pageErrors)}`,
    );
    console.log(
      `[UX-01B] Profil A — pageerror : ${pageErrors.length}, console.error observés : ${consoleErrors.length}`,
    );
    await context.close();

    // ── Profil B — « compte actif », progression réelle simulée ────────────
    const deck = await loadFreeDeckWithQuestions(5);
    const active = activeProgress(deck.deckId, deck.questionIds, now);
    const seedB = baseSeed(DEMO_PROFILE_NAME);
    seedB.state.progress = active.progress;
    seedB.state.daily = { key: todayKey(now), answered: 2, xp: 40 };
    seedB.state.xp = 120;
    seedB.state.streak = 3;
    seedB.state.lastActiveDay = todayKey(now);

    const contextB = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      locale: "fr-FR",
    });
    await seedContext(contextB, seedB, DAILY_GOAL_ID);
    const pageB = await contextB.newPage();
    const pageErrorsB: string[] = [];
    pageB.on("pageerror", (error) => pageErrorsB.push(error.message));

    console.log(
      `[UX-01B] Profil B — deck « ${deck.deckId} », ${active.dueCount} cartes dues, ` +
        `${active.reviewedToday} révisées aujourd'hui (source : src/content/data/decks.json)`,
    );
    await pageB.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await waitForPlan(pageB, "Profil B (compte actif)");

    const stepsB = await readStepTexts(pageB);
    assert.equal(stepsB.length, 3, `Profil B : 3 étapes attendues, observé ${stepsB.length}`);
    const step1B = await waitForStep1(pageB, REVIEW_DUE_LABEL, "Profil B (compte actif)");
    const dueMatch = step1B.match(REVIEW_DUE_LABEL);
    const dueObserved = dueMatch ? Number(dueMatch[1]) : 0;
    assert.ok(
      dueObserved > 0,
      `Profil B : compteur de cartes dues > 0 attendu — observé : ${step1B}`,
    );
    assert.equal(
      dueObserved,
      active.dueCount,
      `Profil B : ${active.dueCount} cartes dues seedées attendues — observé : ${step1B}`,
    );

    const step1IsCurrent = await pageB.$eval(
      `${STEP_SELECTOR}:first-child`,
      (node) => node.getAttribute("aria-current") === "step",
    );
    assert.ok(
      step1IsCurrent,
      `Profil B : l'étape 1 doit être l'étape en cours (aria-current="step") — observé : ${step1B}`,
    );
    assert.match(
      step1B,
      STEP_LABEL_NOW,
      `Profil B : pastille d'étape en cours attendue — observé : ${step1B}`,
    );
    console.log(`[UX-01B] Profil B — étape 1 : ${step1B}`);

    const linksB = await pageB.$$eval(`${PLAN_SELECTOR} a[href]`, (nodes) =>
      nodes.map((node) => (node.textContent ?? "").trim()),
    );
    assert.ok(
      linksB.length >= 2,
      `Profil B : au moins 2 CTA attendus — observé ${linksB.length} : ${JSON.stringify(linksB)}`,
    );
    console.log(`[UX-01B] Profil B — CTA visibles (${linksB.length}) : ${linksB.join(" | ")}`);

    const goalB = await pageB.$eval('[role="progressbar"]', (node) => ({
      label: node.getAttribute("aria-label"),
      max: node.getAttribute("aria-valuemax"),
      text: (node.textContent ?? "").replace(/\s+/g, " ").trim(),
    }));
    assert.equal(
      goalB.max,
      String(DAILY_GOAL_TARGET),
      `Profil B : aria-valuemax doit valoir ${DAILY_GOAL_TARGET} — observé : ${JSON.stringify(goalB)}`,
    );
    console.log(`[UX-01B] Profil B — compteur objectif : ${goalB.label} (${goalB.text})`);

    await assertNoHorizontalOverflow(pageB, "Profil B 1280×900");
    captured.push(await capture(pageB, "active-desktop.png", "Profil B 1280×900"));

    assert.deepEqual(
      pageErrorsB,
      [],
      `Profil B : erreurs de page (uncaught) détectées : ${JSON.stringify(pageErrorsB)}`,
    );
    await contextB.close();

    console.log(`[UX-01B] navigateur utilisé : ${mode} — captures : ${captured.join(", ")}`);
  } finally {
    await browser.close();
  }
});
