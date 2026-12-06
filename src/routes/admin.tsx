import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileWarning,
  KeyRound,
  Layers3,
  LayoutDashboard,
  Lock,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { Page, Shell } from "@/components/shell";
import { getAdminActor, getAdminKey, getAdminSessionState } from "@/routes/admin-login";
import { getAdminOverview } from "@/lib/admin/overview";
import {
  actionableCount,
  emptyCounts,
  type AdminOverview,
  type AdminOverviewCounts,
  type AdminWorkDomain,
  type AdminWorkItem,
} from "@/lib/admin/overview-model";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/admin")({ component: AdminHubPage });

type CountCard = {
  key: keyof AdminOverviewCounts;
  label: string;
  empty: string;
  href: string;
  Icon: typeof LayoutDashboard;
  tone: "amber" | "red" | "emerald" | "primary";
};

const COUNT_CARDS: CountCard[] = [
  {
    key: "paymentsToVerify",
    label: "Paiements à vérifier",
    empty: "Aucun paiement en attente de vérification.",
    href: "/admin-achats?status=verification_pending",
    Icon: Clock,
    tone: "amber",
  },
  {
    key: "newReports",
    label: "Signalements nouveaux",
    empty: "Aucun nouveau signalement.",
    href: "/admin-reports?status=new",
    Icon: FileWarning,
    tone: "red",
  },
  {
    key: "ordersToDeliver",
    label: "Commandes payées à livrer",
    empty: "Aucune commande payée en attente de livraison.",
    href: "/admin-achats?status=payment_verified",
    Icon: Truck,
    tone: "emerald",
  },
];

const DOMAIN_LABEL: Record<AdminWorkDomain, string> = {
  paiement: "Paiement",
  livraison: "Livraison",
  signalement: "Signalement",
  licence: "Licence",
};

const DOMAIN_STYLE: Record<AdminWorkDomain, string> = {
  paiement: "bg-amber-500/15 text-amber-500",
  livraison: "bg-emerald-500/15 text-emerald-500",
  signalement: "bg-red-500/15 text-red-500",
  licence: "bg-primary-soft text-primary",
};

function timeAgo(ms: number, now: number): string {
  const diff = Math.max(0, now - ms);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  return `il y a ${days} j`;
}

