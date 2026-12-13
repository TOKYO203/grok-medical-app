/**
 * DROIT LOCAL DÉRIVÉ DU JETON DE CONTENU — module PUR (aucune I/O).
 *
 * POURQUOI CE MODULE
 * Le pont de session (`components/content-session-bridge.tsx`) posait un droit
 * `OPTIMUS_PRO` **permanent** (`expiresAt: null`) et `tier: "pro"` dès qu'une
 * session de contenu devenait « prête ». Or cette session peut porter :
 *   · un jeton d'essai (2 h, `licenseId: "trial"` côté serveur) ;
 *   · un jeton expiré depuis peu, encore toléré 7 jours par le repli hors-ligne ;
 *   · un jeton de licence réellement payée, seul cas où « Pro » est légitime.
 *
 * RÈGLE (QA L5-2)
 *   1. le droit hérite de l'échéance RÉELLE du jeton (`exp`), jamais `null` ;
 *   2. un jeton d'essai ne pose AUCUN droit `OPTIMUS_PRO` — l'essai local
 *      (`src/lib/premium-trial.ts`) et le jeton d'essai serveur restent des
 *      états distincts, sans promotion en « pro » ;
 *   3. un jeton illisible, sans `exp` ou expiré ne pose rien et fait RETIRER le
 *      droit précédemment dérivé (la session de contenu est alors fermée : la
 *      transition est pilotée par `generation` / `resetContentSession`).
 *
 * ⚠️ Ce module ne décide JAMAIS d'un accès : le serveur reste seul juge du
 * contenu (`/content/*`). Il ne sert qu'à l'état d'interface local.
 */

/** Identifiant stable du droit dérivé — permet de le retirer sans toucher aux autres. */
export const CONTENT_ENTITLEMENT_ID = "ent-content-session";

/** `licenseId` que le serveur inscrit dans un jeton d'essai (voir `/api/licenses/trial-token`). */
const TRIAL_LICENSE_ID = "trial";

export type ContentTokenInfo = {
  /** Expiration (`exp`) du jeton en epoch ms, `null` si illisible/absente. */
  expiresAt: number | null;
  /** Vrai pour un jeton d'essai — jamais convertible en droit « pro ». */
  trial: boolean;
};

function decodeBase64UrlJson(segment: string): unknown {
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}

/**
 * Lit les seules informations utiles du jeton, SANS vérifier sa signature
 * (impossible côté client). Une lecture ratée renvoie `null` : on ne devine pas.
 */
export function describeContentToken(
  token: string | null | undefined,
): ContentTokenInfo | null {
  if (!token) return null;
  const segments = token.split(".");
  if (segments.length !== 3) return null;
  try {
    const payload = decodeBase64UrlJson(segments[1]);
    if (payload === null || typeof payload !== "object") return null;
    const record = payload as { exp?: unknown; licenseId?: unknown; sub?: unknown };
    const expiresAt =
      typeof record.exp === "number" && Number.isFinite(record.exp) ? record.exp * 1000 : null;
    const licenseId =
      typeof record.licenseId === "string"
        ? record.licenseId
        : typeof record.sub === "string"
          ? record.sub
          : null;
    return { expiresAt, trial: licenseId === TRIAL_LICENSE_ID };
  } catch {
    return null;
  }
}

export type ContentEntitlementPlan =
  | { action: "grant"; expiresAt: number }
  | { action: "clear"; reason: "no-token" | "unreadable" | "trial" | "expired" };

/**
 * Décide ce que le jeton courant autorise à AFFICHER localement.
 *
 * `grant` n'est rendu que pour un jeton lisible, non-essai et encore valide ;
 * l'échéance renvoyée est celle du jeton. Tout le reste demande le retrait du
 * droit dérivé (`clear`) : on préfère un écran « Premium requis » à une
 * promotion locale qui survivrait à l'abonnement.
 */
export function planContentEntitlement(input: {
  token: string | null | undefined;
  now?: number;
}): ContentEntitlementPlan {
  const now = input.now ?? Date.now();
  if (!input.token) return { action: "clear", reason: "no-token" };

  const info = describeContentToken(input.token);
  if (!info) return { action: "clear", reason: "unreadable" };
  if (info.trial) return { action: "clear", reason: "trial" };
  if (info.expiresAt === null) return { action: "clear", reason: "unreadable" };
  if (info.expiresAt <= now) return { action: "clear", reason: "expired" };

  return { action: "grant", expiresAt: info.expiresAt };
}
