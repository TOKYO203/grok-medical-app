import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  Copy,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldOff,
} from "lucide-react";
import { Page, Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getAdminKey, getAdminSessionState } from "@/routes/admin-login";
import { useLocale, type Locale } from "@/i18n";
import { formatFullDate } from "@/i18n/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  listActivationKeysForAdmin,
  issueLicense,
  revokeLicense,
  type AdminLicense,
  type AdminLicenseStatus,
} from "@/lib/activation-keys-admin";

type Search = { filter?: string; q?: string };

export const Route = createFileRoute("/admin-licences")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    filter: typeof search.filter === "string" ? search.filter : undefined,
    q: typeof search.q === "string" ? search.q : undefined,
  }),
  component: AdminLicensesPage,
});

const STATUS_LABEL: Record<AdminLicenseStatus, string> = {
  pending: "En attente",
  active: "Active",
  expired: "Expirée",
  revoked: "Révoquée",
};

const STATUS_STYLE: Record<AdminLicenseStatus, string> = {
  pending: "bg-amber-500/15 text-amber-500 border-amber-500/40",
  active: "bg-emerald-500/15 text-emerald-500 border-emerald-500/40",
  expired: "bg-zinc-500/15 text-zinc-400 border-zinc-500/40",
  revoked: "bg-red-500/15 text-red-500 border-red-500/40",
};

const EXPIRING_DAYS = 14;

type Filter = "all" | AdminLicenseStatus | "expiring";

const FILTERS: Filter[] = ["all", "active", "pending", "expiring", "expired", "revoked"];

function formatDate(ms: number | null, locale: Locale): string {
  if (!ms) return "—";
  return formatFullDate(ms, locale);
}

function daysLeft(ms: number | null): number | null {
  if (!ms) return null;
  return Math.ceil((ms - Date.now()) / 86400000);
}

function isExpiringSoon(licence: AdminLicense): boolean {
  if (licence.status !== "active") return false;
  const left = daysLeft(licence.expiresAt);
  return left !== null && left >= 0 && left <= EXPIRING_DAYS;
}

function labelForFilter(filter: Filter): string {
  if (filter === "all") return "Toutes";
  if (filter === "expiring") return `Expirent sous ${EXPIRING_DAYS} j`;
  return STATUS_LABEL[filter];
}

