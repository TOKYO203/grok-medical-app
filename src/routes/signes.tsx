import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BookOpen, Dumbbell, Library, Lock, RotateCcw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Shell } from "@/components/shell";
import { ContentLocked } from "@/components/premium/content-locked";
import { ChapterIcon, SigneBook, SigneChapterView, SigneIndexView } from "@/components/signes/signe-book";import { SigneFiche } from "@/components/signes/signe-fiche";
import { SignesTraining } from "@/components/signes/signe-training";
import type { SignesCatalog } from "@/core/signes/types";
import { track } from "@/lib/analytics/client";
import {
  awaitContentSessionIfLikely,
  getContentServerSnapshot,
  getContentSessionSnapshot,
  subscribeContentSession,
} from "@/lib/cloud/content-session";
import { loadSignesCatalog, type SignesLoad } from "@/lib/signes/catalog";
import {
  CHAPTERS,
  bookOrder,
  chapterOf,
  ficheNumber,
  getChapter,
} from "@/lib/signes/book";
import {
  earnedBadges,
  getProgressServerSnapshot,
  getProgressSnapshot,
  markSeen,
  recordAnswer,
  resetProgress,
  subscribeProgress,
  toggleBookmark,
} from "@/lib/signes/progress";
import { cn } from "@/lib/utils";

export type SignesSearch = {
  mode?: "livre" | "entrainement";
  chapitre?: string;
  fiche?: string;
  signe?: string;
  vue?: "index";
};

/**
 * SIGNES & SYNDROMES — le livre + l'entraînement.
 *
 * L'ancien écran ne proposait qu'un QCM linéaire (cas → déduction → triade).
 * Le livre ajoute ce qui manquait pour APPRENDRE : un sommaire par système, une
 * fiche lisible (signes, cas, explication, illustrations créditées, pépite) et
 * un index alphabétique des signes pour partir du symptôme.
 *
 * ⚠️ Le contenu reste PREMIUM : les 110 fiches vivent dans
 * `private/content/signes/` et ne sortent du serveur que contre un jeton de
 * contenu (`Authorization: Bearer …`). Le catalogue est chargé en UNE requête
 * (`/content/signes/_catalog.json`) côté navigateur.
 *
 * La progression (fiches lues, maîtrisées, série, XP, badges) est LOCALE :
 * aucune donnée médicale ne quitte l'appareil.
 */
export const Route = createFileRoute("/signes")({
  validateSearch: (search: Record<string, unknown>): SignesSearch => ({
    mode: search.mode === "entrainement" ? "entrainement" : search.mode === "livre" ? "livre" : undefined,
    chapitre: typeof search.chapitre === "string" ? search.chapitre : undefined,
    fiche: typeof search.fiche === "string" ? search.fiche : undefined,
    signe: typeof search.signe === "string" ? search.signe : undefined,
    vue: search.vue === "index" ? "index" : undefined,
  }),
  component: SignesPage,
});

/**
 * `missing`/`error` ne veulent PAS dire « contenu vide » : le catalogue peut
 * échouer (réseau, jeton expiré, réponse invalide) alors que les 110 fiches
 * existent. Seul un catalogue chargé à zéro élément est réellement vide.
 */
type State =
  | { status: "loading" }
  | { status: "error" }
  | SignesLoad<SignesCatalog>;

function SignesPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [state, setState] = useState<State>({ status: "loading" });
  /**
   * Numéro du chargement en cours. Un rechargement manuel ou un nouveau jeton
   * invalide le chargement précédent : une réponse tardive n'écrase pas l'état
   * plus récent.
   */
  const loadAttempt = useRef(0);
  const progress = useSyncExternalStore(
    subscribeProgress,
    getProgressSnapshot,
    getProgressServerSnapshot,
  );
  const contentSession = useSyncExternalStore(
    subscribeContentSession,
    getContentSessionSnapshot,
    getContentServerSnapshot,
  );

  /**
   * Charge le catalogue et publie le résultat.
   *
   * ⚠️ CONTRAT PRODUIT : l'effet ci-dessous dépend UNIQUEMENT de
   * `contentSession.generation` — un nouveau jeton relance le chargement, et
   * rien d'autre ne doit s'inviter dans ce tableau de dépendances. Le
   * rechargement manuel (« Réessayer ») ne crée donc pas une seconde source de
   * vérité : le bouton rappelle cette fonction via la référence stable
   * `loadRef` (tenue à jour à chaque rendu), pas via une clé de rechargement
   * supplémentaire dans les dépendances de l'effet.
   */
  function load() {
    const attempt = ++loadAttempt.current;
    // Un rechargement manuel repasse par « chargement » ; on conserve un
    // catalogue déjà affiché pour éviter un clignotement inutile.
    setState((previous) => (previous.status === "ok" ? previous : { status: "loading" }));

    void (async () => {
      try {
        await awaitContentSessionIfLikely();
        if (attempt !== loadAttempt.current) return;
        const loaded = await loadSignesCatalog();
        if (attempt === loadAttempt.current) setState(loaded);
      } catch (error) {
        console.error("[signes] le catalogue n'a pas pu être chargé", error);
        if (attempt === loadAttempt.current) setState({ status: "error" });
      }
    })();
  }

  // Référence stable vers la dernière version de `load` : elle est rafraîchie à
  // chaque rendu (effet sans dépendances) pour que l'effet de chargement et le
  // bouton « Réessayer » appellent toujours la fonction du rendu courant.
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    loadRef.current();
  }, [contentSession.generation]);

  /** Relance le chargement en repassant par l'état « chargement ». */
  function retry() {
    setState({ status: "loading" });
    loadRef.current();
  }

  const catalogItems = useMemo(
    () => (state.status === "ok" ? state.data.items : []),
    [state],
  );
  const items = useMemo(() => bookOrder(catalogItems), [catalogItems]);
  const mode = search.mode ?? "livre";
  const chapter = getChapter(search.chapitre);
  const fiche = search.fiche ? items.find((item) => item.id === search.fiche) : undefined;

  // Une fiche consultée compte comme « lue » (progression du livre).
  useEffect(() => {
    if (fiche) markSeen(fiche.id);
  }, [fiche]);

  const catalogReady = state.status === "ok";
  useEffect(() => {
    if (!catalogReady) return;
    track("first_content_viewed", { surface: "signes" });
  }, [catalogReady]);

  function go(patch: Partial<SignesSearch>) {
    void navigate({
      to: "/signes",
      search: {
        mode: patch.mode ?? search.mode,
        chapitre: patch.chapitre,
        fiche: patch.fiche,
        signe: patch.signe,
        vue: patch.vue,
      },
    });
  }

  function openFiche(id: string, keepSign = false) {
    go({
      mode: "livre",
      fiche: id,
      chapitre: chapterOf(id)?.id,
      signe: keepSign ? search.signe : undefined,
      vue: undefined,
    });
  }

  function trainFiche(id: string) {
    go({ mode: "entrainement", fiche: id, chapitre: chapterOf(id)?.id, signe: undefined, vue: undefined });
  }

  function trainChapter(chapterId: string | undefined) {
    go({ mode: "entrainement", chapitre: chapterId, fiche: undefined, signe: undefined, vue: undefined });
  }

  function backFromFiche() {
    if (search.signe) {
      go({ mode: "livre", fiche: undefined, chapitre: undefined, signe: search.signe, vue: "index" });
      return;
    }
    go({ mode: "livre", fiche: undefined, chapitre: search.chapitre, signe: undefined, vue: undefined });
  }

  /**
   * Réponse d'entraînement : on enregistre, puis on rend la récompense VISIBLE
   * (gain d'XP et éventuel badge). Le calcul se fait sur les instantanés du
   * store, pas sur `progress` — qui est encore la valeur du rendu précédent.
   */
  function handleAnswer(ficheId: string, correct: boolean) {
    const before = getProgressSnapshot();
    const beforeBadges = earnedBadges(before, items.length);
    recordAnswer(ficheId, correct);
    const after = getProgressSnapshot();
    const gained = Math.max(0, after.xp - before.xp);
    if (gained > 0) {
      toast(correct ? `+${gained} XP · série ${after.streak}` : `+${gained} XP`, {
        description: correct ? "Fiche maîtrisée." : "La série repart de zéro, la fiche reste à revoir.",
        duration: 1700,
      });
    }
    const unlocked = earnedBadges(after, items.length).find(
      (badge) => !beforeBadges.some((previous) => previous.id === badge.id),
    );
    if (unlocked) {
      toast.success(`Badge débloqué : ${unlocked.label}`, {
        description: unlocked.description,
        duration: 4000,
      });
    }
  }

  if (state.status === "loading") {
    return (
      <Shell title="Signes & Syndromes">
        <SignesPending />
      </Shell>
    );
  }

  if (state.status === "locked") {
    return (
      <Shell title="Signes & Syndromes">
        <div
          className="mx-auto max-w-3xl"
          data-signes-catalog="locked"
          data-content-session={contentSession.status}
        >
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
            <Sparkles className="size-3.5" aria-hidden />
            Le livre des signes & syndromes
          </p>
          <h1 className="mt-1 font-display text-3xl font-medium leading-tight sm:text-4xl">
            Un sommaire, des fiches, des images.
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            Le livre est réservé aux licences : voici les {CHAPTERS.length} chapitres qu'il
            couvre. L'aperçu d'une fiche et le raisonnement inversé restent accessibles avec
            une licence.
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {CHAPTERS.map((chapter) => (
              <div
                key={chapter.id}
                className="flex items-center gap-3 rounded-[var(--radius-md)] border border-border bg-card/60 px-3 py-2"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
                  <ChapterIcon icon={chapter.icon} className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{chapter.title}</span>
                  <span className="block truncate text-[11px] text-muted">{chapter.subtitle}</span>
                </span>
                <Lock className="size-3.5 shrink-0 text-muted" aria-hidden />
              </div>
            ))}
          </div>
          <ContentLocked />
          <div className="mt-3 flex justify-center">
            <button
              type="button"
              onClick={retry}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-secondary hover:text-fg"
            >
              <RotateCcw className="size-3.5" aria-hidden />
              Réessayer le chargement
            </button>
          </div>
        </div>
      </Shell>
    );
  }

  // Un échec de chargement (réseau, jeton, réponse invalide) n'est pas un
  // catalogue vide : on le dit et on propose de réessayer.
  if (state.status === "missing" || state.status === "error") {
    return (
      <Shell title="Signes & Syndromes">
        <SignesLoadError onRetry={retry} />
      </Shell>
    );
  }

  // « Prochainement » est réservé à un catalogue réellement chargé et vide.
  if (items.length === 0) {
    return (
      <Shell title="Signes & Syndromes">
        <SignesEmpty />
      </Shell>
    );
  }

  const nextFiche =
    fiche && ficheNumber(items, fiche.id) < items.length ? items[ficheNumber(items, fiche.id)] : undefined;

  return (
    <Shell title="Signes & Syndromes">
      <div className="mx-auto max-w-6xl" data-signes-view={mode}>
        <header className="mb-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
                <Sparkles className="size-3.5" aria-hidden />
                Raisonnement inversé
              </p>
              <h1 className="mt-1 font-display text-3xl font-medium leading-tight sm:text-4xl">
                Signes & Syndromes
              </h1>
              <p className="mt-1 max-w-2xl text-sm text-muted">
                {items.length} fiches, {CHAPTERS.length} chapitres : du cas clinique au syndrome, puis du
                signe isolé aux diagnostics possibles.
              </p>
            </div>
            <div
              className="inline-flex rounded-full border border-border bg-card p-1"
              role="tablist"
              aria-label="Mode d'apprentissage"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "livre"}
                onClick={() => go({ mode: "livre", fiche: undefined, chapitre: undefined, signe: undefined, vue: undefined })}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors",
                  mode === "livre" ? "bg-primary text-primary-fg" : "text-muted hover:text-fg",
                )}
                data-signes-mode="livre"
              >
                <Library className="size-3.5" aria-hidden /> Le livre
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "entrainement"}
                onClick={() => go({ mode: "entrainement", fiche: undefined, chapitre: undefined, signe: undefined, vue: undefined })}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors",
                  mode === "entrainement" ? "bg-primary text-primary-fg" : "text-muted hover:text-fg",
                )}
                data-signes-mode="entrainement"
              >
                <Dumbbell className="size-3.5" aria-hidden /> S'entraîner
              </button>
            </div>
          </div>
        </header>

        {mode === "entrainement" ? (
          <SignesTraining
            key={`${search.chapitre ?? "all"}-${search.fiche ?? "start"}`}
            catalog={items}
            progress={progress}
            initialChapter={search.chapitre}
            startFicheId={search.fiche}
            onAnswer={handleAnswer}
            onOpenFiche={openFiche}
            onExit={() => go({ mode: "livre", fiche: undefined, chapitre: undefined, signe: undefined, vue: undefined })}
          />
        ) : fiche ? (
          <SigneFiche
            key={fiche.id}
            item={fiche}
            chapter={chapterOf(fiche.id)}
            position={ficheNumber(items, fiche.id)}
            total={items.length}
            bookmarked={progress.bookmarks.includes(fiche.id)}
            mastered={progress.mastered.includes(fiche.id)}
            onBack={backFromFiche}
            onToggleBookmark={() => toggleBookmark(fiche.id)}
            onTrain={() => trainFiche(fiche.id)}
            onNext={nextFiche ? () => openFiche(nextFiche.id) : undefined}
          />
        ) : search.vue === "index" || search.signe ? (
          <SigneIndexView
            items={items}
            progress={progress}
            selectedSign={search.signe}
            onSelectSign={(sign) =>
              go({ mode: "livre", fiche: undefined, chapitre: undefined, signe: sign, vue: "index" })
            }
            onBack={() => go({ mode: "livre", fiche: undefined, chapitre: undefined, signe: undefined, vue: undefined })}
            onOpenFiche={(id) => openFiche(id, Boolean(search.signe))}
          />
        ) : chapter ? (
          <SigneChapterView
            chapter={chapter}
            items={items}
            progress={progress}
            onBack={() => go({ mode: "livre", fiche: undefined, chapitre: undefined, signe: undefined, vue: undefined })}
            onOpenFiche={openFiche}
            onStartTraining={() => trainChapter(chapter.id)}
          />
        ) : (
          <SigneBook
            items={items}
            progress={progress}
            onOpenChapter={(id) =>
              go({ mode: "livre", chapitre: id, fiche: undefined, signe: undefined, vue: undefined })
            }
            onOpenFiche={openFiche}
            onOpenSign={(sign) =>
              go({ mode: "livre", signe: sign, chapitre: undefined, fiche: undefined, vue: "index" })
            }
            onOpenIndex={() =>
              go({ mode: "livre", vue: "index", signe: undefined, chapitre: undefined, fiche: undefined })
            }
            onStartTraining={() => trainChapter(undefined)}
            onOpenTrainingChapter={(id) => trainChapter(id)}
            onReset={resetProgress}
          />
        )}

        <footer className="mt-10 flex items-center gap-2 border-t border-border pt-4 text-[11px] text-muted">
          <BookOpen className="size-3.5" aria-hidden />
          Les illustrations sont sous licence ouverte (CC0, domaine public, CC BY) et créditées
          sous chaque image.
        </footer>
      </div>
    </Shell>
  );
}

