import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert, XCircle } from "lucide-react";
import { Page, Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";
import {
  listContentReportsForAdmin,
  reviewContentReport,
  type AdminContentReport,
  type ContentReportStatus,
} from "@/lib/content-reports-admin";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { getAdminKey, getAdminSessionState } from "@/routes/admin-login";

type Search = { status?: ContentReportStatus };

const STATUSES = ["new", "reviewing", "resolved", "rejected", "all"] as const;
type Filter = (typeof STATUSES)[number];

export const Route = createFileRoute("/admin-reports")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    status:
      typeof search.status === "string" &&
      ["new", "reviewing", "resolved", "rejected"].includes(search.status)
        ? (search.status as ContentReportStatus)
        : undefined,
  }),
  component: AdminReportsPage,
});

const STATUS_LABEL: Record<ContentReportStatus, string> = {
  new: "Nouveau",
  reviewing: "En cours",
  resolved: "Résolu",
  rejected: "Rejeté",
};

const STATUS_STYLE: Record<ContentReportStatus, string> = {
  new: "bg-red-500/15 text-red-500 border-red-500/40",
  reviewing: "bg-amber-500/15 text-amber-500 border-amber-500/40",
  resolved: "bg-emerald-500/15 text-emerald-500 border-emerald-500/40",
  rejected: "bg-zinc-500/15 text-zinc-400 border-zinc-500/40",
};

