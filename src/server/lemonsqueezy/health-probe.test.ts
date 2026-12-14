import assert from "node:assert/strict";
import test from "node:test";

import {
  decideCheckoutReadiness,
  readPurchaseOrdersProbe,
} from "./health-probe.ts";

/**
 * Défaut du 2026-12-13 : `/api/health/checkout` CRÉAIT une commande réelle
 * (`createInternationalOrderRest` avec un user_id factice) à chaque appel, donc
 * à chaque passage de moniteur. Elle polluait `purchase_orders` et pouvait
 * annoncer `ready: false` sur une simple contrainte d'écriture alors que le
 * tunnel fonctionnait.
 *
 * Ces tests verrouillent la seule chose qui compte : la sonde ne fait qu'un GET
 * borné, et la décision se calcule depuis cette lecture.
 */

type Call = { url: string; init: RequestInit | undefined };

function fakeFetch(responder: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return responder();
  }) as typeof fetch;
  return { fetchImpl, calls };
}

test("la sonde ne fait qu'une lecture GET bornée — jamais d'écriture", async () => {
  const { fetchImpl, calls } = fakeFetch(() => Response.json([{ reference: "CMD-SUB-1-ABCDEF01" }]));

  const probe = await readPurchaseOrdersProbe({
    url: "https://demo.supabase.co/",
    key: "service-role-key",
    fetchImpl,
  });

  assert.deepEqual(probe, { ok: true });
  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.equal(call.init?.method, "GET");
  assert.equal(call.init?.body, undefined);
  assert.equal(call.url, "https://demo.supabase.co/rest/v1/purchase_orders?select=reference&limit=1");
  assert.match(call.url, /limit=1/);
  // Aucun INSERT ne peut partir d'un GET sans corps : c'est la garantie
  // « aucun effet de bord » de la route.
  assert.notEqual(call.init?.method, "POST");
  const headers = call.init?.headers as Record<string, string>;
  assert.equal(headers.apikey, "service-role-key");
  assert.equal(headers.authorization, "Bearer service-role-key");
});

test("une lecture refusée donne ok: false et ne lève pas", async () => {
  const missing = await readPurchaseOrdersProbe({
    url: "https://demo.supabase.co",
    key: "cle",
    fetchImpl: fakeFetch(() => new Response("refus", { status: 401 })).fetchImpl,
  });
  assert.deepEqual(missing, { ok: false, reason: "read-failed" });

  const throwing = await readPurchaseOrdersProbe({
    url: "https://demo.supabase.co",
    key: "cle",
    fetchImpl: fakeFetch(() => {
      throw new Error("réseau coupé");
    }).fetchImpl,
  });
  assert.deepEqual(throwing, { ok: false, reason: "read-failed" });

  const notAnArray = await readPurchaseOrdersProbe({
    url: "https://demo.supabase.co",
    key: "cle",
    fetchImpl: fakeFetch(() => Response.json({ message: "nope" })).fetchImpl,
  });
  assert.deepEqual(notAnArray, { ok: false, reason: "read-failed" });
});

test("sans URL ni clé, la sonde n'appelle même pas le réseau", async () => {
  const { fetchImpl, calls } = fakeFetch(() => Response.json([]));
  const probe = await readPurchaseOrdersProbe({ url: "  ", key: "", fetchImpl });
  assert.deepEqual(probe, { ok: false, reason: "read-failed" });
  assert.equal(calls.length, 0);
});

test("la décision « prêt à encaisser » découle de la lecture, pas d'une écriture", () => {
  // Lecture OK + configuration complète ⇒ prêt, et `rpcTest.ok` suit la lecture.
  assert.deepEqual(
    decideCheckoutReadiness({
      hasIdentityConfig: true,
      hasServiceKey: true,
      read: { ok: true },
    }),
    { ready: true, rpcTest: { ok: true } },
  );

  // La base répond mais la configuration manque : on n'encaisse pas.
  assert.deepEqual(
    decideCheckoutReadiness({
      hasIdentityConfig: false,
      hasServiceKey: true,
      read: { ok: true },
    }),
    { ready: false, rpcTest: { ok: true } },
  );

  // Lecture impossible : ready:false, et aucune écriture n'est tentée.
  assert.deepEqual(
    decideCheckoutReadiness({
      hasIdentityConfig: true,
      hasServiceKey: true,
      read: { ok: false, reason: "read-failed" },
    }),
    { ready: false, rpcTest: { ok: false } },
  );
});
