import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { RefreshCw, ScrollText, ShieldAlert } from "lucide-react";
import { Page, Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { listAdminActions, type AdminAction } from "@/lib/admin/audit";
import { getAdminActor, getAdminKey } from "@/routes/admin-login";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/admin-journal")({ component: AdminJournalPage });

function AdminJournalPage() {
  const [mounted, setMounted] = useState(false);
  const [actions, setActions] = useState<AdminAction[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);

  useEffect(() => setMounted(true), []);
  const adminKey = mounted ? getAdminKey() : "";
  const actor = mounted ? getAdminActor() : "";

  const refresh = useCallback(async () => {
    if (!adminKey) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const rows = await listAdminActions({ data: { adminKey, limit: 100 } });
      setActions(rows);
      setForbidden(false);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setForbidden(/forbidden/i.test(message));
      if (!/forbidden/i.test(message)) toast.error("Impossible de charger le journal");
    } finally {
      setLoading(false);
    }
  }, [adminKey]);

  useEffect(() => {
    if (mounted) void refresh();
  }, [mounted, refresh]);

  if (!mounted) {
    return (
      <Shell title="Admin — Journal">
        <Page className="mx-auto max-w-4xl">
          <p className="mt-10 text-sm text-muted">Chargement…</p>
        </Page>
      </Shell>
    );
  }

  if (!adminKey || forbidden) {
    return (
      <Shell title="Admin — Journal">
        <Page className="mx-auto max-w-lg">
          <div className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-red-500/30 bg-red-500/10 p-4">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-red-500" aria-hidden />
            <div>
              <p className="text-sm font-medium text-red-500">Accès refusé</p>
              <p className="mt-1 text-xs text-red-300/70">
                Reconnecte-toi avec une session administrateur valide.
              </p>
              <Link to="/admin-login" className="mt-2 inline-block text-xs font-medium text-primary">
                Se connecter
              </Link>
            </div>
          </div>
        </Page>
      </Shell>
    );
  }

  return (
    <Shell title="Admin — Journal">
      <Page className="mx-auto max-w-4xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
              Back-office
            </p>
            <h1 className="mt-1 flex items-center gap-2 font-display text-2xl font-medium tracking-tight">
              <ScrollText className="size-5" aria-hidden /> Journal d'audit
            </h1>
            <p className="mt-1 text-sm text-muted">
              Qui a fait quoi, quand, sur quel objet et avec quel résultat.
              {actor ? ` Connecté : ${actor}.` : ""}
            </p>
          </div>
          <Button variant="secondary" disabled={loading} onClick={() => void refresh()}>
            <RefreshCw className={cn("size-4", loading && "animate-spin")} /> Actualiser
          </Button>
        </div>

        {loading && actions.length === 0 ? (
          <p className="mt-6 text-sm text-muted">Chargement…</p>
        ) : actions.length === 0 ? (
          <div className="mt-6 rounded-[var(--radius-lg)] bg-card p-5 text-center shadow-[var(--shadow-border)]">
            <p className="text-sm font-medium">Aucune action journalisée</p>
            <p className="mt-1 text-xs text-muted">
              Les prochaines validations, rejets, révocations et ouvertures de preuve
              apparaîtront ici.
            </p>
          </div>
        ) : (
          <section className="mt-6 space-y-2" aria-label="Actions récentes">
            {actions.map((action) => (
              <article
                key={action.id}
                className="rounded-[var(--radius-lg)] bg-card p-3 shadow-[var(--shadow-border)]"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-medium",
                      action.result === "success"
                        ? "bg-emerald-500/15 text-emerald-500"
                        : "bg-red-500/15 text-red-500",
                    )}
                  >
                    {action.result}
                  </span>
                  <span className="rounded-full bg-secondary px-2 py-0.5 font-mono text-[10px] text-muted">
                    {action.action}
                  </span>
                  <span className="font-medium">{action.actor}</span>
                  <span className="text-subtle">
                    {new Date(action.createdAt).toLocaleString("fr-FR")}
                  </span>
                </div>
                <p className="mt-1.5 break-all text-xs text-muted">
                  {action.objectType} · <span className="font-mono">{action.objectId}</span>
                </p>
                {Object.keys(action.metadata).length > 0 ? (
                  <pre className="mt-2 overflow-x-auto rounded-[var(--radius-md)] bg-secondary p-2 text-[10px] text-muted">
                    {JSON.stringify(action.metadata, null, 2)}
                  </pre>
                ) : null}
              </article>
            ))}
          </section>
        )}

        <p className="mt-6 text-[11px] text-subtle">
          Aucun secret, clé de licence, digest de preuve ou URL signée n'est écrit dans ce journal.
        </p>
      </Page>
    </Shell>
  );
}