function SignesPending() {
  return (
    <div className="mx-auto max-w-2xl" aria-busy="true" data-signes-catalog="loading">
      <div className="optimus-card h-40 animate-pulse p-5" />
    </div>
  );
}

/** Échec de chargement : action explicite, jamais « bientôt disponible ». */
function SignesLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="mx-auto max-w-2xl" data-signes-catalog="error">
      <div className="optimus-card p-6 text-center">
        <p className="font-display text-lg">Le livre n'a pas pu être chargé</p>
        <p className="mt-2 text-sm text-muted">
          Le catalogue des fiches n'a pas répondu (réseau coupé, licence non reconnue ou service
          momentanément indisponible). Le livre n'est pas vide : les fiches existent, seule la
          connexion a échoué.
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90"
        >
          <RotateCcw className="size-4" aria-hidden />
          Réessayer
        </button>
      </div>
    </div>
  );
}

/** Aucun actif publié : on l'annonce, on ne casse pas la page. */
function SignesEmpty() {
  return (
    <div className="mx-auto max-w-2xl" data-signes-catalog="empty">
      <div className="optimus-card p-6 text-center">
        <p className="font-display text-lg">Contenu en préparation</p>
        <p className="mt-2 text-sm text-muted">
          Les fiches du livre (cas clinique → déduction → signes) arrivent prochainement. La
          mécanique d'entraînement est déjà en place.
        </p>
      </div>
    </div>
  );
}