function AdminLicensesPage() {
  const search = Route.useSearch();
  const [mounted, setMounted] = useState(false);
  const adminKey = mounted ? getAdminKey() : "";
  const sessionState = mounted ? getAdminSessionState() : "none";
  const locale = useLocale();

  useEffect(() => setMounted(true), []);

  const [items, setItems] = useState<AdminLicense[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [filter, setFilter] = useState<Filter>((search.filter as Filter) ?? "all");
  const [acting, setActing] = useState<string | null>(null);
  const [query, setQuery] = useState(search.q ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState(search.q ?? "");

  // Formulaire de génération
  const [genOptimusId, setGenOptimusId] = useState("OM-");
  const [genDays, setGenDays] = useState(30);
  const [generating, setGenerating] = useState(false);
  const [lastGeneratedKey, setLastGeneratedKey] = useState<string | null>(null);

  useEffect(() => {
    if (search.filter && search.filter !== filter) setFilter(search.filter as Filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.filter]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 350);
    return () => clearTimeout(timer);
  }, [query]);

  const serverFilter = filter === "expiring" ? "all" : filter;

  const refresh = useCallback(async () => {
    if (!adminKey) return;
    setLoading(true);
    try {
      const result = await listActivationKeysForAdmin({
        data: {
          adminKey,
          filter: serverFilter,
          limit: 500,
          search: debouncedQuery || undefined,
        },
      });
      setItems(result);
      setForbidden(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setForbidden(/forbidden/i.test(message));
      if (!/forbidden/i.test(message)) toast.error("Impossible de charger les licences");
    } finally {
      setLoading(false);
    }
  }, [serverFilter, adminKey, debouncedQuery]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function generate() {
    if (!adminKey) return;
    const id = genOptimusId.trim().toUpperCase();
    if (!/^OM-[A-F0-9]{8}$/.test(id)) {
      toast.error("Optimus ID invalide (format OM-XXXXXXXX)");
      return;
    }
    setGenerating(true);
    try {
      const result = await issueLicense({
        data: { adminKey, optimusId: id, days: genDays, product: "OPTIMUS_PRO" },
      });
      setLastGeneratedKey(result.key);
      toast.success(`Clé générée pour ${result.optimusId}`);
      await refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/forbidden/i.test(message)) {
        setForbidden(true);
        toast.error("Session admin invalide");
      } else {
        toast.error(message.slice(0, 100));
      }
    } finally {
      setGenerating(false);
    }
  }

  async function revoke(licence: AdminLicense) {
    if (!adminKey) return;
    const ok = window.confirm(
      `Révoquer la licence ${licence.optimusId} ?\n\nL'accès Premium lié à cette licence sera coupé. Cette action est définitive et n'est pas journalisée avec un auteur identifiable aujourd'hui.`,
    );
    if (!ok) return;
    setActing(licence.id);
    try {
      await revokeLicense({ data: { adminKey, id: licence.id } });
      toast.success("Licence révoquée — état relu depuis le serveur");
      await refresh();
    } catch {
      toast.error("Révocation impossible");
      await refresh();
    } finally {
      setActing(null);
    }
  }

  async function copyKey() {
    if (!lastGeneratedKey) return;
    try {
      await navigator.clipboard.writeText(lastGeneratedKey);
      toast.success("Clé copiée");
    } catch {
      toast.error("Copie impossible");
    }
  }

  const visible = useMemo(() => {
    if (filter === "expiring") return items.filter(isExpiringSoon);
    return items;
  }, [items, filter]);

  const counts = useMemo(() => {
    return {
      total: items.length,
      active: items.filter((i) => i.status === "active").length,
      pending: items.filter((i) => i.status === "pending").length,
      expired: items.filter((i) => i.status === "expired").length,
      expiring: items.filter(isExpiringSoon).length,
      revoked: items.filter((i) => i.status === "revoked").length,
    };
  }, [items]);

  if (!mounted) {
    return (
      <Shell title="Licences">
        <Page className="mx-auto max-w-4xl">
          <p className="mt-10 text-sm text-muted">Chargement…</p>
        </Page>
      </Shell>
    );
  }

  if (!adminKey) {
    const expired = sessionState === "expired";
    return (
      <Shell title="Admin">
        <Page className="mx-auto max-w-md">
          <div className="mt-10 text-center">
            <h1 className="mt-4 font-display text-2xl">
              {expired ? "Session expirée" : "Accès administrateur"}
            </h1>
            <p className="mt-2 text-sm text-muted">
              {expired
                ? "Ta session a expiré. Redirection…"
                : "Connecte-toi pour gérer les licences."}
            </p>
            <Link
              to="/admin-login"
              className="mt-6 inline-flex items-center justify-center rounded-[var(--radius-md)] bg-primary px-6 py-3 text-sm font-medium text-primary-fg"
            >
              Se connecter
            </Link>
          </div>
        </Page>
      </Shell>
    );
  }

  return (
    <Shell title="Licences">
      <Page className="mx-auto max-w-4xl">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-[var(--radius-md)] bg-primary-soft text-primary">
            <KeyRound className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
              Back-office
            </p>
            <h1 className="font-display text-2xl font-medium tracking-tight">Licences</h1>
          </div>
          <Button variant="ghost" onClick={() => void refresh()} disabled={loading}>
            <RefreshCw className={cn("size-4", loading && "animate-spin")} />
          </Button>
        </div>

        <p className="mt-3 text-sm text-muted">
          Génère, surveille et révoque les clés d'accès Optimus Pro. Aucune clé privée ni secret de
          signature n'est exposé ici.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: "Total", value: counts.total },
            { label: "Actives", value: counts.active, tone: "text-emerald-500" },
            { label: "En attente", value: counts.pending, tone: "text-amber-500" },
            {
              label: `Expirent ≤ ${EXPIRING_DAYS} j`,
              value: counts.expiring,
              tone: "text-amber-500",
            },
            { label: "Expirées", value: counts.expired, tone: "text-red-500" },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="rounded-[var(--radius-lg)] bg-card p-3 shadow-[var(--shadow-border)]"
            >
              <p className="text-[10px] uppercase tracking-[0.14em] text-subtle">{kpi.label}</p>
              <p className={cn("mt-1 font-mono text-xl tabular-nums", kpi.tone)}>{kpi.value}</p>
            </div>
          ))}
        </div>

        <section className="mt-8 rounded-[var(--radius-lg)] bg-card p-4 shadow-[var(--shadow-border)]">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
            Générer une clé
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_100px_auto]">
            <Input
              placeholder="OM-XXXXXXXX"
              value={genOptimusId}
              onChange={(e) => setGenOptimusId(e.target.value.toUpperCase())}
              className="font-mono"
            />
            <Input
              type="number"
              min={1}
              max={730}
              value={genDays}
              onChange={(e) => setGenDays(parseInt(e.target.value, 10) || 30)}
            />
            <Button onClick={() => void generate()} disabled={generating}>
              <Plus className="size-4" />
              {generating ? "…" : "Générer"}
            </Button>
          </div>
          {lastGeneratedKey ? (
            <div className="mt-4 flex items-center gap-2 rounded-[var(--radius-md)] bg-primary-soft p-3">
              <code className="flex-1 truncate font-mono text-sm text-primary-fg">
                {lastGeneratedKey}
              </code>
              <Button size="sm" variant="ghost" onClick={() => void copyKey()}>
                <Copy className="size-4" />
              </Button>
            </div>
          ) : (
            <p className="mt-3 text-[11px] text-subtle">
              La clé générée n'apparaîtra qu'une seule fois — note-la avant de fermer.
            </p>
          )}
        </section>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative flex-1">
            <span className="sr-only">Rechercher une licence par identifiant ou référence</span>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle"
              aria-hidden
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher OM-XXXXXXXX ou uuid de licence"
              className="pl-9"
            />
          </label>
          <div className="flex flex-wrap gap-2" aria-label="Filtrer les licences">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={cn(
                  "h-8 rounded-full px-3 text-xs shadow-[var(--shadow-border)]",
                  filter === f
                    ? "bg-primary text-primary-fg"
                    : "bg-card text-muted hover:bg-secondary",
                )}
              >
                {labelForFilter(f)}
              </button>
            ))}
          </div>
        </div>

        <section className="mt-4 space-y-2">
          {loading && items.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">Chargement…</p>
          ) : visible.length === 0 ? (
            <div className="rounded-[var(--radius-lg)] bg-card p-5 text-center shadow-[var(--shadow-border)]">
              <p className="text-sm font-medium">Aucune licence dans cette catégorie</p>
              <p className="mt-1 text-xs text-muted">
                {debouncedQuery
                  ? `Aucun résultat pour « ${debouncedQuery} ».`
                  : "Rien à traiter ici. Le statut est calculé à partir des données serveur."}
              </p>
            </div>
          ) : (
            visible.map((lic) => {
              const left = daysLeft(lic.expiresAt);
              const expiring = isExpiringSoon(lic);
              const expired = lic.status === "expired";
              return (
                <div
                  key={lic.id}
                  className={cn(
                    "rounded-[var(--radius-lg)] bg-card p-4 shadow-[var(--shadow-border)]",
                    expired && "border border-red-500/40",
                    expiring && "border border-amber-500/40",
                  )}
                >
                  <div className="flex flex-wrap items-start gap-3">
                    <span
                      className={cn(
                        "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.1em]",
                        STATUS_STYLE[lic.status],
                      )}
                    >
                      {STATUS_LABEL[lic.status]}
                    </span>
                    {expiring ? (
                      <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-500">
                        Expire bientôt
                      </span>
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-sm">{lic.optimusId}</p>
                      <p className="mt-1 text-xs text-muted">
                        {lic.product} · créée {formatDate(lic.createdAt, locale)}
                        {lic.activatedAt && ` · activée ${formatDate(lic.activatedAt, locale)}`}
                        {lic.expiresAt && ` · expire ${formatDate(lic.expiresAt, locale)}`}
                        {left !== null && lic.status === "active" && (
                          <span className={expiring ? "text-amber-500" : "text-emerald-500"}>
                            {" "}
                            ({left}j restants)
                          </span>
                        )}
                        {expired && left !== null ? (
                          <span className="text-red-500"> (expirée depuis {Math.abs(left)}j)</span>
                        ) : null}
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-subtle">Licence : {lic.id}</p>
                      {lic.purchaseReference ? (
                        <p className="mt-1 text-[11px] text-muted">
                          Commande liée :{" "}
                          <a
                            href={`/admin-achats?reference=${encodeURIComponent(lic.purchaseReference)}`}
                            className="font-mono text-primary underline-offset-4 hover:underline"
                          >
                            {lic.purchaseReference}
                          </a>
                        </p>
                      ) : (
                        <p className="mt-1 text-[11px] text-subtle">Aucune commande liée en base.</p>
                      )}
                      {lic.deviceId && (
                        <p className="mt-0.5 font-mono text-[10px] text-subtle">
                          device : {lic.deviceId.slice(0, 24)}
                          {lic.deviceId.length > 24 && "…"}
                        </p>
                      )}
                    </div>
                    {lic.status !== "revoked" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void revoke(lic)}
                        disabled={acting === lic.id}
                        title="Révoquer cette licence"
                      >
                        <ShieldOff className="size-4 text-red-500" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </section>

        {forbidden && (
          <div className="mt-6 flex items-start gap-3 rounded-[var(--radius-lg)] bg-danger/15 p-4 text-sm">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-danger" />
            <div>
              <p className="font-medium">Session admin expirée ou invalide</p>
              <Link to="/admin-login" className="text-primary underline-offset-4 hover:underline">
                Reconnecte-toi
              </Link>
            </div>
          </div>
        )}

        <p className="mt-6 flex items-start gap-1.5 text-[11px] text-subtle">
          <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden />
          Limite connue : la révocation n'enregistre pas encore l'auteur de l'action. Aucune clé
          privée ni secret de signature n'est affiché sur cette page.
        </p>
      </Page>
    </Shell>
  );
}
