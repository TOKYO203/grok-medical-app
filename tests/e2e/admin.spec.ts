import { expect, test } from "@playwright/test";

/**
 * Garde-fou E2E du back-office.
 *
 * On ne teste pas ici une action de paiement : uniquement le refus d'accès
 * sans session et la lisibilité mobile de la porte d'entrée.
 */
test.describe("back-office — accès et mobile", () => {
  test("un visiteur sans session n'obtient aucune donnée opérationnelle", async ({ page }) => {
    await page.goto("/admin", { waitUntil: "domcontentloaded" });
    // Le garde client attend le montage : on laisse l'hydratation se terminer.
    await expect(page.locator("body")).toContainText(/Accès administrateur|Accès refusé/, {
      timeout: 45_000,
    });
    const body = await page.locator("body").innerText();

    // Soit le middleware refuse (403), soit le client demande la connexion.
    expect(body).toMatch(/Accès administrateur|Accès refusé/);
    // Aucun compteur ni file « À traiter » ne doit fuiter.
    expect(body).not.toContain("Paiements à vérifier");
    expect(body).not.toContain("Commandes payées à livrer");
    expect(body).not.toContain("À traiter");
  });

  test("la page de connexion admin tient sur un écran mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin-login");

    await expect(page.getByRole("heading", { name: "Accès administrateur" })).toBeVisible();
    await expect(page.getByPlaceholder("Mot de passe")).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(hasHorizontalOverflow).toBe(false);
  });
});
