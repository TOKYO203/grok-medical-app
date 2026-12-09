import { test, expect } from "@playwright/test";

const SEED = {
  state: {
    profile: {
      displayName: "Test",
      onboarded: true,
      studyYear: 5,
      studyLevel: 5,
      goal: "edn",
      prioritySubjects: ["Cardiologie"],
    },
    streak: 3,
    lastActiveDay: "",
    daily: { key: "", answered: 2, xp: 0 },
    xp: 0,
    weeklyXp: 0,
  },
  version: 2,
};

test.describe("Dashboard", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((seed) => {
      // `todayKey()` (src/lib/utils.ts) est calculé en date LOCALE du navigateur.
      // Un `toISOString()` (UTC) ne correspond donc pas hors UTC et fait repartir
      // le compteur du jour à 0 : la clé doit être posée ici, côté navigateur.
      const now = new Date();
      const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      seed.state.daily.key = key;
      window.localStorage.clear();
      window.localStorage.setItem("optimus-v2", JSON.stringify(seed));
      // `10qcm` cible 10 questions : le test vérifie le couple affiché
      // « 2/10 ». Le préréglage `30min` cible 6 questions (DAILY_GOALS), ce qui
      // rendait l'assertion dépendante d'un mapping qui n'est pas son sujet.
      window.localStorage.setItem("optimus.dailyGoal", "10qcm");
    }, SEED);
    await page.goto("/");
    // Pas de waitForLoadState("networkidle") : l'app garde du réseau en cours
    // (sondes, préchargement) et l'événement n'arrive jamais en CI. Les
    // assertions ci-dessous portent déjà le temps d'attente (toBeVisible).
  });

  test("affiche la session du jour et la progression quotidienne", async ({ page }) => {
    const progress = page.getByRole("progressbar", { name: "Objectif quotidien" });
    await expect(progress).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("heading", { name: /bonjour/i })).toBeVisible();
    await expect(page.getByText("Session du jour")).toBeVisible();
  });

  test("affiche l'objectif du jour sur 10 questions", async ({ page }) => {
    const progress = page.getByRole("progressbar", { name: "Objectif quotidien" });
    await expect(progress).toBeVisible({ timeout: 20_000 });
    await expect(progress.getByText("2/10")).toBeVisible();
    await expect(progress.getByText("questions", { exact: true })).toBeVisible();
  });
});
