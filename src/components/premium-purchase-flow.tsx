import { useEffect, useState, type ChangeEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  FileCheck2,
  Layers3,
  ReceiptText,
  Send,
  ShieldAlert,
  Upload,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getDeviceEncryptionIdentity,
  type DeviceEncryptionIdentity,
} from "@/content/device-encryption";
import {
  ALL_SPECIALTIES,
  billingIntervalForAmount,
  fulfillmentRequestMessage,
  orderAmount,
  orderLabel,
  orderProduct,
  PREMIUM_SPECIALTIES,
  type PremiumOffer,
  type PremiumOrder,
  type PremiumPurchase,
  type PremiumSpecialtyId,
} from "@/content/purchase-order";
import { formatPrice, PRICES_MGA, SUBSCRIPTION_MONTHS } from "@/content/pricing";
import type { BillingInterval } from "@/content/international";
import type { Profile } from "@/core/types";
import { useAppUser } from "@/hooks/useAppUser";
import { authEnabled } from "@/lib/auth/client";
import { isSupabaseConfigured } from "@/lib/supabase";
import {
  advancePremiumPurchaseOrder,
  createPremiumPurchaseOrder,
  createAriariCheckout,
  getPremiumPaymentInstructions,
  getPurchaseLicense,
  type PremiumPaymentInstructions,
} from "@/lib/purchase-orders";
import { formatSubscriptionEnd } from "@/lib/cloud/subscription";
import { useOptimus } from "@/state/store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type ShareOutcome = "shared" | "copied" | "cancelled";

/**
 * Écart entre trois mois payés au mois et le trimestre — affiché, jamais saisi :
 * il se recalcule tout seul si le tarif change dans `pricing.ts`.
 */
const SUBSCRIPTION_SAVINGS_MGA =
  PRICES_MGA.subscriptionMonth * SUBSCRIPTION_MONTHS - PRICES_MGA.subscriptionQuarter;

function newClientRequestId(): string {
  return globalThis.crypto.randomUUID();
}

async function shareOrCopy(title: string, text: string, files: File[] = []): Promise<ShareOutcome> {
  try {
    const canShareFiles =
      files.length > 0 && navigator.canShare?.({ files }) && typeof navigator.share === "function";
    if (typeof navigator.share === "function" && (files.length === 0 || canShareFiles)) {
      await navigator.share({ title, text, files: canShareFiles ? files : undefined });
      return "shared";
    }
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    throw error;
  }
}