function AdminHubPage() {
  const [mounted, setMounted] = useState(false);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setMounted(true), []);

  const adminKey = mounted ? getAdminKey() : "";
  const actor = mounted ? getAdminActor() : "";
  const sessionState = mounted ? getAdminSessionState() : "none";

  const refresh = useCallback(async () => {
    if (!adminKey) return;
    setLoading(true);
    setError(null);
    try {
      const result = await getAdminOverview({ data: { adminKey } });
      setOverview(result);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setError(/forbidden/i.test(message) ? "Session admin invalide." : "Impossible de charger le cockpit.");
      if (!/forbidden/i.test(message)) toast.error("Cockpit indisponible");
    } finally {
      setLoading(false);
    }
  }, [adminKey]);

  useEffect(() => {
    if (adminKey) void refresh();
  }, [adminKey, refresh]);

  if (!mounted) {
    return (
      <Shell title="Admin">
        <Page className="mx-auto max-w-md">
          <p className="mt-10 text-center text-sm text-muted">Vérification de la session…</p>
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
            <Lock className="mx-auto size-8 text-amber-500" aria-hidden />
            <h1 className="mt-4 font-display text-2xl">
              {expired ? "Session expirée" : "Accès administrateur"}
            </h1>
            <p className="mt-2 text-sm text-muted">
              {expired
                ? "Ta session a expiré après 7 jours. Reconnecte-toi pour continuer."
                : "Connecte-toi d'abord pour accéder au back-office."}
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

  const counts = overview?.counts ?? emptyCounts();
  const total = actionableCount(counts);

  return (
    <Shell title="Back-office">
      <Page className="mx-auto max-w-3xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-[var(--radius-md)] bg-primary-soft text-primary">
              <LayoutDashboard className="size-5" aria-hidden />
            </span>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
                Fondation Optimus
              </p>
              <h1 className="font-display text-2xl font-medium tracking-tight">Cockpit</h1>
              {actor ? (
                <p className="mt-0.5 text-[11px] text-subtle">
                  Opérateur : <span className="font-medium text-muted">{actor}</span>
                </p>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            aria-label="Actualiser le cockpit"
            className="flex size-10 items-center justify-center rounded-full bg-secondary text-muted transition-colors hover:text-fg disabled:opacity-50"
          >
            <RefreshCw className={cn("size-4", loading && "animate-spin")} aria-hidden />
          </button>
        </div>

        <p className="mt-3 text-sm text-muted">
          {overview
            ? total > 0
              ? `${total} élément${total > 1 ? "s" : ""} à traiter. Compteurs lus sur le serveur.`
              : "Rien à traiter pour le moment. Compteurs lus sur le serveur."
            : "Chargement des compteurs réels…"}
        </p>

        {error ? (
          <div className="mt-5 flex items-start gap-3 rounded-[var(--radius-lg)] border border-red-500/30 bg-red-500/10 p-4">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-red-500" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-red-500">{error}</p>
              <button
                type="button"
                onClick={() => void refresh()}
                className="mt-2 text-xs font-medium text-primary underline-offset-4 hover:underline"
              >
                Réessayer
              </button>
            </div>
          </div>
        ) : null}

        <section className="mt-6 grid gap-3 sm:grid-cols-2" aria-label="Compteurs opérationnels">
          {COUNT_CARDS.map((card) => (
            <CountTile key={card.key} card={card} value={counts[card.key]} loading={loading && !overview} />
          ))}

          <a
            href="/admin-licences?filter=expired"
            className="rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)] transition-colors hover:bg-secondary"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-medium text-muted">Licences expirées</p>
              <KeyRound className="size-4 text-red-500" aria-hidden />
            </div>
            <p className="mt-2 font-mono text-3xl tabular-nums text-red-500">{counts.licencesExpired}</p>
            <p className="mt-1 text-[11px] text-subtle">
              {counts.licencesExpired === 0 ? "Aucune licence expirée." : "Ouvrir les licences expirées →"}
            </p>
          </a>

          <a
            href="/admin-licences?filter=expiring"
            className="rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)] transition-colors hover:bg-secondary"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-medium text-muted">Licences expirant bientôt (14 j)</p>
              <Clock className="size-4 text-amber-500" aria-hidden />
            </div>
            <p className="mt-2 font-mono text-3xl tabular-nums text-amber-500">
              {counts.licencesExpiringSoon}
            </p>
            <p className="mt-1 text-[11px] text-subtle">
              {counts.licencesExpiringSoon === 0
                ? "Aucune licence n'expire dans les 14 jours."
                : "Ouvrir les licences à renouveler →"}
            </p>
          </a>
        </section>

        <section className="mt-8" aria-label="File à traiter">
          <div className="flex items-center gap-2">
            <AlertTriangle className="size-4 text-amber-500" aria-hidden />
            <h2 className="font-display text-lg font-medium">À traiter</h2>
            <span className="text-[11px] text-subtle">du plus ancien au plus récent</span>
          </div>

          {loading && !overview ? (
            <p className="mt-4 text-sm text-muted">Chargement…</p>
          ) : !overview ? (
            <p className="mt-4 text-sm text-muted">
              Impossible d'afficher la file tant que les compteurs ne sont pas chargés.
            </p>
          ) : overview.queue.length === 0 ? (
            <div className="mt-4 rounded-[var(--radius-lg)] bg-card p-5 text-center shadow-[var(--shadow-border)]">
              <CheckCircle2 className="mx-auto size-6 text-emerald-500" aria-hidden />
              <p className="mt-2 text-sm font-medium">Aucun élément à traiter</p>
              <p className="mt-1 text-xs text-muted">
                Les quatre files sont vides à cet instant. Actualise pour vérifier à nouveau.
              </p>
            </div>
          ) : (
            <ul className="mt-4 space-y-2">
              {overview.queue.map((item, index) => (
                <WorkRow key={`${item.domain}-${index}-${item.id}`} item={item} now={overview.generatedAt} />
              ))}
            </ul>
          )}
        </section>

        {overview ? (
          <details className="mt-8 rounded-[var(--radius-lg)] bg-card p-4 text-xs text-muted shadow-[var(--shadow-border)]">
            <summary className="cursor-pointer font-medium text-fg">
              Limites connues de cet outil ({overview.warnings.length})
            </summary>
            <ul className="mt-3 list-disc space-y-2 pl-4 leading-relaxed">
              {overview.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </details>
        ) : null}

        <section className="mt-8" aria-label="Modules">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">Modules</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <Link
              to="/admin-achats"
              className="flex items-center gap-3 rounded-[var(--radius-lg)] bg-card p-4 shadow-[var(--shadow-border)] transition-colors hover:bg-secondary"
            >
              <ShoppingBag className="size-4 text-emerald-500" aria-hidden />
              <span className="text-sm">Achats premium</span>
            </Link>
            <Link
              to="/admin-reports"
              className="flex items-center gap-3 rounded-[var(--radius-lg)] bg-card p-4 shadow-[var(--shadow-border)] transition-colors hover:bg-secondary"
            >
              <FileWarning className="size-4 text-amber-500" aria-hidden />
              <span className="text-sm">Signalements</span>
            </Link>
            <Link
              to="/admin-licences"
              className="flex items-center gap-3 rounded-[var(--radius-lg)] bg-card p-4 shadow-[var(--shadow-border)] transition-colors hover:bg-secondary"
            >
              <KeyRound className="size-4 text-primary" aria-hidden />
              <span className="text-sm">Licences</span>
            </Link>
            <Link
              to="/admin-decks"
              className="flex items-center gap-3 rounded-[var(--radius-lg)] bg-card p-4 shadow-[var(--shadow-border)] transition-colors hover:bg-secondary"
            >
              <Layers3 className="size-4 text-primary" aria-hidden />
              <span className="text-sm">Decks</span>
            </Link>
            <Link
              to="/admin-journal"
              className="flex items-center gap-3 rounded-[var(--radius-lg)] bg-card p-4 shadow-[var(--shadow-border)] transition-colors hover:bg-secondary"
            >
              <ScrollText className="size-4 text-primary" aria-hidden />
              <span className="text-sm">Journal d'audit</span>
            </Link>
          </div>
        </section>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-2 text-[11px] text-subtle">
          <span>Fondation Optimus · v1.0</span>
          <Link to="/admin-login" className="inline-flex items-center gap-1 hover:text-fg">
            <Lock className="size-3" aria-hidden /> Changer de session
          </Link>
        </div>
      </Page>
    </Shell>
  );
}

function CountTile({
  card,
  value,
  loading,
}: {
  card: CountCard;
  value: number;
  loading: boolean;
}) {
  const Icon = card.Icon;
  const tone =
    card.tone === "amber"
      ? "text-amber-500"
      : card.tone === "red"
        ? "text-red-500"
        : card.tone === "emerald"
          ? "text-emerald-500"
          : "text-primary";
  const empty = value === 0;
  return (
    <a
      href={card.href}
      className={cn(
        "rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)] transition-colors hover:bg-secondary",
        empty && "opacity-90",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-muted">{card.label}</p>
        <Icon className={cn("size-4", tone)} aria-hidden />
      </div>
      <p className={cn("mt-2 font-mono text-3xl tabular-nums", tone)}>
        {loading ? "…" : value}
      </p>
      <p className="mt-1 text-[11px] text-subtle">
        {loading ? "Lecture en cours" : empty ? card.empty : "Ouvrir la liste filtrée →"}
      </p>
    </a>
  );
}

function WorkRow({ item, now }: { item: AdminWorkItem; now: number }) {
  return (
    <li>
      <a
        href={item.href}
        className="flex items-start gap-3 rounded-[var(--radius-lg)] bg-card p-3 shadow-[var(--shadow-border)] transition-colors hover:bg-secondary"
      >
        <span
          className={cn(
            "mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium",
            DOMAIN_STYLE[item.domain],
          )}
        >
          {DOMAIN_LABEL[item.domain]}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{item.title}</span>
            {item.urgent ? (
              <span className="rounded-full bg-red-500/15 px-1.5 py-0.5 text-[10px] font-medium text-red-500">
                &gt; 2 jours
              </span>
            ) : null}
          </span>
          <span className="mt-0.5 block truncate text-xs text-muted">{item.detail}</span>
        </span>
        <span className="shrink-0 text-right text-[10px] text-subtle">{timeAgo(item.since, now)}</span>
      </a>
    </li>
  );
}
