import { useEffect, useState } from "react";
import { createFileRoute, Link, notFound, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, FileText, PanelRightClose, PanelRightOpen, ScanLine, ShieldAlert, Stethoscope } from "lucide-react";
import { Page, Shell } from "@/components/shell";
import { ContentLocked } from "@/components/premium/content-locked";
import { track } from "@/lib/analytics/client";
import { SpecialtyCover } from "@/components/content/specialty-cover";
import { specialtyToVariant } from "@/components/content/specialty-variant";
import { FicheView, ficheHasOpeningVisual } from "@/components/demarche/fiche-view";
import { FICHE_OPENING_CSS } from "@/components/demarche/fiche-reading-css";
import { FlashcardsView } from "@/components/demarche/flashcards-view";
import { MindmapView } from "@/components/demarche/mindmap-view";
import { ViewTabs, type DemarcheView } from "@/components/demarche/view-tabs";
import { getBuiltinDeck, getCase } from "@/content/catalog";
import { findImagingCaseBySlug } from "@/content/imagerie";
import { useI18n } from "@/i18n";
import { loadPathologyContent, loadPathologyPreview } from "@/lib/pathologies/catalog";
import { pathologyEntry } from "@/lib/pathologies/manifest";
import { consumeExpiredSessionFlag, getToken } from "@/lib/auth/session";
import { ensureContentSession } from "@/lib/cloud/content-session";
import { isTrialActive, trialRemainingDays } from "@/lib/premium-trial";
import { cn } from "@/lib/utils";
import { hasEntitlement, useOptimus } from "@/state/store";

/** Une fiche de nosographie n'a pas de QCM : trois vues, pas quatre. */
type PathologieView = "fiche" | "flashcards" | "mindmap";

const VIEW_IDS: PathologieView[] = ["fiche", "flashcards", "mindmap"];

function isPathologieView(value: unknown): value is PathologieView {
  return typeof value === "string" && (VIEW_IDS as string[]).includes(value);
}

export const Route = createFileRoute("/pathologie/$slug")({
  component: PathologiePage,
  validateSearch: (search: Record<string, unknown>): { vue?: PathologieView } => ({
    vue: isPathologieView(search.vue) ? search.vue : undefined,
  }),
  /**
   * Le contenu est servi par le garde Premium (`/content/$type/$file`) : le
   * loader distingue donc TROIS états, et non plus « fiche ou 404 ».
   *   • `ok`      → fiche complète (jeton de contenu valide) ;
   *   • `locked`  → pas de licence / jeton expiré : page 200 + bandeau Premium
   *                 (un 401 en pleine navigation afficherait une erreur brute) ;
   *   • `missing` → 404 réelle (slug inconnu).
   */
  loader: async ({ params }) => {
    const loaded = await loadPathologyContent(params.slug);
    if (loaded.status === "missing") throw notFound();
    return loaded;
  },
  pendingComponent: PathologiePending,
  notFoundComponent: PathologieNotFound,
});

