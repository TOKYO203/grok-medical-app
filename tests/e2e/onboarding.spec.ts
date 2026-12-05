import { test, expect } from "@playwright/test";

test.describe("Onboarding", () => {
  /**
   * Vite compile les routes à la demande : sans préchauffage, le premier
   * scénario peut rester sur le squelette de chargement (ou déclencher une
   * optimisation de dépendances) plus longtemps que le délai d'attente.
   * On visite donc une fois chaque route cible avant les tests.
   */
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    const page = await browser.newPage({ locale: "fr-FR" });
    for (const path of [
      "/",
      "/revue?mode=today",
      "/cas/CARDIO-IC-001",
      "/demarche/DX-THORAX-001",
    ]) {
      await page
        .goto(path, { waitUntil: "domcontentloaded", timeout: 120_000 })
        .catch(() => undefined);
      await page.waitForTimeout(750);
    }
    await page.close();
  });

  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => {
      if (!window.sessionStorage.getItem("__e2e_inited")) {
        window.localStorage.clear();
        window.sessionStorage.setItem("__e2e_inited", "1");
      }
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });
  });

  test("nouvel utilisateur : 3 écrans maximum puis ouverture d'une session avec des questions", async ({
    page,
  }) => {
    // Étape 1 — Bienvenue
    await expect(
      page.getByRole("heading", { name: /bienvenue sur optimus/i }),
    ).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/étape 1 sur 3/i)).toBeVisible();
    await page.getByRole("button", { name: /commencer ma première session/i }).click();

    // Étape 2 — Niveau, objectif et matières fusionnés
    await expect(page.getByText(/étape 2 sur 3/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: /où en es-tu/i })).toBeVisible();

    const l12 = page.getByRole("radio", { name: /l1–l2/i });
    const l34 = page.getByRole("radio", { name: /l3–l4/i });
    const l56 = page.getByRole("radio", { name: /l5–6/i });
    const interne = page.getByRole("radio", { name: /interne/i });
    await expect(l12).toBeVisible();
    await expect(l34).toBeVisible();
    await expect(l56).toBeVisible();
    await expect(interne).toBeVisible();

    // Sélectionner L3–L4 sélectionne automatiquement 3 matières adaptées
    await l34.click();
    await expect(l34).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("button", { name: "Sémiologie" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("button", { name: "Pharmacologie" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("button", { name: "Infectiologie" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Retirer une suggestion puis revenir à L5–6
    await page.getByRole("button", { name: "Pharmacologie" }).click();
    await expect(page.getByRole("button", { name: "Pharmacologie" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await l56.click();
    await page.getByRole("button", { name: /continuer/i }).click();

    // Étape 3 — Première activité (pas de rythme quotidien demandé)
    await expect(page.getByText(/étape 3 sur 3/i)).toBeVisible();
    await expect(page.getByText(/ton rythme quotidien/i)).toHaveCount(0);
    await expect(page.getByText(/questions pour l5 — cardiologie/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /explorer la bibliothèque/i })).toBeVisible();

    await page.getByRole("button", { name: /commencer ma première session/i }).click();

    // Fin de l'onboarding : session du jour ouverte avec des questions
    await expect(page).toHaveURL(/\/revue\?mode=today/);
    await expect(page.getByRole("heading", { name: /session du jour/i })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/1\s*\/\s*\d+/)).toBeVisible({ timeout: 15_000 });

    // Brouillon nettoyé
    const draft = await page.evaluate(() => window.localStorage.getItem("optimus.onboardingDraft"));
    expect(draft).toBeNull();
  });

  test("pas de nom : passage possible via Passer pour commencer", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: /bienvenue sur optimus/i }),
    ).toBeVisible({ timeout: 60_000 });

    await page.getByRole("button", { name: /passer pour commencer/i }).click();
    await expect(page.getByRole("heading", { name: /bonjour/i })).toBeVisible({ timeout: 60_000 });

    const stored = await page.evaluate(() => {
      const raw = window.localStorage.getItem("optimus-v2");
      return raw ? JSON.parse(raw) : null;
    });
    expect(stored?.state?.profile?.onboarded).toBe(true);
    expect(stored?.state?.profile?.studyYear).toBe(5);
    expect(stored?.state?.profile?.goal).toBe("edn");
    expect(stored?.state?.profile?.prioritySubjects).toContain("Cardiologie");
  });

  test("rechargement pendant l'étape 2 : reprise du brouillon", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: /bienvenue sur optimus/i }),
    ).toBeVisible({ timeout: 60_000 });
    await page.getByLabel(/comment on t'appelle/i).fill("Aina");
    await page.getByRole("button", { name: /commencer ma première session/i }).click();

    await expect(page.getByText(/étape 2 sur 3/i)).toBeVisible();
    await page.getByRole("radio", { name: /interne/i }).click();
    await expect(page.getByRole("radio", { name: /interne/i })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    await page.reload();

    await expect(page.getByText(/étape 2 sur 3/i)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("radio", { name: /interne/i })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  test("aucun contenu disponible : redirection vers une activité gratuite", async ({ page }) => {
    await page.route("**/data/decks.json", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "[]",
      }),
    );
    await page.route("**/content/decks/_catalog.json", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: [] }),
      }),
    );

    await expect(
      page.getByRole("heading", { name: /bienvenue sur optimus/i }),
    ).toBeVisible({ timeout: 60_000 });
    await page.getByRole("button", { name: /commencer ma première session/i }).click();
    await page.getByRole("button", { name: /continuer/i }).click();

    await expect(page.getByText(/activité gratuite pour/i)).toBeVisible();
    await page.getByRole("button", { name: /commencer ma première session/i }).click();

    await expect(page).toHaveURL(/\/(demarche|cas)/);
    await expect(page.locator("#main-content")).toBeVisible();
  });

  test("utilisateur ayant déjà terminé : aucun onboarding affiché", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: /bienvenue sur optimus/i }),
    ).toBeVisible({ timeout: 60_000 });
    // Injecté AVANT le code de l'app (addInitScript) : une écriture depuis
    // l'onglet courant serait écrasée par le dernier persist du store.
    await page.addInitScript(() => {
      window.localStorage.setItem(
        "optimus-v2",
        JSON.stringify({
          state: {
            profile: {
              displayName: "Fetra",
              studyYear: 5,
              studyLevel: 5,
              goal: "edn",
              prioritySubjects: ["Cardiologie"],
              onboarded: true,
              tier: "free",
              optimusId: "OM-TEST1234",
              deviceId: "device-test",
              avatar: "stethoscope",
              cover: "indigo",
              faculty: "",
            },
          },
          version: 5,
        }),
      );
    });
    await page.reload();
    await expect(page.getByRole("heading", { name: /bonjour/i })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("heading", { name: /bienvenue sur optimus/i })).toHaveCount(0);
  });

  test("validation mobile 360 px et desktop sans débordement horizontal", async ({ page }) => {
    for (const viewport of [
      { width: 360, height: 780 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(
        page.getByRole("heading", { name: /bienvenue sur optimus/i }),
      ).toBeVisible({ timeout: 60_000 });

      const overflowStep1 = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflowStep1).toBe(false);

      await page.getByRole("button", { name: /commencer ma première session/i }).click();
      await expect(page.getByText(/étape 2 sur 3/i)).toBeVisible();

      const overflowStep2 = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflowStep2).toBe(false);

      await page.getByRole("button", { name: /retour/i }).click();
      await expect(page.getByText(/étape 1 sur 3/i)).toBeVisible();
    }
  });
});
