import { test, expect } from "@playwright/test";

const SEED = {
  state: {
    profile: {
      displayName: "QA E2E",
      onboarded: true,
      studyYear: 5,
      studyLevel: 5,
      goal: "edn",
      prioritySubjects: ["Cardiologie"],
      tier: "free",
      optimusId: "OM-E2E-CASE",
      deviceId: "device-e2e-case",
      avatar: "stethoscope",
      cover: "indigo",
      faculty: "",
    },
    streak: 0,
    lastActiveDay: "",
    daily: { key: "", answered: 0, xp: 0 },
    xp: 0,
    weeklyXp: 0,
  },
  version: 2,
};

test("clinical case keeps its current step after a page reload", async ({ page }) => {
  await page.addInitScript((seed) => {
    // addInitScript runs again on reload: seed only the first document, never
    // erase the case session that the test is specifically verifying.
    if (window.localStorage.getItem("optimus-v2")) return;
    window.localStorage.setItem("optimus-v2", JSON.stringify(seed));
  }, SEED);

  await page.goto("/cas/CARDIO-FA-001", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#main-content").getByRole("heading", { name: "Cœur irrégulier" })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText("Motif", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Continuer", exact: true }).click();
  await expect(page.getByText("Examen", { exact: true })).toBeVisible();
  await page.waitForFunction(() => {
    const raw = window.localStorage.getItem("optimus-v2");
    if (!raw) return false;
    const persisted = JSON.parse(raw);
    return persisted.state?.caseSessions?.["CARDIO-FA-001"]?.cursor === 1;
  });

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByText("Examen", { exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText("Motif", { exact: true })).toHaveCount(0);
});
