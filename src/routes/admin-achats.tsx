import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  RefreshCw,
  ShieldAlert,
  Truck,
  Undo2,
} from "lucide-react";
import { Page, Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";
import type { PurchaseStatus } from "@/content/purchase-order";
import {
  getPaymentProofUrl,
  listPremiumPurchaseOrdersForAdmin,
  reviewPremiumPurchaseOrder,
  type AdminPurchaseOrder,
} from "@/lib/purchase-orders";
import { getAdminActor, getAdminKey, getAdminSessionState } from "@/routes/admin-login";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type Search = { status?: PurchaseStatus; reference?: string };

const FILTERS = ["all", "verification_pending", "payment_verified", "delivered", "rejected", "refunded"] as const;
type Filter = (typeof FILTERS)[number];

export const Route = createFileRoute("/admin-achats")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    status:
      typeof search.status === "string" &&
      [
        "created",
        "instructions_requested",
        "proof_ready",
        "verification_pending",
        "payment_verified",
        "delivered",
        "rejected",
        "refunded",
      ].includes(search.status)
        ? (search.status as PurchaseStatus)
        : undefined,
    reference:
      typeof search.reference === "string" && search.reference.trim().length > 0
        ? search.reference.trim()
        : undefined,
  }),
  component: AdminPurchasesPage,
});

function formatAmount(amount: number, currency: string | null): string {
  if (currency === "EUR") {
    return `${(amount / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €`;
  }
  return `${amount.toLocaleString("fr-FR")} ${currency ?? "Ar"}`;
}

