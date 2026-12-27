import { test, expect } from "@playwright/test";

const VIEWPORTS = [
  { name: "320px", width: 320, height: 568 },
  { name: "360px", width: 360, height: 800 },
  { name: "390px", width: 390, height: 844 },
] as const;

const ROUTES = [
  { path: "/pathologie/asthme", label: "pathology detail", ready: "#main-content", heading: "Asthme" },
  {
    path: "/signes",
    label: "signs catalogue",
    ready: "[data-signes-catalog='locked'], [data-signes-catalog='error'], [data-signes-catalog='empty'], [data-signes-view]",
    heading: /Signes & Syndromes|Un sommaire, des fiches, des images\./,
  },
  { path: "/cas/CARDIO-FA-001", label: "clinical case detail", ready: "#main-content", heading: "Cœur irrégulier" },
  { path: "/examen", label: "mock exam", ready: "#main-content", heading: "Examen blanc" },
  { path: "/examen-clinique", label: "clinical examination course", ready: "#main-content", heading: "Examen clinique" },
] as const;

const SEED = {
  state: {
    profile: {
      displayName: "QA Mobile",
      onboarded: true,
      studyYear: 5,
      studyLevel: 5,
      goal: "edn",
      prioritySubjects: ["Cardiologie"],
      tier: "free",
      optimusId: "OM-E2E-MOBILE-DETAIL",
      deviceId: "device-e2e-mobile-detail",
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

test.describe("Mobile learning detail routes", () => {
  for (const viewport of VIEWPORTS) {
    for (const route of ROUTES) {
      test(`${route.label} renders at ${viewport.name} (${route.path})`, async ({ page }) => {
        const pageErrors: string[] = [];
        page.on("pageerror", (error) => pageErrors.push(error.message));
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.addInitScript((seed) => {
          const now = new Date();
          const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
          seed.state.daily.key = day;
          window.localStorage.clear();
          window.localStorage.setItem("optimus-v2", JSON.stringify(seed));
        }, SEED);

        const response = await page.goto(route.path, { waitUntil: "domcontentloaded" });
        expect(response, `${route.path} should return a document`).not.toBeNull();
        expect(response!.status(), `${route.path} HTTP status`).toBeLessThan(500);
        await expect(page.locator(route.ready).first()).toBeVisible({ timeout: 60_000 });
        await expect(
          page.getByRole("heading", { name: route.heading }).first(),
          `${route.path} should render its expected page heading`,
        ).toBeVisible();
        await expect(page.getByText("Impossible d'afficher cet écran", { exact: false })).toHaveCount(0);
        await page.waitForTimeout(100);

        const layout = await page.evaluate(() => {
          const root = document.documentElement;
          const navTargets = [
            ...document.querySelectorAll('nav[data-mobile-navigation="true"] a'),
          ].map((element) => {
            const rect = element.getBoundingClientRect();
            return { width: rect.width, height: rect.height };
          });
          return {
            scrollWidth: root.scrollWidth,
            clientWidth: root.clientWidth,
            undersizedNavTargets: navTargets.filter(
              (target) => target.width < 44 || target.height < 44,
            ).length,
          };
        });

        expect(layout.scrollWidth, `${route.path} horizontal overflow at ${viewport.width}px`).toBeLessThanOrEqual(
          layout.clientWidth + 1,
        );
        expect(
          layout.undersizedNavTargets,
          `${route.path} navigation targets below 44 CSS px at ${viewport.width}px`,
        ).toBe(0);
        expect(pageErrors, `${route.path} uncaught browser errors`).toEqual([]);
      });
    }
  }
});
