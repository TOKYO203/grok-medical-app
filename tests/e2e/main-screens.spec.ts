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
      tier: "free",
      optimusId: "OM-SCREENS01",
      deviceId: "device-test",
      avatar: "stethoscope",
      cover: "indigo",
      faculty: "",
    },
    streak: 3,
    lastActiveDay: "",
    daily: { key: new Date().toISOString().slice(0, 10), answered: 2, xp: 0 },
    xp: 0,
    weeklyXp: 0,
  },
  version: 2,
};

/**
 * Contrat d'interface : un écran = un seul CTA principal, repéré par
 * `data-primary-cta`. Les actions secondaires portent `data-secondary-action`.
 */
async function expectSinglePrimaryCta(
  page: import("@playwright/test").Page,
  name: RegExp,
  timeout = 10_000,
) {
  const primary = page.locator('[data-primary-cta="true"]');
  await expect(primary).toHaveCount(1, { timeout });
  await expect(primary).toBeVisible({ timeout });
  await expect(primary).toHaveAccessibleName(name);
}

test.describe("Écrans principaux — hiérarchie des actions", () => {
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    const page = await browser.newPage({ locale: "fr-FR" });
    for (const path of ["/", "/parcours", "/bibliotheque"]) {
      await page
        .goto(path, { waitUntil: "domcontentloaded", timeout: 120_000 })
        .catch(() => undefined);
      await page.waitForTimeout(750);
    }
    await page.close();
  });

  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript((seed) => {
      window.localStorage.clear();
      window.localStorage.setItem("optimus-v2", JSON.stringify(seed));
      window.localStorage.setItem("optimus.dailyGoal", "30min");
    }, SEED);
  });

  test("dashboard : un seul CTA principal et le plan de session en 3 étapes", async ({
    page,
  }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#main-content").getByRole("heading", { name: /bonjour/i })).toBeVisible({
      timeout: 60_000,
    });

    await expectSinglePrimaryCta(page, /commencer|continuer|explorer/i);

    // Depuis UX-01, les trois destinations ne sont plus un trio de cartes mais
    // un itinéraire ordonné (today-plan.tsx) : un titre et trois étapes.
    const plan = page.locator('[data-today-plan="true"]');
    await expect(plan).toBeVisible();
    await expect(plan.getByRole("heading", { name: "Votre session en 3 étapes" })).toBeVisible();
    for (const step of ["Réviser", "Combler une lacune", "Se tester"]) {
      await expect(plan.getByRole("heading", { name: step })).toBeVisible();
    }
    // Trois étapes ordonnées : la structure remplace l'ancien trio de cartes.
    await expect(plan.locator("ol > li")).toHaveCount(3);
  });

  test("parcours : un seul CTA principal, la suite premium est secondaire", async ({ page }) => {
    await page.goto("/parcours", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#main-content").getByRole("heading", { name: "Parcours", level: 1 })).toBeVisible({
      timeout: 60_000,
    });

    // Le catalogue distant arrive après l'hydratation : on laisse le parcours
    // recommandé se construire avant d'exiger son CTA unique.
    await expect(page.locator("[data-recommended-plan]")).toBeVisible({ timeout: 60_000 });
    await expectSinglePrimaryCta(page, /commencer|reprendre/i, 60_000);
    await expect(page.getByText(/apprendre pas à pas, puis réviser/i)).toBeVisible();
  });

  test("bibliothèque : un seul CTA principal vers le parcours", async ({ page }) => {
    await page.goto("/bibliotheque", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Bibliothèque", level: 1 })).toBeVisible({
      timeout: 60_000,
    });

    await expectSinglePrimaryCta(page, /commencer par mon parcours/i);
    await expect(page.getByLabel(/rechercher dans la bibliothèque/i)).toBeVisible();
  });

  test("mobile 360 px et desktop : pas de débordement sur les trois écrans", async ({ page }) => {
    for (const viewport of [
      { width: 360, height: 780 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(viewport);

      for (const [path, heading] of [
        ["/", /bonjour/i],
        ["/parcours", /^Parcours$/],
        ["/bibliotheque", /^Bibliothèque$/],
      ] as const) {
        await page.goto(path, { waitUntil: "domcontentloaded" });
        await expect(page.locator("#main-content").getByRole("heading", { name: heading, level: 1 })).toBeVisible({
          timeout: 60_000,
        });
        await expectSinglePrimaryCta(
          page,
          /commencer|continuer|explorer|reprendre/i,
          path === "/parcours" ? 60_000 : 10_000,
        );

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        expect(overflow, `${path} déborde à ${viewport.width}px`).toBe(false);
      }
    }
  });
});