function formatDate(ms: number | null): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleString("fr-FR", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function AdminPurchasesPage() {
  const search = Route.useSearch();
  const [mounted, setMounted] = useState(false);
  const adminKey = mounted ? getAdminKey() : "";
  const sessionState = mounted ? getAdminSessionState() : "none";
  const actor = mounted ? getAdminActor() : "";
  const [orders, setOrders] = useState<AdminPurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actingOn, setActingOn] = useState<string | null>(null);
  const [openingProof, setOpeningProof] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>((search.status as Filter) ?? "all");

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (search.status && search.status !== filter) setFilter(search.status as Filter);
    // Le filtre URL est la source initiale ; les clics suivants pilotent l'état local.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.status]);

  const refresh = useCallback(async () => {
    if (!adminKey) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await listPremiumPurchaseOrdersForAdmin({ data: { adminKey } });
      setOrders(result);
      setForbidden(false);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      const isForbidden = /forbidden/i.test(message);
      setForbidden(isForbidden);
      if (!isForbidden) {
        setError("Impossible de charger les commandes.");
        toast.error("Impossible de charger les commandes");
      }
    } finally {
      setLoading(false);
    }
  }, [adminKey]);

  useEffect(() => {
    if (mounted) void refresh();
  }, [mounted, refresh]);

  async function decide(
    entry: AdminPurchaseOrder,
    decision: "payment_verified" | "delivered" | "rejected" | "refunded",
  ) {
    const reference = entry.purchase.reference;

    if (decision === "rejected") {
      const ok = window.confirm(
        `Rejeter la commande ${reference} ?\n\nCette action est définitive. Vérifie d'abord la transaction dans le canal officiel de l'opérateur.`,
      );
      if (!ok) return;
    }
    if (decision === "refunded") {
      const ok = window.confirm(
        `Rembourser la commande ${reference} et révoquer les licences liées ?\n\nCette action est définitive et révoque l'accès Premium.`,
      );
      if (!ok) return;
    }

    if (!adminKey) {
      setLastResult("Session admin absente : reconnecte-toi.");
      return;
    }
    setActingOn(reference);
    setLastResult(null);
    try {
      const result = await reviewPremiumPurchaseOrder({
        data: { reference, decision, adminKey },
      });
      const message =
        decision === "payment_verified"
          ? `Paiement validé pour ${reference}. La livraison reste une étape distincte.`
          : decision === "delivered"
            ? `Commande ${reference} marquée livrée.`
            : decision === "refunded"
              ? `Commande ${reference} remboursée · ${result.revokedLicenses} licence(s) révoquée(s).`
              : `Commande ${reference} rejetée.`;
      setLastResult(message);
      toast.success(message);
      await refresh();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Action impossible";
      setLastResult(`Échec : ${message}`);
      toast.error(message);
      // L'état serveur a peut-être changé : on relit au lieu de faire confiance au clic.
      await refresh();
    } finally {
      setActingOn(null);
    }
  }

  async function openProof(entry: AdminPurchaseOrder) {
    if (!adminKey) return;
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    setOpeningProof(entry.purchase.reference);
    try {
      const result = await getPaymentProofUrl({
        data: { adminKey, reference: entry.purchase.reference },
      });
      if (tab) tab.location.href = result.url;
      else window.location.assign(result.url);
    } catch (cause) {
      tab?.close();
      toast.error(cause instanceof Error ? cause.message : "Preuve indisponible");
    } finally {
      setOpeningProof(null);
    }
  }

  const visible = useMemo(() => {
    const reference = search.reference;
    return orders.filter((entry) => {
      if (filter !== "all" && entry.purchase.status !== filter) return false;
      if (reference && entry.purchase.reference !== reference) return false;
      return true;
    });
  }, [orders, filter, search.reference]);

  if (!mounted) {
    return (
      <Shell title="Administration des achats">
        <Page className="mx-auto max-w-xl">
          <p className="mt-10 text-sm text-muted">Chargement…</p>
        </Page>
      </Shell>
    );
  }

  if (!adminKey) {
    return (
      <Shell title="Administration des achats">
        <Page className="mx-auto max-w-md">
          <div className="mt-10 text-center">
            <h1 className="font-display text-2xl">
              {sessionState === "expired" ? "Session expirée" : "Accès administrateur"}
            </h1>
            <p className="mt-2 text-sm text-muted">
              Connecte-toi pour valider les paiements et livrer les commandes.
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

  if (forbidden) {
    return (
      <Shell title="Administration des achats">
        <Page className="mx-auto max-w-xl">
          <section className="rounded-[var(--radius-xl)] bg-card p-6 shadow-[var(--shadow-border)]">
            <ShieldAlert className="size-8 text-primary" />
            <h1 className="mt-3 font-display text-2xl font-medium">Accès opérateur requis</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Cette page est réservée aux opérateurs disposant d'une session admin valide
              (email autorisé + mot de passe), ou d'un compte listé dans{" "}
              <code>PURCHASE_ADMIN_USER_IDS</code>. Aucun rôle n'est accordé côté client.
            </p>
            <Link to="/achats" className="mt-4 inline-block text-sm font-medium text-primary">
              Retour aux achats →
            </Link>
          </section>
        </Page>
      </Shell>
    );
  }

  return (
    <Shell title="Administration des achats">
      <Page className="mx-auto max-w-3xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
              Opérateur Premium
            </p>
            <h1 className="mt-1 font-display text-3xl font-medium tracking-tight">
              Validation des achats
            </h1>
            {actor ? (
              <p className="mt-1 text-[11px] text-subtle">
                Opérateur : <span className="font-medium text-muted">{actor}</span>
              </p>
            ) : null}
          </div>
          <Button variant="secondary" disabled={loading} onClick={() => void refresh()}>
            <RefreshCw className={cn("size-4", loading && "animate-spin")} /> Actualiser
          </Button>
        </div>

        <div className="mt-4 flex items-start gap-3 rounded-[var(--radius-lg)] border border-amber-500/30 bg-amber-500/10 p-4">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-500" aria-hidden />
          <div className="text-xs leading-relaxed text-muted">
            <p className="font-medium text-fg">Vérifie la transaction dans le canal officiel.</p>
            <p className="mt-1">
              La référence de transaction affichée doit être retrouvée dans l'espace opérateur
              (MVola / Ariary) avant validation. La preuve est déposée dans un{" "}
              <strong>espace privé</strong> : le bouton « Ouvrir la preuve » génère un lien signé
              de 60 secondes et journalise l'accès. Si aucun fichier n'a été stocké, seul le
              digest SHA-256 est disponible — un digest ne permet pas de lire un reçu.
            </p>
            <p className="mt-1">
              Valider le paiement et marquer livré sont deux étapes distinctes. Le serveur refuse
              toute livraison tant que le paiement n'est pas validé.
            </p>
          </div>
        </div>

        {lastResult ? (
          <p
            role="status"
            className="mt-4 rounded-[var(--radius-lg)] bg-secondary p-3 text-xs text-fg"
          >
            {lastResult}
          </p>
        ) : null}

        {search.reference ? (
          <p className="mt-4 rounded-[var(--radius-lg)] bg-secondary p-3 text-xs text-muted">
            Commande ciblée : <span className="break-all font-mono text-fg">{search.reference}</span>{" "}
            · <Link to="/admin-achats" className="font-medium text-primary hover:underline">retirer le filtre</Link>
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap gap-1.5" aria-label="Filtrer les commandes">
          {FILTERS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={cn(
                "h-9 rounded-full px-3 text-xs transition-colors",
                filter === value
                  ? "bg-primary text-primary-fg"
                  : "bg-card text-muted shadow-[var(--shadow-border)] hover:text-fg",
              )}
            >
              {value === "all" ? "Toutes" : statusLabel(value)}
            </button>
          ))}
        </div>

        {loading && orders.length === 0 ? <p className="mt-6 text-sm text-muted">Chargement…</p> : null}
        {error ? <p className="mt-6 text-sm text-red-500">{error}</p> : null}
        {!loading && visible.length === 0 ? (
          <div className="mt-6 rounded-[var(--radius-lg)] bg-card p-5 text-center shadow-[var(--shadow-border)]">
            <CheckCircle2 className="mx-auto size-6 text-emerald-500" aria-hidden />
            <p className="mt-2 text-sm font-medium">Aucune commande dans ce filtre</p>
            <p className="mt-1 text-xs text-muted">
              {filter === "all"
                ? "Aucune commande enregistrée pour le moment."
                : "Rien à traiter dans cette catégorie. Actualise pour vérifier à nouveau."}
            </p>
          </div>
        ) : null}

        <div className="mt-6 space-y-4">
          {visible.map((entry) => (
            <AdminOrderCard
              key={entry.purchase.reference}
              entry={entry}
              busy={actingOn === entry.purchase.reference}
              openingProof={openingProof === entry.purchase.reference}
              onDecision={decide}
              onOpenProof={openProof}
            />
          ))}
        </div>
      </Page>
    </Shell>
  );
}

function AdminOrderCard({
  entry,
  busy,
  openingProof,
  onDecision,
  onOpenProof,
}: {
  entry: AdminPurchaseOrder;
  busy: boolean;
  openingProof: boolean;
  onDecision: (
    entry: AdminPurchaseOrder,
    decision: "payment_verified" | "delivered" | "rejected" | "refunded",
  ) => Promise<void>;
  onOpenProof: (entry: AdminPurchaseOrder) => Promise<void>;
}) {
  const { purchase } = entry;
  const pendingSince =
    purchase.status === "verification_pending"
      ? (entry.paymentSubmittedAt ?? purchase.updatedAt)
      : null;

  return (
    <article className="rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{purchase.label}</p>
          <p className="mt-1 break-all font-mono text-xs text-muted">{purchase.reference}</p>
          <p className="mt-1 text-xs text-muted">
            Produit : <span className="font-mono">{purchase.product}</span> · Optimus ID :{" "}
            {entry.optimusId}
          </p>
        </div>
        <div className="text-right">
          <p className="font-medium">{formatAmount(purchase.amount, entry.currency)}</p>
          <span
            className={cn(
              "mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium",
              purchase.status === "verification_pending" && "bg-amber-500/15 text-amber-500",
              purchase.status === "payment_verified" && "bg-emerald-500/15 text-emerald-500",
              purchase.status === "delivered" && "bg-primary-soft text-primary",
              purchase.status === "rejected" && "bg-red-500/15 text-red-500",
              purchase.status === "refunded" && "bg-secondary text-muted",
            )}
          >
            {statusLabel(purchase.status)}
          </span>
        </div>
      </div>

      <div className="mt-4 grid gap-2 rounded-[var(--radius-lg)] bg-secondary p-3 text-xs sm:grid-cols-2">
        <p>
          <span className="text-muted">Opérateur :</span> {entry.paymentProvider ?? "—"}
        </p>
        <p>
          <span className="text-muted">Référence transaction :</span>{" "}
          <span className="break-all font-mono">{entry.paymentReference ?? "—"}</span>
        </p>
        <p>
          <span className="text-muted">Créée le :</span> {formatDate(purchase.createdAt)}
        </p>
        <p>
          <span className="text-muted">Dernière action :</span> {formatDate(purchase.updatedAt)}
        </p>
        {pendingSince ? (
          <p className="sm:col-span-2">
            <span className="text-muted">En attente de vérification depuis :</span>{" "}
            {formatDate(pendingSince)}
          </p>
        ) : null}
        <p className="sm:col-span-2">
          <span className="text-muted">Preuve :</span>{" "}
          {entry.proofAvailable
            ? "fichier privé stocké — lien signé de 60 s"
            : entry.proofDigest
              ? "digest SHA-256 seul (aucun fichier stocké — non consultable)"
              : "aucune preuve enregistrée"}
        </p>
        <p className="sm:col-span-2 font-mono text-[10px] text-subtle">
          Digest : {entry.proofDigest ? `${entry.proofDigest.slice(0, 16)}…` : "—"}
        </p>
        {entry.proofAvailable ? (
          <div className="sm:col-span-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={openingProof}
              onClick={() => void onOpenProof(entry)}
            >
              <FileText className="size-4" />
              {openingProof ? "Ouverture…" : "Ouvrir la preuve (60 s)"}
            </Button>
          </div>
        ) : null}
      </div>

      <p className="mt-3 flex items-center gap-1.5 text-[11px] text-subtle">
        <Clock className="size-3" aria-hidden />
        Vérifier la transaction dans le canal officiel avant toute validation.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {purchase.status === "verification_pending" ? (
          <>
            <Button disabled={busy} onClick={() => void onDecision(entry, "payment_verified")}>
              <CheckCircle2 className="size-4" /> Valider le paiement
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void onDecision(entry, "rejected")}
            >
              Rejeter
            </Button>
          </>
        ) : null}
        {purchase.status === "payment_verified" ? (
          <>
            <Button disabled={busy} onClick={() => void onDecision(entry, "delivered")}>
              <Truck className="size-4" /> Marquer livré
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void onDecision(entry, "rejected")}
            >
              Rejeter
            </Button>
          </>
        ) : null}
        {purchase.status === "delivered" ? (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void onDecision(entry, "refunded")}
          >
            <Undo2 className="size-4" /> Rembourser et révoquer
          </Button>
        ) : null}
      </div>
    </article>
  );
}

function statusLabel(status: PurchaseStatus): string {
  const labels: Record<PurchaseStatus, string> = {
    created: "Commande créée",
    instructions_requested: "Instructions reçues",
    proof_ready: "Preuve prête",
    verification_pending: "Paiement à vérifier",
    payment_verified: "Paiement vérifié",
    delivered: "Livré",
    rejected: "Rejeté",
    refunded: "Remboursé",
  };
  return labels[status];
}
