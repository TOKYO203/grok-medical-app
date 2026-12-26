import { test, expect, type Page } from "@playwright/test";

const SEED = {
  state: {
    profile: {
      displayName: "QA Recovery",
      onboarded: true,
      studyYear: 5,
      studyLevel: 5,
      goal: "edn",
      prioritySubjects: ["Cardiologie"],
      tier: "free",
      optimusId: "OM-E2E-RECOVERY",
      deviceId: "device-e2e-recovery",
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

async function seedProfile(page: Page) {
  await page.addInitScript((seed: typeof SEED) => {
    const now = new Date();
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    seed.state.daily.key = day;
    window.localStorage.clear();
    window.localStorage.setItem("optimus-v2", JSON.stringify(seed));
    // Jeton de test à expiration future : le serveur est mocké dans le test,
    // mais le client doit suivre le vrai contrat fetchWithAuth.
    const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))
      .replace(/\\+/g, "-")
      .replace(/\\//g, "_")
      .replace(/=+$/, "");
    window.localStorage.setItem("optimus_session", `header.${payload}.signature`);
  }, SEED);
}

test("Bibliothèque recovers after transient static-catalogue failures", async ({ page }) => {
  const failed = new Set<string>();
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route("**/data/*.json", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (
      ["/data/decks.json", "/data/cases.json", "/data/diagnostics.json"].includes(pathname) &&
      !failed.has(pathname)
    ) {
      failed.add(pathname);
      await route.fulfill({ status: 503, contentType: "text/plain", body: "temporary upstream failure" });
      return;
    }
    await route.continue();
  });
  await seedProfile(page);

  const response = await page.goto("/bibliotheque", { waitUntil: "domcontentloaded" });
  expect(response, "Bibliothèque should return a document").not.toBeNull();
  expect(response!.status()).toBeLessThan(500);
  await expect(page.locator('[data-catalog-state="error"]')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Bibliothèque indisponible")).toBeVisible();

  await page.getByRole("button", { name: "Réessayer", exact: true }).click();
  await expect(page.locator('[data-catalog-state="error"]')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.locator('main section[aria-busy="false"]').first()).toBeVisible({ timeout: 60_000 });
  expect(failed.size, "the first attempt should fail each public catalogue once").toBe(3);
  expect(pageErrors, "retry should not produce uncaught browser errors").toEqual([]);
});

test("Signes catalogue recovers after a transient protected-catalogue failure", async ({ page }) => {
  let attempts = 0;
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route("**/content/signes/_catalog.json", async (route) => {
    attempts += 1;
    if (attempts === 1) {
      await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "temporary" }) });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        schemaVersion: 1,
        items: [
          {
            id: "brugada",
            category: "syndrome",
            disease: "Syndrome QA",
            clinicalCase: "Cas de test sans donnée médicale réelle.",
            question: "Question de test ?",
            signs: ["Signe QA"],
            options: ["Option A", "Option B"],
            correctIndex: 0,
          },
        ],
      }),
    });
  });
  await seedProfile(page);

  const response = await page.goto("/signes", { waitUntil: "domcontentloaded" });
  expect(response, "Signes should return a document").not.toBeNull();
  expect(response!.status()).toBeLessThan(500);
  await expect(page.locator('[data-signes-catalog="error"]')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Le livre n'a pas pu être chargé")).toBeVisible();

  await page.getByRole("button", { name: "Réessayer", exact: true }).click();
  await expect(page.locator("[data-signes-view]")).toBeVisible({ timeout: 60_000 });
  expect(attempts).toBe(2);
  expect(pageErrors, "retry should not produce uncaught browser errors").toEqual([]);
});