async function fileSha256(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function paymentInstructionsMessage(instructions: PremiumPaymentInstructions): string {
  return [
    "PAIEMENT OPTIMUS",
    `Commande : ${instructions.orderReference}`,
    `Produit : ${instructions.product}`,
    `Montant exact : ${instructions.amount.toLocaleString("fr-FR")} Ar`,
    `Opérateur : ${instructions.provider ?? "Non configuré"}`,
    `Numéro officiel : ${instructions.destination ?? "Non configuré"}`,
    ...(instructions.accountName ? [`Titulaire : ${instructions.accountName}`] : []),
    ...(instructions.note ? [`Instruction : ${instructions.note}`] : []),
    "Conservez la référence de transaction Mobile Money après paiement.",
  ].join("\n");
}

/** Spécialité réellement sélectionnable (une commande d'abonnement porte `all`). */
function specialtyOf(
  purchase?: PremiumPurchase,
  fallback?: PremiumSpecialtyId,
): PremiumSpecialtyId {
  const id = purchase?.specialty;
  return PREMIUM_SPECIALTIES.some((item) => item.id === id)
    ? (id as PremiumSpecialtyId)
    : (fallback ?? "neurologie");
}

export function PremiumPurchaseFlow({
  profile,
  initialPurchase,
  initialOffer,
  initialSpecialty,
  initialInterval,
  onRemember,
  onPurchaseUpdated,
}: {
  profile: Profile;
  initialPurchase?: PremiumPurchase;
  /** Offre pré-sélectionnée : `/pro` ouvre directement l'abonnement. */
  initialOffer?: PremiumOffer;
  initialSpecialty?: PremiumSpecialtyId;
  /**
   * Cadence pré-sélectionnée de l'abonnement (`?interval=month|quarter`).
   * Absente ⇒ trimestre, l'offre mise en avant.
   */
  initialInterval?: BillingInterval;
  onRemember: (message: string) => void;
  onPurchaseUpdated: (purchase: PremiumPurchase) => void;
}) {
  /**
   * Identité unique : Supabase quand il est configuré, repli Better Auth sinon.
   * Avant, ce composant interrogeait `useCurrentUserState()` (Better Auth) alors
   * que la porte d'entrée authentifiait par Supabase : un utilisateur connecté
   * lisait donc « Connexion requise » ici — la double authentification.
   */
  const { user, isPending: authPending } = useAppUser();
  const ensureOptimusIdentity = useOptimus((state) => state.ensureOptimusIdentity);
  const [purchase, setPurchase] = useState<PremiumPurchase | undefined>(initialPurchase);
  const [step, setStep] = useState<1 | 2 | 3>(() => {
    if (!initialPurchase) return 1;
    return initialPurchase.status === "created" || initialPurchase.status === "instructions_requested"
      ? 2
      : 3;
  });
  const [offer, setOffer] = useState<PremiumOffer>(
    initialPurchase?.offer ?? initialOffer ?? "specialty",
  );
  const [specialty, setSpecialty] = useState<PremiumSpecialtyId>(() =>
    specialtyOf(initialPurchase, initialSpecialty),
  );
  const [deckNumber, setDeckNumber] = useState(initialPurchase?.deckNumber ?? 1);
  /**
   * Cadence de l'abonnement. Elle vient de `?interval=` (lien depuis `/tarifs`)
   * et se choisit ici aussi ; elle n'existe QUE pour l'offre `subscription`.
   */
  const [interval, setIntervalState] = useState<BillingInterval>(() => {
    // Une commande d'abonnement REPRISE fait foi sur le lien : sa cadence se
    // relit dans son montant (aucune colonne `interval` en base).
    if (initialPurchase?.offer === "subscription") {
      return initialPurchase.interval ?? billingIntervalForAmount(initialPurchase.amount, "MGA");
    }
    return initialInterval ?? "quarter";
  });
  const [clientRequestId] = useState(newClientRequestId);
  const [proof, setProof] = useState<File | null>(null);
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentInstructions, setPaymentInstructions] = useState<PremiumPaymentInstructions | null>(null);
  const [manualShareReady, setManualShareReady] = useState(false);
  const [deviceIdentity, setDeviceIdentity] = useState<DeviceEncryptionIdentity | null>(null);
  const [creating, setCreating] = useState(false);
  const [sending, setSending] = useState(false);

  const reference = purchase?.reference ?? "";
  // Un abonnement n'a pas de spécialité : on garde la sentinelle aussi dans
  // l'ordre LOCAL, sinon le récapitulatif afficherait une spécialité choisie
  // par défaut que le serveur n'a pas enregistrée.
  const order: PremiumOrder = {
    reference,
    offer,
    specialty: offer === "subscription" ? ALL_SPECIALTIES : specialty,
    deckNumber,
    // La cadence ne s'applique qu'à l'abonnement : `orderAmount()` la lit pour
    // facturer 15 000 Ar (mois) ou 35 000 Ar (trimestre).
    interval,
  };

  /**
   * Corps transmis au serveur.
   *
   * Un abonnement ne porte ni spécialité ni module — le serveur normalise ces
   * champs ; il porte en revanche sa CADENCE, qui décide du montant facturé
   * (15 000 Ar le mois, 35 000 Ar le trimestre). Une offre à l'unité n'a pas de
   * cadence : son champ `interval` n'aurait aucun sens.
   */
  const orderBase =
    offer === "subscription"
      ? { clientRequestId, offer }
      : { clientRequestId, offer, specialty, deckNumber };
  const orderCommand =
    offer === "subscription" ? { ...orderBase, interval } : orderBase;

  useEffect(() => {
    if (profile.optimusId === "OM-GUEST") return;
    void getDeviceEncryptionIdentity().then(setDeviceIdentity);
  }, [profile.optimusId]);

  function rememberServerPurchase(next: PremiumPurchase) {
    /**
     * La cadence n'est PAS persistée en base (aucune migration au Lot 1) : la
     * commande relue retrouve donc sa cadence dans son MONTANT, via
     * `billingIntervalForAmount()`. Sans ça, un abonnement mensuel afficherait
     * « 35 000 Ar » au récapitulatif des étapes 2 et 3.
     */
    const purchaseWithInterval: PremiumPurchase =
      next.offer === "subscription"
        ? { ...next, interval: next.interval ?? billingIntervalForAmount(next.amount, "MGA") }
        : next;
    setPurchase(purchaseWithInterval);
    setOffer(purchaseWithInterval.offer);
    setSpecialty(specialtyOf(purchaseWithInterval, specialty));
    setDeckNumber(purchaseWithInterval.deckNumber);
    setIntervalState(purchaseWithInterval.interval ?? interval);
    onPurchaseUpdated(purchaseWithInterval);
  }

  async function createOrder() {
    if (!user || user.isDevFallback) {
      toast.error("Connectez-vous pour commander.");
      return;
    }
    if (profile.optimusId === "OM-GUEST") {
      await ensureOptimusIdentity({ displayName: user.displayName ?? "Étudiant" });
    }
    setCreating(true);
    try {
      // Le serveur normalise (spécialité `all` + module 1 pour un abonnement) :
      // on n'envoie que ce qui a un sens pour l'offre choisie.
      const created = await createPremiumPurchaseOrder({ data: orderCommand });
      rememberServerPurchase(created);
      setStep(2);
      toast.success(`Commande ${created.reference} créée`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible de créer la commande");
    } finally {
      setCreating(false);
    }
  }

  async function createAriariOrder() {
    if (!user || user.isDevFallback) {
      toast.error("Connectez-vous pour commander.");
      return;
    }
    setCreating(true);
    try {
      const result = await createAriariCheckout({ data: orderCommand });
      toast.success("Redirection vers Ariari…");
      window.location.href = result.paymentUrl;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible de créer le paiement Mobile Money");
    } finally {
      setCreating(false);
    }
  }

  async function requestPaymentInstructions() {
    if (!purchase) return;
    try {
      const result = await getPremiumPaymentInstructions({ data: { reference: purchase.reference } });
      rememberServerPurchase(result.purchase);
      setPaymentInstructions(result.instructions);
      if (!result.instructions.configured) {
        toast.error("Le paiement n’est pas encore ouvert sur ce déploiement. Ne payez rien pour l’instant.");
        return;
      }
      toast.success("Coordonnées officielles chargées depuis le serveur");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible de charger les instructions");
    }
  }

  async function copyPaymentInstructions() {
    if (!paymentInstructions?.configured) return;
    const message = paymentInstructionsMessage(paymentInstructions);
    try {
      const outcome = await shareOrCopy("Paiement Optimus", message);
      if (outcome === "cancelled") return;
      onRemember(message);
      toast.success(outcome === "shared" ? "Instructions partagées" : "Instructions copiées");
    } catch {
      toast.error("Impossible de partager les instructions");
    }
  }

  function continueAfterInstructions() {
    if (!paymentInstructions?.configured) {
      toast.error("Chargez d’abord les coordonnées Mobile Money officielles.");
      return;
    }
    setStep(3);
  }

  async function markProofReady(file: File | null) {
    setProof(file);
    setManualShareReady(false);
    if (!file || !purchase) return;
    try {
      if (purchase.status === "created") {
        toast.error("Chargez d’abord les instructions de paiement officielles.");
        return;
      }
      if (purchase.status === "instructions_requested") {
        const updated = await advancePremiumPurchaseOrder({
          data: { reference: purchase.reference, status: "proof_ready" },
        });
        rememberServerPurchase(updated);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Preuve non enregistrée");
    }
  }

  async function submitVerification(current: PremiumPurchase, proofDigest: string) {
    if (!deviceIdentity) return;
    const updated = await advancePremiumPurchaseOrder({
      data: {
        reference: current.reference,
        status: "verification_pending",
        proofAttached: true,
        proofDigest,
        paymentReference,
        device: {
          deviceId: profile.deviceId,
          deviceKeyId: deviceIdentity.keyId,
          publicKey: deviceIdentity.publicKey,
        },
      },
    });
    rememberServerPurchase(updated);
    setManualShareReady(false);
    toast.success("Commande transmise pour vérification");
  }

  /**
   * Dépose la preuve dans le stockage PRIVÉ. Le digest renvoyé est calculé par
   * le serveur à partir des octets reçus — il ne provient jamais du navigateur.
   * En cas d'échec, on retombe sur le partage manuel et le digest local.
   */
  async function uploadProof(
    reference: string,
    file: File,
  ): Promise<{ ok: true; digest: string } | { ok: false; reason: string }> {
    const form = new FormData();
    form.append("reference", reference);
    form.append("file", file);
    const headers: Record<string, string> = {};
    try {
      const { getFreshAccessToken } = await import("@/lib/cloud/session");
      const token = await getFreshAccessToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      /* cookie de session same-origin : le serveur le lira de toute façon */
    }
    let response: Response;
    try {
      response = await fetch("/api/purchase-proof", { method: "POST", body: form, headers });
    } catch {
      return { ok: false, reason: "unavailable" };
    }
    const payload = (await response.json().catch(() => null)) as
      | { digest?: unknown; error?: unknown }
      | null;
    if (response.ok && typeof payload?.digest === "string") {
      return { ok: true, digest: payload.digest };
    }
    if (response.status === 409 && payload?.error === "proof_already_used") {
      return { ok: false, reason: "already_used" };
    }
    if (response.status === 503) return { ok: false, reason: "unavailable" };
    return { ok: false, reason: "error" };
  }

  async function sendProof() {
    if (!proof || !deviceIdentity || !purchase) return;
    if (paymentReference.trim().length < 6) {
      toast.error("Saisissez la référence de transaction Mobile Money.");
      return;
    }
    setSending(true);
    try {
      let current = purchase;
      if (current.status === "instructions_requested") {
        current = await advancePremiumPurchaseOrder({
          data: { reference: current.reference, status: "proof_ready" },
        });
        rememberServerPurchase(current);
      }
      if (current.status !== "proof_ready") {
        throw new Error("Cette commande n’est pas prête pour la vérification.");
      }

      const uploaded = await uploadProof(current.reference, proof);
      if (uploaded.ok) {
        await submitVerification(current, uploaded.digest);
        return;
      }
      if (uploaded.reason === "already_used") {
        toast.error("Cette preuve a déjà été utilisée pour une autre commande.");
        return;
      }

      const proofDigest = await fileSha256(proof);
      if (manualShareReady) {
        await submitVerification(current, proofDigest);
        return;
      }

      const message = fulfillmentRequestMessage(
        current,
        {
          optimusId: profile.optimusId,
          deviceId: profile.deviceId,
          deviceKeyId: deviceIdentity.keyId,
          publicKey: deviceIdentity.publicKey,
        },
        paymentReference.trim(),
      );
      const outcome = await shareOrCopy("Commande Optimus payée", message, [proof]);
      if (outcome === "cancelled") return;
      onRemember(message);
      if (outcome === "copied") {
        setManualShareReady(true);
        toast.success("Demande copiée. Joignez la preuve au message, envoyez-la, puis confirmez ici.");
        return;
      }

      await submitVerification(current, proofDigest);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Partage impossible — réessayez");
    } finally {
      setSending(false);
    }
  }

  if (authPending) {
    return (
      <section className="rounded-[var(--radius-xl)] bg-card p-5 text-sm text-muted shadow-[var(--shadow-border)]">
        Vérification du compte…
      </section>
    );
  }

  /**
   * Une commande exige une identité SERVEUR vérifiable. `isSupabaseConfigured`
   * couvre la production ; `authEnabled` ne subsiste que pour un déploiement
   * historique sans Supabase (bac à sable).
   */
  if (!user || user.isDevFallback || (!isSupabaseConfigured && !authEnabled)) {
    return (
      <section className="rounded-[var(--radius-xl)] bg-card p-5 shadow-[var(--shadow-border)]">
        <h2 className="font-display text-xl font-medium">Connexion requise pour un achat Premium</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Les cours gratuits restent disponibles hors ligne. Une commande payante doit être
          rattachée à un compte serveur afin que le montant, le statut et la livraison ne puissent
          pas être falsifiés depuis l’appareil.
        </p>
        <Link
          to="/login"
          className="mt-4 inline-flex h-11 items-center justify-center rounded-[var(--radius-md)] bg-primary px-4 text-sm font-medium text-primary-fg"
        >
          Se connecter
        </Link>
      </section>
    );
  }

  if (profile.optimusId === "OM-GUEST") {
    return (
      <section className="rounded-[var(--radius-xl)] bg-card p-5 shadow-[var(--shadow-border)]">
        <h2 className="font-display text-xl font-medium">Finalisation du compte Optimus</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Votre session est connectée. Il reste à générer l&apos;identité Optimus de cet appareil,
          qui rattachera la commande à votre compte.
        </p>
        <Button
          className="mt-4"
          onClick={() => ensureOptimusIdentity({ displayName: user.displayName })}
        >
          Finaliser mon identité Optimus
        </Button>
        <p className="mt-2 text-xs text-muted">
          Générée localement sur cet appareil — aucune donnée n&apos;est envoyée.
        </p>
      </section>
    );
  }

  if (purchase?.status === "verification_pending") {
    return <ServerStatusCard purchase={purchase} title="Paiement en vérification" detail="La référence de transaction et l’empreinte de la preuve sont enregistrées. La validation est maintenant exclusivement côté serveur." />;
  }

  if (purchase?.status === "payment_verified") {
    return <ServerStatusCard purchase={purchase} title="Paiement vérifié" detail="Le paiement a été validé côté serveur. Le contenu Premium peut maintenant être préparé et livré pour cet appareil." />;
  }

  if (purchase?.status === "delivered") {
    return <DeliveredPurchaseCard purchase={purchase} />;
  }

  if (purchase?.status === "rejected" || purchase?.status === "refunded") {
    return (
      <section className="rounded-[var(--radius-xl)] bg-card p-5 shadow-[var(--shadow-border)]">
        <ShieldAlert className="size-8 text-primary" />
        <h2 className="mt-3 font-display text-2xl font-medium">
          {purchase.status === "refunded" ? "Commande remboursée" : "Commande rejetée"}
        </h2>
        <p className="mt-2 text-sm text-muted">
          Référence : {purchase.reference}. Ce statut provient du registre serveur et ne peut pas
          être modifié localement.
        </p>
        <Link to="/achats" className="mt-4 inline-block text-sm font-medium text-primary">
          Voir mes commandes →
        </Link>
      </section>
    );
  }

  return (
    <section>
      <PurchaseSteps current={step} />

      {step === 1 ? (
        <div className="mt-5 space-y-4">
          <div aria-label="Choisir une offre" className="grid gap-3 sm:grid-cols-3" role="radiogroup">
            <OfferCard
              active={offer === "subscription"}
              title={`Abonnement ${SUBSCRIPTION_MONTHS} mois`}
              detail="Tout le catalogue Premium, sans limite"
              price={formatPrice(
                interval === "month"
                  ? PRICES_MGA.subscriptionMonth
                  : PRICES_MGA.subscriptionQuarter,
                "MGA",
              )}
              badge={
                SUBSCRIPTION_SAVINGS_MGA > 0
                  ? `Économisez ${formatPrice(SUBSCRIPTION_SAVINGS_MGA, "MGA")}`
                  : undefined
              }
              recommended
              onClick={() => setOffer("subscription")}
            />
            <OfferCard
              active={offer === "specialty"}
              title="Spécialité"
              detail="Tout le contenu d'une spécialité"
              price={formatPrice(PRICES_MGA.specialty, "MGA")}
              onClick={() => setOffer("specialty")}
            />
            <OfferCard
              active={offer === "deck"}
              title="1 module"
              detail="Une étape de parcours"
              price={formatPrice(PRICES_MGA.deck, "MGA")}
              onClick={() => setOffer("deck")}
            />
          </div>

          <div className="rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)]">
            {offer === "subscription" ? (
              <div className="rounded-[var(--radius-lg)] bg-secondary p-3">
                <p className="text-xs font-medium text-muted">Cadence de l’abonnement</p>
                <div
                  aria-label="Cadence de l'abonnement"
                  className="mt-2 grid gap-2 sm:grid-cols-2"
                  role="radiogroup"
                >
                  <IntervalOption
                    active={interval === "month"}
                    label="Mensuel"
                    price={formatPrice(PRICES_MGA.subscriptionMonth, "MGA")}
                    onClick={() => setIntervalState("month")}
                  />
                  <IntervalOption
                    active={interval === "quarter"}
                    label={`${SUBSCRIPTION_MONTHS} mois`}
                    price={formatPrice(PRICES_MGA.subscriptionQuarter, "MGA")}
                    saving={
                      SUBSCRIPTION_SAVINGS_MGA > 0
                        ? `économisez ${formatPrice(SUBSCRIPTION_SAVINGS_MGA, "MGA")}`
                        : undefined
                    }
                    onClick={() => setIntervalState("quarter")}
                  />
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  L’abonnement ouvre tout le contenu Premium pendant{" "}
                  {interval === "month" ? "1 mois" : `${SUBSCRIPTION_MONTHS} mois`}, quelle que soit
                  la spécialité. Aucun engagement de reconduction.
                </p>
              </div>
            ) : (
              <>
                <label className="text-xs font-medium text-muted" htmlFor="premium-specialty">Spécialité souhaitée</label>
                <select
                  id="premium-specialty"
                  className="mt-2 h-11 w-full rounded-[var(--radius-md)] bg-secondary px-3 text-sm shadow-[var(--shadow-border)]"
                  value={specialty}
                  onChange={(event) => setSpecialty(event.target.value as PremiumSpecialtyId)}
                >
                  {PREMIUM_SPECIALTIES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </>
            )}

            {offer === "deck" ? (
              <>
                <label className="mt-4 block text-xs font-medium text-muted" htmlFor="deck-number">Étape du parcours</label>
                <select
                  id="deck-number"
                  className="mt-2 h-11 w-full rounded-[var(--radius-md)] bg-secondary px-3 text-sm shadow-[var(--shadow-border)]"
                  value={deckNumber}
                  onChange={(event) => setDeckNumber(Number(event.target.value))}
                >
                  {Array.from({ length: 10 }, (_, index) => index + 1).map((number) => <option key={number} value={number}>Module {number}</option>)}
                </select>
              </>
            ) : null}

            <OrderSummary order={order} showReference={false} />
            <p className="mt-3 text-xs leading-relaxed text-muted">
              Le serveur générera la référence, le produit et le montant officiels. Aucun paiement
              n’est demandé avant réception des coordonnées Mobile Money officielles.
            </p>
            <Button className="mt-4 w-full" disabled={creating} onClick={() => void createOrder()}>
              {creating ? "Création sécurisée…" : `Continuer · ${orderAmount(order).toLocaleString("fr-FR")} Ar`}
            </Button>
            <Button className="mt-3 w-full" variant="secondary" disabled={creating} onClick={() => void createAriariOrder()}>
              <Zap className="size-4" /> Payer par MVola (automatique)
            </Button>
          </div>
        </div>
      ) : null}

      {step === 2 && purchase ? (
        <div className="mt-5 space-y-4">
          <OrderSummary order={purchase} standalone />
          <div className="rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)]">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-primary"><ShieldAlert className="size-5" /></span>
              <div>
                <h2 className="font-medium">Coordonnées Mobile Money officielles</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  Elles sont chargées depuis le serveur. Si elles ne sont pas configurées, le paiement est bloqué.
                </p>
              </div>
            </div>

            {paymentInstructions?.configured ? (
              <div className="mt-4 rounded-[var(--radius-lg)] bg-secondary p-3 text-sm">
                <p><strong>{paymentInstructions.provider}</strong> · {paymentInstructions.destination}</p>
                {paymentInstructions.accountName ? <p className="mt-1 text-muted">Titulaire : {paymentInstructions.accountName}</p> : null}
                <p className="mt-2 font-medium">Montant exact : {paymentInstructions.amount.toLocaleString("fr-FR")} Ar</p>
                <p className="mt-1 font-mono text-xs text-muted">Commande : {paymentInstructions.orderReference}</p>
                {paymentInstructions.note ? <p className="mt-2 text-xs text-muted">{paymentInstructions.note}</p> : null}
                <Button className="mt-3 w-full" variant="secondary" onClick={() => void copyPaymentInstructions()}>
                  <Send className="size-4" /> Copier / partager les instructions
                </Button>
              </div>
            ) : null}

            <Button className="mt-4 w-full" onClick={() => void requestPaymentInstructions()}>
              <Send className="size-4" />
              {paymentInstructions?.configured ? "Actualiser les coordonnées" : "Charger les coordonnées officielles"}
            </Button>
          </div>
          <Button className="w-full" variant="secondary" disabled={!paymentInstructions?.configured} onClick={continueAfterInstructions}>
            J’ai payé avec ces coordonnées
          </Button>
        </div>
      ) : null}

      {step === 3 && purchase ? (
        <div className="mt-5 space-y-4">
          <OrderSummary order={purchase} standalone />
          <div className="rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)]">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"><ReceiptText className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <h2 className="font-medium">Preuve et référence de paiement</h2>
                <p className="mt-1 text-sm text-muted">
                  Le fichier reste sur votre appareil. Le serveur conserve seulement sa signature SHA‑256 et la référence Mobile Money afin d’empêcher leur réutilisation.
                </p>
              </div>
            </div>

            <label className="mt-4 block text-xs font-medium text-muted" htmlFor="payment-reference">Référence de transaction Mobile Money</label>
            <Input
              id="payment-reference"
              className="mt-2 font-mono uppercase"
              autoComplete="off"
              spellCheck={false}
              placeholder="Ex. référence indiquée sur le reçu"
              value={paymentReference}
              onChange={(event) => setPaymentReference(event.target.value)}
            />

            <label className="mt-4 flex min-h-20 cursor-pointer items-center gap-3 rounded-[var(--radius-lg)] border border-dashed border-border bg-secondary px-4 py-3">
              {proof ? <FileCheck2 className="size-5 text-primary" /> : <Upload className="size-5 text-muted" />}
              <span className="min-w-0 text-sm">
                {proof ? <span className="block truncate font-medium">{proof.name}</span> : <span className="font-medium">Choisir la preuve</span>}
                <span className="mt-0.5 block text-xs text-muted">Image ou PDF · 8 Mo maximum</span>
              </span>
              <input className="sr-only" type="file" accept="image/*,application/pdf" onChange={(event) => loadProof(event, (file) => void markProofReady(file))} />
            </label>

            {manualShareReady ? (
              <p className="mt-3 rounded-[var(--radius-lg)] bg-secondary p-3 text-xs leading-relaxed text-muted">
                Le message a été copié car le partage de fichier n’est pas disponible. Joignez la preuve dans votre application de messagerie, envoyez-la, puis confirmez ci-dessous.
              </p>
            ) : null}

            <p className="mt-3 text-xs text-muted">🔐 Appareil : {deviceIdentity ? "identité vérifiée" : "vérification en cours…"}</p>
            <Button
              className="mt-4 w-full"
              disabled={!proof || !deviceIdentity || paymentReference.trim().length < 6 || sending}
              onClick={() => void sendProof()}
            >
              <Send className="size-4" />
              {sending ? "Préparation…" : manualShareReady ? "J’ai envoyé la preuve — soumettre" : "Partager et demander la vérification"}
            </Button>
          </div>
          <BackButton onClick={() => setStep(2)} />
        </div>
      ) : null}
    </section>
  );
}

/**
 * Commande LIVRÉE — la licence s'active d'elle-même.
 *
 * Le serveur a créé la licence au passage en `delivered` (`activation_keys`,
 * `expires_at` = +90 jours pour un abonnement, NULL pour un achat à l'unité).
 * L'acheteur récupère ici le reçu signé de SA commande et le pose dans le store
 * (`activateLicense`), ce qui débloque réellement le contenu : sans cette étape,
 * « livré » restait un statut décoratif et il fallait qu'un opérateur envoie une
 * clé à la main.
 *
 * Aucun échec ne bloque la page : si la signature n'est pas configurée ou si le
 * réseau tombe, on affiche l'état et l'accès reste récupérable plus tard.
 */
function DeliveredPurchaseCard({ purchase }: { purchase: PremiumPurchase }) {
  const activateLicense = useOptimus((state) => state.activateLicense);
  const [state, setState] = useState<
    | { status: "activating" }
    | { status: "active"; expiresAt: number | null }
    | { status: "unavailable" }
    | { status: "error"; message: string }
  >({ status: "activating" });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const licence = await getPurchaseLicense({ data: { reference: purchase.reference } });
        if (cancelled) return;
        if (!licence) {
          setState({ status: "error", message: "Aucune licence n’est rattachée à cette commande." });
          return;
        }
        if (!licence.receipt) {
          setState({ status: "unavailable" });
          return;
        }
        const activated = await activateLicense(licence.receipt);
        if (cancelled) return;
        if (!activated) {
          setState({
            status: "error",
            message: "Cette licence est liée à un autre appareil. Contactez le support pour la transférer.",
          });
          return;
        }
        setState({
          status: "active",
          expiresAt: licence.expiresAt ? Date.parse(licence.expiresAt) : null,
        });
      } catch (error) {
        if (cancelled) return;
        setState({
          status: "error",
          message: error instanceof Error ? error.message : "Activation impossible pour le moment.",
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activateLicense, purchase.reference]);

  const end = state.status === "active" ? formatSubscriptionEnd(state.expiresAt) : null;

  return (
    <section
      className="rounded-[var(--radius-xl)] bg-primary-soft p-5 shadow-[var(--shadow-border)]"
      data-purchase-activation={state.status}
    >
      <CheckCircle2 className="size-8 text-primary" />
      <h2 className="mt-3 font-display text-2xl font-medium">Commande livrée</h2>
      <p className="mt-2 text-sm text-muted">Référence : {purchase.reference}</p>
      <p className="mt-1 text-sm text-muted">{purchase.label}</p>

      {state.status === "activating" ? (
        <p className="mt-3 text-sm text-muted">Activation de votre accès…</p>
      ) : null}

      {state.status === "active" ? (
        <p className="mt-3 text-sm font-medium text-fg">
          {end ? `Accès illimité activé jusqu’au ${end}.` : "Accès illimité activé sur cet appareil."}
        </p>
      ) : null}

      {state.status === "unavailable" ? (
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Votre accès est enregistré côté serveur, mais la signature de la licence n’est pas
          disponible sur ce déploiement. Il s’activera automatiquement à la prochaine connexion ;
          vos commandes restent consultables.
        </p>
      ) : null}

      {state.status === "error" ? (
        <p className="mt-3 text-sm leading-relaxed text-muted">{state.message}</p>
      ) : null}

      <Link to="/achats" className="mt-4 inline-block text-sm font-medium text-primary">
        Voir mes commandes →
      </Link>
    </section>
  );
}

function ServerStatusCard({ purchase, title, detail }: { purchase: PremiumPurchase; title: string; detail: string }) {
  return (
    <section className="rounded-[var(--radius-xl)] bg-primary-soft p-5 shadow-[var(--shadow-border)]">
      <CheckCircle2 className="size-8 text-primary" />
      <h2 className="mt-3 font-display text-2xl font-medium">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">{detail}</p>
      <p className="mt-2 font-mono text-xs text-muted">{purchase.reference}</p>
      <Link to="/achats" className="mt-4 inline-block text-sm font-medium text-primary">Suivre la commande →</Link>
    </section>
  );
}

function loadProof(event: ChangeEvent<HTMLInputElement>, setProof: (file: File | null) => void) {
  const file = event.target.files?.[0] ?? null;
  if (file && file.type !== "application/pdf" && !file.type.startsWith("image/")) {
    toast.error("Choisissez une image ou un PDF");
    event.target.value = "";
    return;
  }
  if (file && file.size === 0) {
    toast.error("Ce fichier est vide");
    event.target.value = "";
    return;
  }
  if (file && file.size > 8 * 1024 * 1024) {
    toast.error("La preuve doit peser moins de 8 Mo");
    event.target.value = "";
    return;
  }
  setProof(file);
}

function PurchaseSteps({ current }: { current: 1 | 2 | 3 }) {
  const steps = [
    { id: 1, label: "Offre" },
    { id: 2, label: "Paiement" },
    { id: 3, label: "Vérification" },
  ] as const;
  return (
    <ol className="grid grid-cols-3 gap-2" aria-label={`Étape ${current} sur 3`}>
      {steps.map((step) => (
        <li key={step.id} className="text-center">
          <span className={cn("mx-auto flex size-8 items-center justify-center rounded-full text-xs font-medium", step.id <= current ? "bg-primary text-primary-fg" : "bg-secondary text-muted")}>
            {step.id < current ? <Check className="size-4" /> : step.id}
          </span>
          <span className={cn("mt-1 block text-[11px]", step.id === current ? "text-fg" : "text-muted")}>{step.label}</span>
        </li>
      ))}
    </ol>
  );
}

function OfferCard({ active, title, detail, price, badge, recommended = false, onClick }: { active: boolean; title: string; detail: string; price: string; badge?: string; recommended?: boolean; onClick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={active} onClick={onClick} className={cn("relative min-h-36 rounded-[var(--radius-xl)] p-4 text-left shadow-[var(--shadow-border)] transition-colors", active ? "bg-primary-soft ring-2 ring-primary" : "bg-card")}>
      {recommended && badge ? <span className="absolute right-2 top-2 rounded-full bg-primary px-2 py-1 text-[9px] font-medium uppercase tracking-wide text-primary-fg">{badge}</span> : null}
      <span className="block pt-5 text-sm font-medium">{title}</span>
      <span className="mt-1 block text-xs text-muted">{detail}</span>
      <span className="mt-5 block font-display text-xl font-medium">{price}</span>
    </button>
  );
}

/** Choix de cadence de l'abonnement — « Mensuel » ou « 3 mois ». */
function IntervalOption({ active, label, price, saving, onClick }: { active: boolean; label: string; price: string; saving?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "rounded-[var(--radius-md)] px-3 py-2 text-left shadow-[var(--shadow-border)] transition-colors",
        active ? "bg-card ring-2 ring-primary" : "bg-card/60",
      )}
    >
      <span className="block text-sm font-medium">
        {label} — {price}
      </span>
      {saving ? <span className="mt-0.5 block text-[11px] text-muted">({saving})</span> : null}
    </button>
  );
}

function OrderSummary({ order, standalone = false, showReference = true }: { order: PremiumOrder; standalone?: boolean; showReference?: boolean }) {
  return (
    <div className={cn("mt-4 rounded-[var(--radius-lg)] bg-secondary p-3", standalone && "mt-0 shadow-[var(--shadow-border)]")}>
      <div className="flex items-start gap-3">
        <Layers3 className="mt-0.5 size-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{orderLabel(order)}</p>
          <p className="mt-1 text-xs text-muted">{orderProduct(order)}{showReference && order.reference ? ` · ${order.reference}` : ""}</p>
        </div>
        <p className="shrink-0 text-sm font-medium">{orderAmount(order).toLocaleString("fr-FR")} Ar</p>
      </div>
    </div>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return <button type="button" onClick={onClick} className="inline-flex items-center gap-1 text-sm text-muted"><ArrowLeft className="size-4" /> Retour</button>;
}