function AdminReportsPage() {
  const nav = useNavigate();
  const search = Route.useSearch();
  const [mounted, setMounted] = useState(false);
  const adminKey = mounted ? getAdminKey() : "";
  const sessionState = mounted ? getAdminSessionState() : "none";

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (mounted && !adminKey) {
      nav({ to: "/admin-login" });
    }
  }, [mounted, adminKey, nav]);

  const [reports, setReports] = useState<AdminContentReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [filter, setFilter] = useState<Filter>((search.status as Filter) ?? "new");
  const [acting, setActing] = useState<string | null>(null);

  useEffect(() => {
    if (search.status && search.status !== filter) setFilter(search.status as Filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.status]);

  const refresh = useCallback(async () => {
    if (!adminKey) return;
    setLoading(true);
    try {
      const result = await listContentReportsForAdmin({ data: { adminKey, status: filter } });
      setReports(result);
      setForbidden(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setForbidden(/forbidden/i.test(message));
      if (!/forbidden/i.test(message)) {
        console.error("[admin-reports] Erreur chargement:", message);
        toast.error(`Erreur : ${message.slice(0, 100)}`);
      }
    } finally {
      setLoading(false);
    }
  }, [filter, adminKey]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function setStatus(id: string, status: ContentReportStatus) {
    if (status === "rejected") {
      const ok = window.confirm(
        "Rejeter ce signalement ?\n\nLe statut serveur passera à « Rejeté » et la date de résolution sera enregistrée. Cette action est visible dans la file.",
      );
      if (!ok) return;
    }
    setActing(id);
    try {
      await reviewContentReport({ data: { adminKey, id, status } });
      toast.success(`Signalement ${STATUS_LABEL[status].toLowerCase()} — état relu depuis le serveur`);
      await refresh();
    } catch {
      toast.error("Action impossible");
      await refresh();
    } finally {
      setActing(null);
    }
  }

  const newCount = useMemo(
    () => reports.filter((report) => report.status === "new").length,
    [reports],
  );

  if (!mounted) {
    return (
      <Shell title="Admin">
        <Page className="mx-auto max-w-md">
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
                : "Redirection vers la page de connexion…"}
            </p>
          </div>
        </Page>
      </Shell>
    );
  }

  if (forbidden) {
    return (
      <Shell title="Admin — Signalements">
        <Page className="mx-auto max-w-lg">
          <div className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-red-500/30 bg-red-500/10 p-4">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-red-500" aria-hidden />
            <div>
              <p className="text-sm font-medium text-red-500">Accès refusé</p>
              <p className="mt-1 text-xs text-red-300/70">
                Cette page est réservée aux administrateurs disposant d'une session serveur valide.
              </p>
            </div>
          </div>
        </Page>
      </Shell>
    );
  }

  return (
    <Shell title="Admin — Signalements">
      <Page>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-medium tracking-tight">
              Signalements de contenu
            </h1>
            <p className="mt-1 text-sm text-muted">
              {reports.length} signalement{reports.length > 1 ? "s" : ""} · filtre{" "}
              <span className="font-medium">{filter === "all" ? "Tous" : STATUS_LABEL[filter]}</span>
              {filter === "new" && newCount > 0 ? (
                <span className="ml-2 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-medium text-red-500">
                  {newCount} à traiter
                </span>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            aria-label="Rafraîchir"
            className="flex size-10 items-center justify-center rounded-full bg-secondary text-muted transition-colors hover:text-fg disabled:opacity-50"
          >
            <RefreshCw className={cn("size-4", loading && "animate-spin")} aria-hidden />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5" aria-label="Filtrer les signalements">
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={cn(
                "h-9 rounded-full px-3 text-xs transition-colors",
                filter === s
                  ? "bg-primary text-primary-fg"
                  : "bg-card text-muted shadow-[var(--shadow-border)] hover:text-fg",
              )}
            >
              {s === "all" ? "Tous" : STATUS_LABEL[s]}
            </button>
          ))}
        </div>

        <div className="mt-6 space-y-3">
          {loading && reports.length === 0 ? (
            <p className="text-sm text-muted">Chargement…</p>
          ) : reports.length === 0 ? (
            <div className="rounded-[var(--radius-lg)] bg-card p-5 text-center shadow-[var(--shadow-border)]">
              <CheckCircle2 className="mx-auto size-6 text-emerald-500" aria-hidden />
              <p className="mt-2 text-sm font-medium">Aucun signalement dans cette catégorie</p>
              <p className="mt-1 text-xs text-muted">
                Rien à traiter ici. Le statut affiché vient du serveur, pas du navigateur.
              </p>
            </div>
          ) : (
            reports.map((r) => (
              <article
                key={r.id}
                className="rounded-[var(--radius-lg)] bg-card p-4 shadow-[var(--shadow-border)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                          STATUS_STYLE[r.status],
                        )}
                      >
                        {STATUS_LABEL[r.status]}
                      </span>
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted">
                        {r.issueLabel}
                      </span>
                      <span className="font-mono text-[10px] text-subtle">{r.id.slice(0, 8)}</span>
                    </div>
                    <p className="mt-2 text-sm font-medium">{r.label}</p>
                    {r.details ? (
                      <p className="mt-1.5 text-xs leading-relaxed text-muted">{r.details}</p>
                    ) : null}
                    <dl className="mt-2 grid gap-1 text-[11px] text-subtle sm:grid-cols-2">
                      <div>
                        <dt className="inline text-muted">Type : </dt>
                        <dd className="inline">{r.contentType}</dd>
                      </div>
                      <div>
                        <dt className="inline text-muted">Contenu : </dt>
                        <dd className="inline font-mono">{r.contentId}</dd>
                      </div>
                      <div>
                        <dt className="inline text-muted">Deck : </dt>
                        <dd className="inline">
                          {r.deckId ?? "—"}
                          {r.deckVersion ? ` · version ${r.deckVersion}` : ""}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline text-muted">Emplacement : </dt>
                        <dd className="inline">{r.location || "—"}</dd>
                      </div>
                      <div>
                        <dt className="inline text-muted">Reçu le : </dt>
                        <dd className="inline">{new Date(r.createdAt).toLocaleString("fr-FR")}</dd>
                      </div>
                      <div>
                        <dt className="inline text-muted">Signalé par : </dt>
                        <dd className="inline font-mono">{r.userId.slice(0, 8)}</dd>
                      </div>
                    </dl>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {r.deckId ? (
                    <Link
                      to="/parcours/$deckId"
                      params={{ deckId: r.deckId }}
                      className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1.5 text-xs text-muted transition-colors hover:text-fg"
                    >
                      Voir le deck →
                    </Link>
                  ) : null}
                  {r.status === "new" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={acting === r.id}
                      onClick={() => void setStatus(r.id, "reviewing")}
                    >
                      <AlertTriangle className="size-3.5" /> Prendre en charge
                    </Button>
                  ) : null}
                  {r.status !== "resolved" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={acting === r.id}
                      onClick={() => void setStatus(r.id, "resolved")}
                    >
                      <CheckCircle2 className="size-3.5" /> Résolu
                    </Button>
                  ) : null}
                  {r.status !== "rejected" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={acting === r.id}
                      onClick={() => void setStatus(r.id, "rejected")}
                    >
                      <XCircle className="size-3.5" /> Rejeter
                    </Button>
                  ) : null}
                </div>
              </article>
            ))
          )}
        </div>

        <p className="mt-6 text-[11px] text-subtle">
          Limite connue : le signalement n'enregistre pas encore l'auteur de la décision
          (mot de passe administrateur partagé). Le statut, lui, est bien relu depuis le serveur.
        </p>
      </Page>
    </Shell>
  );
}
