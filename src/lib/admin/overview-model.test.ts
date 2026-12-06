import assert from "node:assert/strict";
import test from "node:test";

import {
  actionableCount,
  buildAdminOverview,
  emptyCounts,
  LICENCE_SOON_DAYS,
} from "./overview-model.ts";

const NOW = new Date("2026-12-06T12:00:00Z").getTime();
const DAY = 24 * 3_600_000;

function baseInput() {
  return {
    purchaseStatusCounts: [
      { status: "verification_pending", count: 2 },
      { status: "payment_verified", count: 1 },
      { status: "delivered", count: 4 },
    ],
    reportStatusCounts: [
      { status: "new", count: 3 },
      { status: "resolved", count: 9 },
    ],
    licenceExpired: 2,
    licenceExpiringSoon: 1,
    purchases: [
      {
        reference: "CMD-M1B2C3D4-ABCDEF01",
        status: "verification_pending",
        label: "Abonnement trimestriel",
        amount: 35_000,
        currency: "MGA",
        paymentProvider: "MVola",
        createdAt: NOW - 3 * DAY,
        submittedAt: NOW - 2 * DAY,
        verifiedAt: null,
      },
      {
        reference: "CMD-SUB-Q1W2E3R4-ZZZZZZZZ",
        status: "payment_verified",
        label: "Pack Neurologie",
        amount: 22_000,
        currency: "MGA",
        paymentProvider: "MVola",
        createdAt: NOW - 5 * DAY,
        submittedAt: NOW - 4 * DAY,
        verifiedAt: NOW - 3 * DAY,
      },
    ],
    reports: [
      {
        id: "report-1",
        label: "Question 12 — réponse erronée",
        issueLabel: "Réponse erronée",
        createdAt: NOW - 4 * DAY,
      },
    ],
    licences: [
      {
        id: "licence-1",
        optimusId: "OM-AAAAAAAA",
        expiresAt: NOW - 1 * DAY,
        purchaseReference: "CMD-M1B2C3D4-ABCDEF01",
      },
      {
        id: "licence-2",
        optimusId: "OM-BBBBBBBB",
        expiresAt: NOW + 5 * DAY,
        purchaseReference: null,
      },
    ],
    now: NOW,
  };
}

test("les compteurs viennent des agrégats serveur, pas de valeurs codées en dur", () => {
  const overview = buildAdminOverview(baseInput());
  assert.deepEqual(overview.counts, {
    paymentsToVerify: 2,
    ordersToDeliver: 1,
    newReports: 3,
    licencesExpired: 2,
    licencesExpiringSoon: 1,
  });
  assert.equal(actionableCount(overview.counts), 2 + 1 + 3 + 2 + 1);
});

test("la file À traiter est triée du plus ancien au plus récent", () => {
  const overview = buildAdminOverview(baseInput());
  const times = overview.queue.map((item) => item.since);
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
  // Le signalement du J-4 est le plus ancien élément actionnable.
  assert.equal(overview.queue[0].since, NOW - 4 * DAY);
});

test("chaque compteur pointe vers la liste filtrée correspondante", () => {
  const overview = buildAdminOverview(baseInput());
  const hrefs = new Set(overview.queue.map((item) => item.href));
  assert.ok(hrefs.has("/admin-achats?status=verification_pending"));
  assert.ok(hrefs.has("/admin-achats?status=payment_verified"));
  assert.ok(hrefs.has("/admin-reports?status=new"));
  assert.ok(hrefs.has("/admin-licences?filter=expired"));
  assert.ok(hrefs.has("/admin-licences?filter=expiring"));
});

test("une licence expirée est urgente, une licence future ne l'est pas", () => {
  const overview = buildAdminOverview(baseInput());
  const expired = overview.queue.find((item) => item.title.includes("OM-AAAAAAAA"));
  const expiring = overview.queue.find((item) => item.title.includes("OM-BBBBBBBB"));
  assert.equal(expired?.urgent, true);
  assert.equal(expiring?.urgent, false);
  assert.match(expiring?.detail ?? "", /Aucune commande liée/);
});

test("état vide : zéro partout et aucune ligne inventée", () => {
  const overview = buildAdminOverview({
    purchaseStatusCounts: [],
    reportStatusCounts: [],
    licenceExpired: 0,
    licenceExpiringSoon: 0,
    purchases: [],
    reports: [],
    licences: [],
    now: NOW,
  });
  assert.deepEqual(overview.counts, emptyCounts());
  assert.equal(overview.queue.length, 0);
  assert.equal(overview.warnings.length, 3);
});

test("la fenêtre « bientôt » reste alignée sur l'UI (14 jours)", () => {
  assert.equal(LICENCE_SOON_DAYS, 14);
});

test("aucune donnée sensible ne sort de la file", () => {
  const overview = buildAdminOverview(baseInput());
  const serialized = JSON.stringify(overview.queue);
  // Les références complètes ne doivent pas être recopiées dans la file.
  assert.doesNotMatch(serialized, /ABCDEF01/);
  assert.doesNotMatch(serialized, /ZZZZZZZZ/);
  assert.doesNotMatch(serialized, /proof|digest|secret|key_hash|device/i);
});
