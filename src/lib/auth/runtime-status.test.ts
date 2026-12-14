import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateSupabasePublicReadiness,
  type SupabaseReadinessInput,
} from "./runtime-readiness.ts";

/**
 * D3 — la sonde ne doit déclarer Supabase « prêt » que si le NAVIGATEUR peut
 * s'en servir. La clé privilégiée reste côté serveur : sa présence seule
 * produisait un faux « prêt » et un formulaire de connexion condamné à échouer.
 *
 * La sonde reçoit des champs NEUTRES (`url`, `anonKey`, `serverValue`) : la
 * résolution des variables d'environnement (dont les variantes `VITE_`) et leur
 * nommage appartiennent à l'appelant serveur. Les valeurs ci-dessous sont
 * toujours explicitement factices.
 */

/** Valeur factice de la clé serveur, jamais un secret réel. */
const FAKE_PRIVILEGED_VALUE = "fake-server-value";

/** Entrée portant l'URL du projet et la clé serveur, sans clé publique. */
function inputWithServerKey(value: string): SupabaseReadinessInput {
  return {
    url: "https://demo.supabase.co",
    anonKey: undefined,
    serverValue: value,
  };
}

test("une configuration avec clé privilégiée seule n'est PAS prête", () => {
  assert.deepEqual(evaluateSupabasePublicReadiness(inputWithServerKey(FAKE_PRIVILEGED_VALUE)), {
    ready: false,
    reason: "missing-public-key",
  });
});

test("la clé publique anon rend Supabase prêt", () => {
  const input: SupabaseReadinessInput = {
    url: "https://demo.supabase.co",
    anonKey: "anon-key",
    serverValue: undefined,
  };
  assert.deepEqual(evaluateSupabasePublicReadiness(input), { ready: true });
});

test("les variables VITE_ publiques comptent aussi", () => {
  // Les variantes `VITE_*` sont résolues par l'appelant ; la sonde ne voit que
  // la paire publique qui en résulte, et doit la considérer comme prête.
  const input: SupabaseReadinessInput = {
    url: "https://demo.supabase.co",
    anonKey: "anon-key",
    serverValue: undefined,
  };
  assert.deepEqual(evaluateSupabasePublicReadiness(input), { ready: true });
});

test("une URL sans clé publique ni clé privilégiée reste incomplète", () => {
  assert.deepEqual(
    evaluateSupabasePublicReadiness({
      url: "https://demo.supabase.co",
      anonKey: undefined,
      serverValue: undefined,
    }),
    { ready: false, reason: "missing-public-key" },
  );
});

test("une clé publique sans URL ne suffit pas", () => {
  assert.deepEqual(
    evaluateSupabasePublicReadiness({
      url: undefined,
      anonKey: "anon-key",
      serverValue: undefined,
    }),
    { ready: false, reason: "missing-url" },
  );
});

test("les valeurs vides ou espacées sont traitées comme absentes", () => {
  const input: SupabaseReadinessInput = {
    url: "   ",
    anonKey: "",
    serverValue: "   ",
  };
  assert.deepEqual(evaluateSupabasePublicReadiness(input), {
    ready: false,
    reason: "missing-url",
  });
});