function PathologiePage() {
  const loaded = Route.useLoaderData();
  const { vue } = Route.useSearch();
  const navigate = useNavigate();
  const { t } = useI18n();
  const entitlements = useOptimus((s) => s.entitlements);
  const premiumTrial = useOptimus((s) => s.premiumTrial);
  // Le sommaire est un OUTIL, pas le contenu : replié par défaut, la fiche
  // occupe toute la largeur utile ; le bouton le rouvre quand on en a besoin.
  const [showToc, setShowToc] = useState(true);

  // Mesure : une fiche lue = le premier acte d'activation ; un verrou rencontré
  // est le point de décision commercial. On mesure AVANT le retour anticipé
  // pour garder l'ordre des hooks stable entre l'état verrouillé et l'état ouvert.
  useEffect(() => {
    if (loaded.status === "locked") {
      track("paywall_viewed", { surface: "fiche", reason: "no_licence" });
      return;
    }
    track("first_content_viewed", { surface: "fiche", item: loaded.data.slug });
  }, [loaded]);

  // Tous les hooks sont appelés AVANT ce retour anticipé : l'ordre des hooks
  // reste stable entre l'état verrouillé et l'état ouvert.
  if (loaded.status === "locked") return <PathologieLocked />;

  const content = loaded.data;
  const view: PathologieView = vue ?? "fiche";
  const specialty = content.curriculum.specialty;
  // Illustration de la spécialité (banque du Lot 17) — utilisée par le médaillon.
  const coverVariant = specialtyToVariant(specialty);
  // Le médaillon décoratif ne double JAMAIS un visuel éditorial : il n'apparaît
  // que sur une fiche sans schéma d'ouverture ni bloc image.
  const hasOpeningVisual = ficheHasOpeningVisual(content.slug, content.sections);
  const trialActive = isTrialActive(premiumTrial);
  const isPro = hasEntitlement("OPTIMUS_PRO", entitlements);

  function goToView(next: DemarcheView) {
    if (!isPathologieView(next)) return;
    void navigate({ to: "/pathologie/$slug", params: { slug: content.slug }, search: { vue: next } });
  }

  // `flatMap` plutôt que `filter` : le type est réduit sans dépendre du
  // narrowing des prédicats (`Array.prototype.filter(Boolean)` ne le fait pas).
  const decks = content.related.deckIds.flatMap((id) => {
    const deck = getBuiltinDeck(id);
    return deck ? [deck] : [];
  });
  const cases = content.related.caseIds.flatMap((id) => {
    const item = getCase(id);
    return item ? [item] : [];
  });
  const imagingCase = findImagingCaseBySlug(content.slug);
  const reviewing = content.reviewStatus !== "reviewed";
  /** Blocs de bas de page (imagerie liée, aller plus loin, notes) : ils restent
   *  dans la colonne de lecture, y compris quand la vue ouverte est large. */
  const belowFold = view === "fiche" ? "max-w-[68ch]" : "mx-auto w-full max-w-[68ch]";

  return (
    <Shell title="Nosographie" wide={view !== "fiche"}>
      {/* Largeur : la vue « fiche » est une PAGE DE LECTURE (colonne ~68ch +
          sommaire sticky). Les deux vues d'exploration (flashcards, carte
          mentale) prennent l'écran : `Shell wide` élargit le conteneur (sinon
          le plafond de 80 rem du Shell bridait le `max-w` ci-dessous) et elles
          placent leur propre colonne de lecture à côté (rail de paquet, rail de
          détail) : élargir le canevas améliore aussi le `fit` de la carte
          mentale, donc sa lisibilité. L'en-tête (titre, onglets, bandeau) reste,
          lui, dans la colonne de lecture : on ne lit pas un titre sur 84 rem. */}
      <Page className={cn("mx-auto", view === "fiche" ? "max-w-7xl" : "max-w-[84rem]")}>
        <div
          className={cn(
            "mx-auto w-full",
            // L'en-tête (bandeau + onglets) suit la largeur de la zone de
            // lecture : colonne 76ch + rail du sommaire 13rem + gouttière 2rem.
            view === "fiche" ? "max-w-[calc(76ch+15rem)]" : "max-w-[68ch]",
          )}
        >
          <Link
            to="/nosographie"
            className="inline-flex items-center gap-2 text-sm text-muted hover:text-fg"
          >
            <ArrowLeft className="size-4" aria-hidden />
            {t("pathologie.back")}
          </Link>

          <div
            data-fiche-opening
            className="fiche-opening mt-4 rounded-[var(--radius-xl)] px-5 py-4 sm:px-7"
          >
            <style>{FICHE_OPENING_CSS}</style>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="type-micro text-white">
                  {t("nav.nosography")} · {specialty}
                </p>
                <h1 className="type-title mt-1.5 text-2xl font-medium tracking-tight text-white sm:text-3xl">
                  {content.title}
                </h1>
                <p className="mt-2 max-w-[68ch] text-sm leading-snug text-white">
                  {content.subtitle}
                </p>
              </div>
              <div className="flex shrink-0 items-start gap-2">
                {/* Le bouton du sommaire vit À DROITE DU TITRE, jamais seul sur
                    une deuxième ligne : même seuil que le sommaire (`lg`). */}
                {view === "fiche" ? (
                  <button
                    type="button"
                    onClick={() => setShowToc((value) => !value)}
                    aria-pressed={showToc}
                    className="hidden h-8 shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-3 text-xs font-medium text-white ring-1 ring-white/30 transition-colors hover:bg-white/25 lg:inline-flex"
                  >
                    {showToc ? (
                      <PanelRightClose className="size-3.5" aria-hidden />
                    ) : (
                      <PanelRightOpen className="size-3.5" aria-hidden />
                    )}
                    {showToc ? "Masquer le plan" : "Afficher le plan"}
                  </button>
                ) : null}
                {/*
                 * Lot 17 — médaillon d'ouverture : illustration de la spécialité
                 * de la fiche, affichée UNIQUEMENT quand la fiche n'a aucun
                 * visuel éditorial (sinon deux images se concurrencent).
                 * 200 px, 224 px à partir de `lg` ; masqué sous `sm` pour ne pas
                 * écraser le titre à 390 px.
                 */}
                {hasOpeningVisual ? null : (
                  <span
                    aria-hidden="true"
                    data-pathologie-medallion={coverVariant}
                    className="hidden size-[200px] shrink-0 overflow-hidden rounded-full bg-[var(--app-paper)] opacity-90 ring-1 ring-white/25 sm:block lg:size-[224px]"
                  >
                    <SpecialtyCover
                      decorative
                      variant={coverVariant}
                      seed={content.slug}
                      className="size-full"
                    />
                  </span>
                )}
              </div>
            </div>
          </div>

          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-subtle">
            <span className="font-mono tabular-nums">
              {t("pathologie.item", { n: content.curriculum.referential.localNumber })}
            </span>
            <span aria-hidden>·</span>
            <span>{content.curriculum.referential.sectionLabel}</span>
            <span aria-hidden>·</span>
            <span>
              {content.sections.length} sections · {content.flashcards.length} cartes
            </span>
          </p>

          {reviewing ? (
            <div
              data-pathologie-review={content.reviewStatus}
              className="mt-4 rounded-[var(--radius-lg)] bg-warn/10 p-3.5 ring-1 ring-warn/35"
            >
              <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-warn">
                <ShieldAlert className="size-4 shrink-0" aria-hidden />
                {t("pathologie.reviewPending")}
              </p>
              <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                {t("pathologie.reviewPendingBody")}
              </p>
            </div>
          ) : null}

          <div className="mt-5">
            <ViewTabs
              value={view}
              onChange={goToView}
              views={VIEW_IDS}
              ariaLabelKey="pathologie.tabsAria"
            />
          </div>

          {trialActive && !isPro ? (
            <p className="mt-3 text-xs font-medium text-primary">
              Essai Premium · {trialRemainingDays(premiumTrial)} jour
              {trialRemainingDays(premiumTrial) > 1 ? "s" : ""} restants — fiche complète ouverte
            </p>
          ) : null}
        </div>

        {view === "fiche" ? <FicheView content={content} slug={content.slug} variant="reading" showToc={showToc} /> : null}

        {/* Ces deux vues consomment les MÊMES données que la fiche (chargées
            par le garde serveur, status "ok") : un accès accordé au contenu
            l'est aussi à ses flashcards et à sa carte mentale. Le verrou ne
            consulte donc pas les entitlements locales, qui ignorent les accès
            accordés par le serveur (licence Supabase sans clé saisissable,
            compte admin allowlisté) — sinon un accès valide restait bloqué. */}
        {view === "flashcards" ? <FlashcardsView content={content} /> : null}

        {view === "mindmap" ? <MindmapView content={content} /> : null}

        {/* Colonne de lecture : alignée sur la fiche, centrée sous une vue large. */}
        {imagingCase ? (
          <section className={cn("mt-8", belowFold)} data-pathologie-imaging>
            <h2 className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
              Imagerie liée
            </h2>
            <ul className="mt-3 space-y-2">
              <li>
                <Link
                  to="/imagerie/$caseId"
                  params={{ caseId: imagingCase.id }}
                  className="optimus-card optimus-interactive-card flex items-center gap-3 px-4 py-3"
                >
                  <ScanLine className="size-4 shrink-0 text-accent" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{imagingCase.title}</p>
                    <p className="text-xs text-muted">Cas d'imagerie interactif · méthode {imagingCase.method}</p>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
                </Link>
              </li>
            </ul>
          </section>
        ) : null}

        {decks.length > 0 || cases.length > 0 ? (
          <section className={cn("mt-8", belowFold)} data-pathologie-related>
            <h2 className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
              {t("pathologie.related")}
            </h2>
            <ul className="mt-3 space-y-2">
              {decks.map((deck) => (
                <li key={deck.id}>
                  <Link
                    to="/parcours/$deckId"
                    params={{ deckId: deck.id }}
                    className="optimus-card optimus-interactive-card flex items-center gap-3 px-4 py-3"
                  >
                    <BookOpen className="size-4 shrink-0 text-accent" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] uppercase tracking-[0.12em] text-subtle">
                        {t("pathologie.deck")}
                      </span>
                      <span className="mt-0.5 block truncate text-sm font-medium text-fg">
                        {deck.title}
                      </span>
                    </span>
                    <ArrowRight className="size-4 shrink-0 text-muted" aria-hidden />
                  </Link>
                </li>
              ))}
              {cases.map((item) => (
                <li key={item.id}>
                  <Link
                    to="/cas/$caseId"
                    params={{ caseId: item.id }}
                    className="optimus-card optimus-interactive-card flex items-center gap-3 px-4 py-3"
                  >
                    <Stethoscope className="size-4 shrink-0 text-accent" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] uppercase tracking-[0.12em] text-subtle">
                        {t("pathologie.case")}
                      </span>
                      <span className="mt-0.5 block truncate text-sm font-medium text-fg">
                        {item.title}
                      </span>
                    </span>
                    <ArrowRight className="size-4 shrink-0 text-muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {content.editorial.verificationNotes.length > 0 ? (
          <details
            className={cn(
              "mt-6 rounded-[var(--radius-lg)] bg-card px-4 py-3 shadow-[var(--shadow-border)]",
              belowFold,
            )}
          >
            <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-medium text-muted">
              <FileText className="size-3.5 shrink-0" aria-hidden />
              {t("pathologie.verificationNotes")}
              <span className="ml-auto font-mono text-[11px] tabular-nums text-subtle">
                {content.editorial.verificationNotes.length}
              </span>
            </summary>
            <ul className="mt-3 space-y-2">
              {content.editorial.verificationNotes.map((note, index) => (
                <li
                  key={index}
                  className="flex gap-2 text-[11px] leading-relaxed text-muted"
                  data-pathologie-note
                >
                  <span aria-hidden className="mt-1.5 size-1 shrink-0 rounded-full bg-accent" />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </Page>
    </Shell>
  );
}

function PathologiePending() {
  return (
    <Shell title="Nosographie">
      <Page className="mx-auto max-w-lg">
        <div data-pathologie-pending className="h-4 w-32 animate-pulse rounded bg-secondary" />
        <div className="mt-4 h-8 w-56 animate-pulse rounded bg-secondary" />
        <div className="mt-3 h-4 w-full animate-pulse rounded bg-secondary" />
        <div className="mt-6 h-24 w-full animate-pulse rounded-[var(--radius-lg)] bg-secondary" />
      </Page>
    </Shell>
  );
}

function PathologieNotFound() {
  const { t } = useI18n();
  return (
    <Shell title="Nosographie">
      <Page className="mx-auto max-w-lg">
        <p className="text-sm text-muted">{t("pathologie.notFound")}</p>
        <Link to="/programme" className="mt-4 inline-flex text-sm font-medium text-primary">
          {t("pathologie.back")}
        </Link>
      </Page>
    </Shell>
  );
}

/**
 * État VERROUILLÉ d'une fiche de nosographie.
 *
 * Le loader a reçu un 401/503 du garde de contenu : rien de la fiche n'est
 * présent dans la page. On affiche l'aperçu PUBLIC (titre, objectif, intitulés
 * de sections) pour que l'écran reste informatif, puis le chemin d'activation.
 */
function PathologieLocked() {
  const { slug } = Route.useParams();
  const { t } = useI18n();
  const router = useRouter();

  // Le MANIFESTE est public : il donne le titre et la spécialité sans requête,
  // donc dès le rendu serveur (l'aperçu, lui, arrive par fetch après montage).
  const entry = pathologyEntry(slug);

  const [preview, setPreview] = useState<
    { title?: string; subtitle?: string; objective?: string } | undefined
  >(undefined);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    let cancelled = false;

    void loadPathologyPreview(slug).then((loaded) => {
      if (!cancelled && loaded) setPreview(loaded);
    });

    // `getToken()` purge un éventuel jeton périmé ; le drapeau permet ensuite
    // de distinguer « jamais activé » de « accès de 24 h expiré ».
    getToken();
    if (consumeExpiredSessionFlag() && !cancelled) setExpired(true);

    return () => {
      cancelled = true;
    };
  }, [slug]);

  /**
   * DÉBLOCAGE AUTOMATIQUE — aucun clic, aucun rechargement.
   *
   * Le rendu SERVEUR de cette page a répondu 401 : soit l'utilisateur n'a pas
   * de licence, soit il en a une dans Supabase mais aucun jeton de contenu
   * n'existait encore au moment de la requête. On demande donc le jeton une
   * fois, et s'il est obtenu on rejoue le loader — la fiche remplace le bandeau.
   *
   * ⚠️ On ne rejoue JAMAIS si un jeton existait déjà : un jeton refusé par le
   * serveur (mauvais secret, horloge décalée) relancerait la page sans fin.
   */
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (getToken()) return;

    let cancelled = false;
    void ensureContentSession().then((result) => {
      if (!cancelled && result.status === "ready") void router.invalidate();
    });

    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <Shell title="Nosographie">
      <Page className="mx-auto max-w-lg" data-pathologie-locked>
        <Link
          to="/programme"
          className="inline-flex items-center gap-2 text-sm text-muted hover:text-fg"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {t("pathologie.back")}
        </Link>

        <p className="mt-4 text-[11px] font-medium uppercase tracking-[0.16em] text-subtle">
          {t("nav.nosography")}
        </p>
        <h1 className="mt-1 font-display text-3xl font-medium tracking-tight">
          {preview?.title ?? entry?.title ?? t("content.lockedTitle")}
        </h1>
        {preview?.subtitle ? <p className="mt-2 text-sm text-muted">{preview.subtitle}</p> : null}

        <ContentLocked
          preview={preview ? { subtitle: preview.subtitle, objective: preview.objective } : undefined}
          sessionExpired={expired}
        >
          <Link to="/programme" className="font-medium text-primary">
            {t("pathologie.back")}
          </Link>
        </ContentLocked>
      </Page>
    </Shell>
  );
}
