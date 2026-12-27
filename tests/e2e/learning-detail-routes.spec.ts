import { test, expect } from "@playwright/test";

/**
 * Smoke coverage for learning detail surfaces that were not represented in the
 * mobile journey or the existing parcours specs. These checks intentionally
 * verify route boot/rendering only; clinical correctness is covered by the
 * separate content and human-review processes.
 */
const LEARNING_DETAIL_ROUTES = [
  { path: "/pathologie/asthme", label: "pathology detail", ready: "#main-content" },
  {
    path: "/signes",
    label: "signs catalogue",
    // The book route intentionally uses Shell + a data marker, not Page's <main>.
    ready: "[data-signes-catalog='locked'], [data-signes-catalog='error'], [data-signes-catalog='empty'], [data-signes-view]",
  },
  { path: "/cas/CARDIO-FA-001", label: "clinical case detail", ready: "#main-content" },
  { path: "/examen", label: "mock exam", ready: "#main-content" },
] as const;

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
      optimusId: "OM-E2E-DETAIL",
      deviceId: "device-e2e-detail",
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

test.describe("Learning detail routes — smoke coverage", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((seed) => {
      const now = new Date();
      const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      seed.state.daily.key = day;
      window.localStorage.clear();
      window.localStorage.setItem("optimus-v2", JSON.stringify(seed));
    }, SEED);
  });

  for (const route of LEARNING_DETAIL_ROUTES) {
    test(`${route.label} renders without an application crash (${route.path})`, async ({
      page,
    }) => {
      const pageErrors: string[] = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));

      const response = await page.goto(route.path, {
        waitUntil: "domcontentloaded",
      });

      expect(response, `${route.path} should return a document response`).not.toBeNull();
      expect(response!.status(), `${route.path} HTTP status`).toBeLessThan(500);
      await expect(page.locator(route.ready).first()).toBeVisible({ timeout: 60_000 });
      await expect(page.getByText("Impossible d'afficher cet écran", { exact: false })).toHaveCount(0);
      expect(pageErrors, `${route.path} uncaught browser errors`).toEqual([]);
    });
  }
});
