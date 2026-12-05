import { test, expect, type Page } from "@playwright/test";

type SeedOptions = {
  prioritySubjects?: string[];
  studyYear?: number;
  studyLevel?: number;
  progress?: Record<string, unknown>;
};

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate(),
  ).padStart(2, "0")}`;
}

function seed(options: SeedOptions = {}) {
  return {
    state: {
      profile: {
        displayName: "Test",
        onboarded: true,
        studyYear: options.studyYear ?? 5,
        studyLevel: options.studyLevel ?? 5,
        goal: "edn",
        prioritySubjects: options.prioritySubjects ?? ["Cardiologie"],
        tier: "free",
        optimusId: "OM-PARCOURS01",
        deviceId: "device-test",
        avatar: "stethoscope",
        cover: "indigo",
        faculty: "",
      },
      streak: 0,
      lastActiveDay: "",
      daily: { key: today(), answered: 0, xp: 0 },
      xp: 0,
      weeklyXp: 0,
      progress: options.progress ?? {},
    },
    version: 2,
  };
}

function stats(nextReview = Date.now() + 86_400_000) {
  return {
    correct: 1,
    wrong: 0,
    lastReview: Date.now(),
    nextReview,
    stability: 1,
    difficulty: 0.3,
    repetitions: 1,
    successes: 1,
    failures: 0,
  };
}

function completedDeck(questionIds: string[]) {
  return {
    seen: Object.fromEntries(questionIds.map((id) => [id, stats()])),
    completedLessons: [0, 1, 2, 3, 4],
  };
}

async function init(page: Page, options: SeedOptions = {}) {
  await page.addInitScript((data) => {
    window.localStorage.clear();
    window.localStorage.setItem("optimus-v2", JSON.stringify(data));
  }, seed(options));
}

const FREE_PROFILE: SeedOptions = {
  prioritySubjects: ["Anatomie"],
  studyYear: 1,
  studyLevel: 1,
};

const ANATOMIE_QUESTIONS = ["an-1", "an-2", "an-3", "an-4", "an-5", "an-6", "an-7", "an-8"];

/** Le catalogue distant arrive après l'hydratation : attendre le parcours réel. */
async function waitForParcours(page: Page) {
  await expect(page.locator("[data-recommended-plan]")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-primary-cta="true"]')).toBeVisible({ timeout: 60_000 });
}

test.describe("Parcours — compréhension immédiate", () => {
  test.beforeEach(async () => {
    test.setTimeout(120_000);
  });

  test("nouveau profil : parcours recommandé, position et prochaine étape visibles", async ({
    page,
  }) => {
    await init(page);
    await page.goto("/parcours", { waitUntil: "domcontentloaded" });

    await expect(
      page.locator("#main-content").getByRole("heading", { name: "Parcours", level: 1 }),
    ).toBeVisible({ timeout: 60_000 });

    await waitForParcours(page);
    const hero = page.locator("[data-recommended-plan]");
    await expect(hero).toContainText(/Parcours recommandé/i);
    await expect(page.locator("[data-recommendation-reasons]")).toContainText(/Cardiologie/);

    const currentStep = page.locator('[data-parcours-step][data-current="true"]');
    await expect(currentStep).toBeVisible({ timeout: 60_000 });
    await expect(currentStep).toContainText(/C'est ton étape actuelle/i);
    await expect(page.locator('[data-primary-cta="true"]')).toHaveText(/Commencer/);
    await expect(page.locator("[data-free-starter]")).toBeVisible();
    await expect(
      page.getByText(/Commence par le parcours gratuit|Commence par cette étape/),
    ).toBeVisible();
  });

  test("étape terminée : la coche reflète la progression réelle du store", async ({ page }) => {
    await init(page, {
      ...FREE_PROFILE,
      progress: { anatomie: completedDeck(ANATOMIE_QUESTIONS) },
    });
    await page.goto("/parcours", { waitUntil: "domcontentloaded" });
    await waitForParcours(page);

    const step = page.locator('[data-parcours-step="anatomie"]');
    await expect(step).toBeVisible({ timeout: 60_000 });
    await expect(step).toHaveAttribute("data-state", "done");
    await expect(step).toContainText("Terminée");

    await page.goto("/parcours/anatomie", { waitUntil: "domcontentloaded" });
    const lesson = page.locator("[data-lesson-state]").first();
    await expect(lesson).toBeVisible({ timeout: 60_000 });
    await expect(lesson).toHaveAttribute("data-lesson-state", "done");
    await expect(page.getByText("Terminée").first()).toBeVisible();
  });

  test("étape commencée : le CTA affiche « Reprendre »", async ({ page }) => {
    await init(page, {
      ...FREE_PROFILE,
      progress: {
        anatomie: { seen: { "an-1": stats() }, completedLessons: [0] },
      },
    });
    await page.goto("/parcours", { waitUntil: "domcontentloaded" });
    await waitForParcours(page);

    const step = page.locator('[data-parcours-step="anatomie"]');
    await expect(step).toBeVisible({ timeout: 60_000 });
    await expect(step).toHaveAttribute("data-state", "current");
    await expect(page.locator('[data-primary-cta="true"]')).toHaveText(/Reprendre/);

    await page.goto("/parcours/anatomie", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("link", { name: /reprendre/i }).first()).toBeVisible({
      timeout: 60_000,
    });
  });

  test("étape Premium : verrouillage explicite, démarrage gratuit et aperçu honnête", async ({
    page,
  }) => {
    await init(page);
    await page.goto("/parcours", { waitUntil: "domcontentloaded" });
    await waitForParcours(page);

    const locked = page.locator('[data-parcours-step="cardio-sca-l2"]');
    await expect(locked).toBeVisible({ timeout: 60_000 });
    await expect(locked).toHaveAttribute("data-state", "locked");
    await expect(locked).toContainText(/verrouillée/i);
    await expect(locked).toContainText(/essaie 3 questions/i);

    // Le CTA principal ne promet pas un contenu verrouillé : il démarre le
    // parcours gratuit réellement accessible.
    const freeStarter = page.locator("[data-free-starter]");
    await expect(freeStarter).toBeVisible();
    await expect(freeStarter).toContainText(/Démarrer gratuitement/);
    const primary = page.locator('[data-primary-cta="true"]');
    await expect(primary).toHaveText(/Commencer/);
    await expect(primary).toHaveAttribute("href", /\/learn\/anatomie/);

    // L'aperçu Premium reste une action secondaire, avec sa promesse de 3 questions.
    const preview = page.getByRole("link", { name: /essayer 3 questions/i }).first();
    await expect(preview).toHaveAttribute("href", /\/learn\/cardio-sca-l2/);
    await expect(preview).toHaveAttribute("href", /preview=true/);
    await preview.click();
    await expect(page).toHaveURL(/\/learn\/cardio-sca-l2/);
    await expect(page.locator("[data-preview-banner]")).toContainText(/3 questions/i);
  });

  test("le CTA principal ouvre la bonne étape", async ({ page }) => {
    await init(page, FREE_PROFILE);
    await page.goto("/parcours", { waitUntil: "domcontentloaded" });
    await waitForParcours(page);

    const primary = page.locator('[data-primary-cta="true"]');
    await expect(primary).toHaveText(/Commencer/);
    await expect(primary).toHaveAttribute("href", /\/learn\/anatomie/);
    await primary.click();
    await expect(page).toHaveURL(/\/learn\/anatomie/);
  });

  test("la bibliothèque et les autres spécialités restent accessibles", async ({ page }) => {
    await init(page);
    await page.goto("/parcours", { waitUntil: "domcontentloaded" });
    await waitForParcours(page);

    await expect(page.getByRole("link", { name: /bibliothèque complète/i })).toBeVisible({
      timeout: 60_000,
    });
    const specialties = page.locator("[data-explore-specialty]");
    expect(await specialties.count()).toBeGreaterThanOrEqual(2);

    const cardio = page.locator('[data-explore-specialty="cardio"]');
    await cardio.locator("summary").click();
    await expect(cardio.locator('[data-explore-plan="cardio:sca"]')).toBeVisible();

    await page.getByRole("link", { name: /bibliothèque complète/i }).click();
    await expect(page).toHaveURL(/\/bibliotheque/);
  });

  test("les objectifs de séance ne sont proposés que si leur action existe", async ({ page }) => {
    await init(page);
    await page.goto("/parcours", { waitUntil: "domcontentloaded" });
    await waitForParcours(page);

    // Le parcours recommandé est verrouillé, mais un démarrage gratuit existe :
    // l'objectif « étape en cours » porte donc sur ce démarrage réel.
    await expect(page.locator('[data-session-goal="current-step"]')).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.locator('[data-session-goal="case"]')).toBeVisible();
    await expect(page.locator('[data-session-goal="review"]')).toHaveCount(0);
  });

  test("un objectif accessible et une révision due sont proposés", async ({ page }) => {
    await init(page, {
      ...FREE_PROFILE,
      progress: {
        anatomie: { seen: { "an-1": stats(Date.now() - 60_000) }, completedLessons: [0] },
      },
    });
    await page.goto("/parcours", { waitUntil: "domcontentloaded" });
    await waitForParcours(page);

    await expect(page.locator('[data-session-goal="current-step"]')).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.locator('[data-session-goal="review"]')).toBeVisible();
    await expect(page.locator('[data-session-goal="case"]')).toBeVisible();
  });

  test("les objectifs cochés sont conservés et remis à zéro le lendemain", async ({ page }) => {
    await init(page);
    await page.goto("/parcours", { waitUntil: "domcontentloaded" });
    await waitForParcours(page);

    const checkbox = page.locator('[data-session-goal-checkbox="case"]');
    await expect(checkbox).toBeVisible({ timeout: 60_000 });
    await checkbox.check();
    await expect(checkbox).toBeChecked();

    const stored = await page.evaluate(() =>
      JSON.parse(window.localStorage.getItem("optimus.sessionGoals.v1") ?? "null"),
    );
    expect(stored.ids).toContain("case");
    expect(typeof stored.day).toBe("string");

    // Navigation cliente (pas de rechargement) : l'objectif est relu depuis l'appareil.
    await page.locator('a[href="/bibliotheque"]').first().click();
    await page.locator('a[href="/parcours"]').first().click();
    await expect(page.locator('[data-session-goal-checkbox="case"]')).toBeChecked();

    // Une entrée d'hier ne doit plus cocher l'objectif aujourd'hui.
    await page.evaluate(() =>
      window.localStorage.setItem(
        "optimus.sessionGoals.v1",
        JSON.stringify({ day: "2000-01-01", ids: ["case"] }),
      ),
    );
    await page.locator('a[href="/bibliotheque"]').first().click();
    await page.locator('a[href="/parcours"]').first().click();
    await expect(page.locator('[data-session-goal-checkbox="case"]')).not.toBeChecked();
  });

  test("clavier : l'exploration et le CTA principal sont utilisables", async ({ page }) => {
    await init(page);
    await page.goto("/parcours", { waitUntil: "domcontentloaded" });
    await waitForParcours(page);
    await expect(page.locator('[data-primary-cta="true"]')).toHaveAttribute(
      "href",
      /\/learn\//,
      { timeout: 60_000 },
    );

    const summary = page.locator('[data-explore-specialty="cardio"] summary');
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator('[data-explore-specialty="cardio"]')).toHaveAttribute("open", "");

    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "auto" }));
    const primary = page.locator('[data-primary-cta="true"]');
    await primary.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/learn\/anatomie/);
  });

  test("catalogue indisponible : erreur explicite puis relance réussie", async ({ page }) => {
    await init(page);
    let blocked = true;
    await page.route("**/data/decks.json", (route) => {
      if (blocked) return route.abort();
      return route.continue();
    });

    await page.goto("/parcours", { waitUntil: "domcontentloaded" });
    const errorState = page.locator('[data-catalog-state="error"]');
    await expect(errorState).toBeVisible({ timeout: 60_000 });
    await expect(errorState).toContainText(/Impossible de charger les parcours/i);

    blocked = false;
    await page.getByRole("button", { name: /réessayer/i }).click();
    await expect(page.locator("[data-recommended-plan]")).toBeVisible({ timeout: 60_000 });
  });

  test("petits écrans 320/360/390 px : aucun débordement horizontal", async ({ page }) => {
    await init(page, FREE_PROFILE);
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 780 });
      await page.goto("/parcours", { waitUntil: "domcontentloaded" });
      await expect(
        page.locator("#main-content").getByRole("heading", { name: "Parcours", level: 1 }),
      ).toBeVisible({ timeout: 60_000 });
      await waitForParcours(page);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, `débordement à ${width}px`).toBe(false);
    }
  });
});
