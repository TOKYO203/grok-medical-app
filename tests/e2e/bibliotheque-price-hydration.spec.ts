import { test, expect } from "@playwright/test";

const SEED = {
  state: {
    profile: {
      displayName: "QA Price Hydration",
      onboarded: true,
      studyYear: 5,
      studyLevel: 5,
      goal: "edn",
      prioritySubjects: ["Cardiologie"],
      tier: "free",
      optimusId: "OM-E2E-PRICE-HYDRATION",
      deviceId: "device-e2e-price-hydration",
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

test("Bibliothèque locked-deck price does not cause an SSR hydration mismatch", async ({ page }) => {
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /Hydration failed|server rendered text didn't match/i.test(message.text())) {
      browserErrors.push(message.text());
    }
  });

  await page.addInitScript((seed) => {
    const now = new Date();
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    seed.state.daily.key = day;
    window.localStorage.clear();
    window.localStorage.setItem("optimus-v2", JSON.stringify(seed));
  }, SEED);

  const response = await page.goto("/bibliotheque", { waitUntil: "domcontentloaded" });
  expect(response, "Bibliothèque should return a document").not.toBeNull();
  expect(response!.status()).toBeLessThan(500);
  await expect(page.getByRole("heading", { name: "Bibliothèque" }).first()).toBeVisible({
    timeout: 60_000,
  });
  await expect(
    page.locator(".optimus-type-badge").filter({ hasText: /Ar|€/ }).first(),
    "at least one locked deck should expose its price badge",
  ).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(150);
  expect(browserErrors, "Bibliothèque should hydrate without browser errors").toEqual([]);
});
