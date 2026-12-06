import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { createFileRoute } from "@tanstack/react-router";
import { KeyRound } from "lucide-react";
import { Page, Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/admin-login")({ component: AdminLoginPage });

const STORAGE_KEY = "optimus.admin.session.v2";
const LEGACY_KEY = "optimus.admin.key";
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type AdminSession = {
  token: string;
  /** Email opérateur validé par le serveur (allowlist ADMIN_EMAILS). */
  actor: string;
  createdAt: number;
  expiresAt: number;
};

export type AdminSessionState = "none" | "expired" | "valid";

export function getAdminSession(): AdminSession | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Partial<AdminSession>;
    if (
      typeof s.token !== "string" ||
      typeof s.actor !== "string" ||
      typeof s.expiresAt !== "number" ||
      typeof s.createdAt !== "number"
    ) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return s as AdminSession;
  } catch {
    window.localStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

export function getAdminSessionState(): AdminSessionState {
  if (typeof window === "undefined") return "none";
  const s = getAdminSession();
  if (s) {
    if (Date.now() < s.expiresAt) return "valid";
    // Expired: drop it rather than advertising a session the server rejects.
    window.localStorage.removeItem(STORAGE_KEY);
    return "expired";
  }
  // The legacy plaintext key is discarded, never adopted. Treating its mere
  // presence as a valid session let anyone mint an admin UI session by writing
  // a single localStorage entry; a stored session must now come from a real
  // server-verified sign-in (`submit()` below).
  window.localStorage.removeItem(LEGACY_KEY);
  return "none";
}

export function getAdminKey(): string {
  if (typeof window === "undefined") return "";
  const state = getAdminSessionState();
  if (state !== "valid") return "";
  const s = getAdminSession();
  return s?.token ?? "";
}

/** Email opérateur pour l'affichage uniquement ; le serveur revalide le jeton. */
export function getAdminActor(): string {
  if (typeof window === "undefined") return "";
  const state = getAdminSessionState();
  if (state !== "valid") return "";
  return getAdminSession()?.actor ?? "";
}

/**
 * Enregistre la session admin locale.
 *
 * `key` est désormais le JETON de session HMAC horodaté renvoyé par
 * `/api/admin-verify` (TTL 7 j, révocable par rotation d'ADMIN_PASSWORD) —
 * jamais le mot de passe admin. Un XSS qui lit le localStorage ne peut donc
 * plus exfiltrer le secret permanent : au pire un jeton expirant et révocable.
 */
export function setAdminKey(key: string, actor: string): void {
  if (typeof window === "undefined") return;
  const now = Date.now();
  const session: AdminSession = {
    token: key,
    actor,
    createdAt: now,
    expiresAt: now + TTL_MS,
  };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  window.localStorage.removeItem(LEGACY_KEY);
}

export function clearAdminKey(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
  window.localStorage.removeItem(LEGACY_KEY);
  // Pentest §5 : le cookie de session admin est HttpOnly — le client ne peut
  // pas l'effacer lui-même, il demande au serveur de le révoquer.
  void fetch("/api/admin-logout", { method: "POST" }).catch(() => {});
}

function AdminLoginPage() {
  const nav = useNavigate();
  const [operator, setOperator] = useState("");
  const [key, setKey] = useState("");
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit() {
    const actor = operator.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(actor)) {
      setError(true);
      setNotice("Entre l'email opérateur autorisé.");
      return;
    }
    if (key.trim().length < 4) {
      setError(true);
      return;
    }
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adminKey: key.trim(), operator: actor }),
      });
      // The endpoint is throttled. Report that distinctly from a wrong password
      // so a locked-out admin is not told their password is invalid.
      if (res.status === 429) {
        setError(true);
        setNotice("Trop de tentatives. Patiente une minute avant de réessayer.");
        setLoading(false);
        return;
      }
      // The response carries `{ valid, token }` on success — the token is the
      // time-stamped HMAC session proof. It must never echo the password or the
      // stored hash.
      const data = (await res.json()) as { valid?: boolean; token?: string; actor?: string };
      if (data.valid !== true) {
        setError(true);
        setLoading(false);
        return;
      }
      // A valid password without a token means the server has no ADMIN_PASSWORD
      // to derive the session key from. Without the token the admin server
      // functions would reject every call, so stay on the form.
      if (typeof data.token !== "string" || data.token.length === 0) {
        setError(true);
        setNotice("Session admin indisponible");
        setLoading(false);
        return;
      }
      setAdminKey(data.token, data.actor ?? actor);
      nav({ to: "/admin" });
    } catch {
      setError(true);
      setLoading(false);
    }
  }

  return (
    <Shell title="Admin">
      <Page className="mx-auto max-w-md">
        <div className="mt-10 flex flex-col items-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary">
            <KeyRound className="size-6" aria-hidden />
          </span>
          <h1 className="mt-4 font-display text-2xl font-medium">Accès administrateur</h1>
          <p className="mt-2 text-center text-sm text-muted">
            Identifie-toi avec l'email opérateur autorisé et le mot de passe administrateur.
            Chaque action est journalisée avec cet email.
          </p>
        </div>

        <div className="mt-6">
          <label htmlFor="admin-operator" className="mb-1.5 block text-xs font-medium text-muted">
            Email opérateur
          </label>
          <Input
            id="admin-operator"
            type="email"
            autoComplete="username"
            value={operator}
            onChange={(e) => {
              setOperator(e.target.value);
              setError(false);
              setNotice(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") submit();
            }}
            placeholder="prenom.nom@exemple.com"
            autoFocus
          />
          <label htmlFor="admin-password" className="mb-1.5 mt-4 block text-xs font-medium text-muted">
            Mot de passe administrateur
          </label>
          <Input
            id="admin-password"
            type="password"
            autoComplete="current-password"
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              setError(false);
              setNotice(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") submit();
            }}
            placeholder="Mot de passe"
          />
          {error ? (
            <p className="mt-2 text-xs text-red-400">
              {notice ?? "Mot de passe invalide."}
            </p>
          ) : null}

          <Button className="mt-4 w-full" onClick={submit} disabled={loading}>
            {loading ? "Vérification…" : "Accéder"}
          </Button>

          <p className="mt-4 text-center text-[11px] text-subtle">
            Stocké localement sur cet appareil
          </p>
        </div>
      </Page>
    </Shell>
  );
}
