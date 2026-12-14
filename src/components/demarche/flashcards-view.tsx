import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Hand, KeyRound, Layers, RotateCcw, Sparkles, ThumbsUp, TimerReset } from "lucide-react";
import type { FicheContent, Flashcard } from "@/core/demarche";
import { useI18n, type Locale } from "@/i18n";
import { useOptimus } from "@/state/store";
import { cn } from "@/lib/utils";
import { viewPanelId } from "./view-tabs";

const XP_PER_CARD = 5;

/** Badge de criticité affiché en haut à droite de la carte (fix #7). */
function cardBadge(card: Flashcard | undefined): "urgence" | "prudence" | null {
  const tags = (card?.tags ?? []).map((tag) => tag.toLowerCase());
  if (tags.includes("urgence")) return "urgence";
  if (tags.includes("piège") || tags.includes("piege")) return "prudence";
  return null;
}

const BADGE_STYLE: Record<"urgence" | "prudence", React.CSSProperties> = {
  urgence: { background: "var(--app-danger)", color: "#ffffff" },
  prudence: { background: "var(--app-warn)", color: "#1b1408" },
};

/** Réponse donnée à une carte pendant la session — base du rail de paquet. */
type CardState = "known" | "review";

/** Pastilles d'état du rail : tokens existants, aucune couleur inventée. */
const STATE_STYLE: Record<CardState | "pending", React.CSSProperties> = {
  known: {
    color: "var(--app-success)",
    background: "color-mix(in oklab, var(--app-success) 14%, transparent)",
  },
  review: {
    color: "var(--app-warn)",
    background: "color-mix(in oklab, var(--app-warn) 16%, transparent)",
  },
  pending: {
    color: "var(--app-subtle)",
    background: "color-mix(in oklab, var(--app-fg) 7%, transparent)",
  },
};

/** Libellés de la réponse structurée (texte court, 4 locales). */
const ANSWER_LABELS: Record<Locale, { key: string; more: string; less: string }> = {
  fr: { key: "L'essentiel", more: "Tout afficher", less: "Réduire" },
  en: { key: "Key point", more: "Show all", less: "Collapse" },
  es: { key: "Lo esencial", more: "Mostrar todo", less: "Reducir" },
  pt: { key: "O essencial", more: "Mostrar tudo", less: "Reduzir" },
};

type StructuredAnswer = { headline: string; bullets: string[] };

/**
 * Découpe une réponse éditoriale longue en « essentiel » + puces courtes.
 * Le contenu rédige les réponses en « Idée-mère : détail ; détail ; détail » :
 * on exploite cette ponctuation SANS toucher au contenu — une réponse courte
 * reste affichée telle quelle (aucune structuration forcée).
 */
function structureAnswer(back: string): StructuredAnswer {
  const sep = back.indexOf(" : ");
  if (sep > 0 && sep <= 160) {
    const bullets = back
      .slice(sep + 3)
      .split(/\s*;\s*/)
      .map((part) => part.trim())
      .filter(Boolean);
    if (bullets.length > 1) return { headline: back.slice(0, sep).trim(), bullets };
  }
  const bullets = back
    .split(/\s*;\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (bullets.length > 1) return { headline: "", bullets };
  return { headline: back, bullets: [] };
}

/** Met en gras les mots-clés en MAJUSCULES du contenu éditorial. */
function emphasize(text: string): (string | { b: string })[] {
  const parts: (string | { b: string })[] = [];
  const re = /[A-ZÀ-Þ][A-ZÀ-Þ'’-]{2,}(?:\s[A-ZÀ-Þ][A-ZÀ-Þ'’-]+)*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push({ b: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function Emphasized({ text }: { text: string }) {
  return (
    <>
      {emphasize(text).map((part, i) =>
        typeof part === "string" ? (
          <span key={i}>{part}</span>
        ) : (
          <strong key={i} className="font-semibold text-fg">
            {part.b}
          </strong>
        ),
      )}
    </>
  );
}

/**
 * Réponse structurée : « l'essentiel » en tête, puis des puces courtes ;
 * au-delà de 4 puces le détail est dépliable — le contrôle est posé HORS de la
 * carte, qui est un <button> (un bouton imbriqué serait invalide).
 */
function AnswerLayout({
  layout,
  showAll,
}: {
  layout: StructuredAnswer;
  showAll: boolean;
}) {
  if (layout.bullets.length <= 1) {
    return (
      <span className="my-auto block break-words text-[15px] leading-relaxed text-fg">
        <Emphasized text={layout.headline} />
      </span>
    );
  }
  const shown = showAll ? layout.bullets : layout.bullets.slice(0, 4);
  return (
    <span className="my-auto block min-w-0">
      {layout.headline ? (
        <span className="mb-3 flex items-start gap-2 rounded-[var(--radius-md)] bg-primary-soft px-3 py-2 text-left">
          <KeyRound className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
          <span className="font-display text-[15px] font-semibold leading-snug text-fg sm:text-base">
            <Emphasized text={layout.headline} />
          </span>
        </span>
      ) : null}
      <span className="block space-y-2 text-left">
        {shown.map((bullet, i) => (
          <span key={i} className="flex items-start gap-2">
            <span
              className="mt-[0.45rem] size-1.5 shrink-0 rounded-full bg-primary/70"
              aria-hidden
            />
            <span className="min-w-0 flex-1 text-[13.5px] leading-relaxed text-muted">
              <Emphasized text={bullet} />
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}

export function FlashcardsView({
  content,
  trackId,
}: {
  content: FicheContent;
  /** Clé de progression (défaut : `slug`). Une démarche passe son `diagnosticId`
   *  pour conserver la progression déjà enregistrée sous cette clé. */
  trackId?: string;
}) {
  const { t, locale } = useI18n();
  const recordAnswer = useOptimus((s) => s.recordAnswer);
  const cards = content.flashcards;

  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  /** Dépliage du détail de la réponse (réinitialisé à chaque carte). */
  const [showAll, setShowAll] = useState(false);
  /**
   * Réponses de la session, indexées par `card.id`. C'est ce qui permet au rail
   * de paquet d'afficher l'état de CHAQUE carte (acquise / à revoir / restante)
   * au lieu du seul compteur de réussite global.
   */
  const [answers, setAnswers] = useState<Record<string, CardState>>({});
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  // Un tap tactile génère à la fois pointerup ET click ; sans ce verrou, la
  // révélation basculerait deux fois (annulation nette : la carte ne s'ouvre
  // jamais au doigt). Le geste pointeur est la source de vérité ; on avale le
  // click de compatibilité qui suit, sans jamais bloquer l'activation clavier
  // (Enter/Espace émettent un click sans pointerdown préalable).
  const pointerHandledRef = useRef(false);

  const done = index >= cards.length;
  const card = cards[index];
  const badge = cardBadge(card);
  const labels = ANSWER_LABELS[locale] ?? ANSWER_LABELS.fr;
  const structured = useMemo(
    () => (card ? structureAnswer(card.back) : { headline: "", bullets: [] }),
    [card],
  );
  const expandNeeded = structured.bullets.length > 4;
  const known = useMemo(
    () => cards.filter((item) => answers[item.id] === "known").length,
    [cards, answers],
  );
  const earnedXp = known * XP_PER_CARD;

  /** Étiquettes du paquet, dans l'ordre d'apparition (aucun tri : déterministe). */
  const tags = useMemo(() => {
    const seen: string[] = [];
    for (const item of cards) {
      for (const tag of item.tags ?? []) if (!seen.includes(tag)) seen.push(tag);
    }
    return seen;
  }, [cards]);

  /** Cartes visibles dans le rail : filtre par étiquette, index d'origine conservé. */
  const visible = useMemo(
    () =>
      cards
        .map((item, position) => ({ card: item, position }))
        .filter(({ card: item }) => !tagFilter || (item.tags ?? []).includes(tagFilter)),
    [cards, tagFilter],
  );

  const reset = useCallback(() => {
    setRevealed(false);
    setShowAll(false);
    setOffset(0);
    setDragging(false);
  }, []);

  const goTo = useCallback(
    (next: number) => {
      setIndex(Math.max(0, Math.min(cards.length, next)));
      reset();
    },
    [cards.length, reset],
  );

  function answer(ok: boolean) {
    if (!card) return;
    recordAnswer({
      deckId: trackId ?? content.slug,
      questionId: card.id,
      ok,
      xp: ok ? XP_PER_CARD : 0,
      mode: "flashcards",
    });
    setAnswers((current) => ({ ...current, [card.id]: ok ? "known" : "review" }));
    goTo(index + 1);
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (done) return;
    pointerHandledRef.current = false;
    setDragging(true);
    setStartX(event.clientX);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    setOffset(event.clientX - startX);
  }

  function onPointerUp() {
    if (!dragging) return;
    setDragging(false);
    pointerHandledRef.current = true;
    if (Math.abs(offset) > 70) {
      goTo(offset < 0 ? index + 1 : index - 1);
      return;
    }
    if (Math.abs(offset) < 8) setRevealed((value) => !value);
    setOffset(0);
  }

  /**
   * Annulation du geste : un `pointercancel` n'est PAS un tap. Il ne doit donc
   * pas armer `pointerHandledRef`, sinon le click de compatibilité n'arrivera
   * jamais et la PROCHAINE activation clavier (Entrée/Espace) serait avalée.
   */
  function onPointerCancelGesture() {
    if (!dragging) return;
    setDragging(false);
    setOffset(0);
  }

  /** Un seul basculement par geste : le click de compatibilité est avalé si le
   *  pointeur a déjà traité le tap (cf. pointerHandledRef). */
  function onCardActivate() {
    if (pointerHandledRef.current) {
      pointerHandledRef.current = false;
      return;
    }
    setRevealed((value) => !value);
  }

  /**
   * Raccourcis clavier — même contrat que les écrans de révision : on révèle,
   * on navigue, on répond sans quitter le clavier.
   *
   * • Espace / Entrée : révéler (ignoré quand un contrôle a le focus : sa
   *   activation native ferait un double basculement) ;
   * • ← / → : carte précédente / suivante ;
   * • 1 / 2 : à revoir / je savais (seulement une fois la réponse visible,
   *   pour qu'aucune frappe accidentelle ne valide une carte).
   * Les champs de saisie et les raccourcis à modificateur sont laissés aux
   * autres gestionnaires de l'application.
   */
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      const onControl = target?.closest("button, a, [role='button'], [role='link']");

      if (event.key === " " || event.key === "Enter") {
        if (onControl || done) return;
        event.preventDefault();
        setRevealed((value) => !value);
        return;
      }
      if (done) return;

      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        const step = event.key === "ArrowRight" ? 1 : -1;
        setIndex((current) => Math.max(0, Math.min(cards.length, current + step)));
        reset();
        return;
      }

      if ((event.key === "1" || event.key === "2") && revealed && card) {
        event.preventDefault();
        const ok = event.key === "2";
        recordAnswer({
          deckId: trackId ?? content.slug,
          questionId: card.id,
          ok,
          xp: ok ? XP_PER_CARD : 0,
          mode: "flashcards",
        });
        setAnswers((current) => ({ ...current, [card.id]: ok ? "known" : "review" }));
        goTo(index + 1);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // `goTo` et `reset` sont mémoïsés (useCallback) et déclarés avant l'effet ;
    // `goTo` ne dépend que de `cards.length` et de `reset`. Les autres valeurs
    // lues par l'écouteur sont listées ici : l'écouteur est réinstallé à chaque
    // changement, ce qui lui évite de lire un état périmé.
  }, [
    card,
    cards.length,
    content.slug,
    done,
    goTo,
    index,
    recordAnswer,
    reset,
    revealed,
    trackId,
  ]);

  // Garde `max(…, 1)` : une fiche sans carte ne doit pas produire `NaN %` (barre
  // fantôme + style invalide).
  const progress = (Math.min(index, cards.length) / Math.max(cards.length, 1)) * 100;
  const current = Math.min(index + 1, cards.length);

  return (
    <div
      id={viewPanelId("flashcards")}
      role="tabpanel"
      aria-labelledby="vue-tab-flashcards"
      data-demarche-panel="flashcards"
      className="space-y-3"
    >
      {/* À partir de `xl` : grande carte à gauche, rail de paquet de 22 rem à
          droite. En dessous, flux vertical (la carte puis le rail), sans
          débordement horizontal à 390 px.
          Seuil `xl` et non `lg` : le Shell plafonne la colonne de contenu à
          ~64 rem (max-w-7xl moins la barre latérale de 16 rem), donc à
          1024-1279 px de fenêtre le rail laisserait ~320 px à la carte. */}
      <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
        <div className="min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-xs tabular-nums text-subtle">
              {t("demarche.cards.progress", { current, total: cards.length })}
            </p>
            <p
              className="flex items-center gap-1.5 text-xs font-medium text-accent"
              data-flashcard-xp={earnedXp}
            >
              <Sparkles className="size-3.5" aria-hidden />
              {earnedXp > 0
                ? t("demarche.cards.xp", { xp: earnedXp })
                : t("demarche.cards.xpPerCard", { xp: XP_PER_CARD })}
            </p>
          </div>

          <div
            className="h-1 w-full overflow-hidden rounded-full bg-secondary"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={Math.max(cards.length, 1)}
            aria-valuenow={Math.min(index, cards.length)}
          >
            <div
              className="h-full bg-primary transition-[width] duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>

          {done ? (
            <div className="optimus-card p-6 text-center" data-flashcard-done="true">
              <TimerReset className="mx-auto size-6 text-primary" aria-hidden />
              <h2 className="mt-3 font-display text-xl font-medium">{t("demarche.cards.doneTitle")}</h2>
              <p className="mt-1 text-sm text-muted">
                {t("demarche.cards.doneBody", { known, total: cards.length })}
              </p>
              <button
                type="button"
                onClick={() => {
                  setAnswers({});
                  goTo(0);
                }}
                className="mt-4 inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-fg"
              >
                <RotateCcw className="size-4" aria-hidden />
                {t("demarche.cards.restart")}
              </button>
            </div>
          ) : card ? (
            <>
              <div
                data-flashcard-index={index}
                data-flashcard-revealed={revealed}
                className="relative transition-transform duration-150 hover:-translate-y-0.5"
              >
                {badge ? (
                  <span
                    data-flashcard-badge={badge}
                    style={BADGE_STYLE[badge]}
                    className="pointer-events-none absolute right-3 top-3 z-10 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide shadow-[var(--shadow-soft)]"
                  >
                    {t(badge === "urgence" ? "demarche.cards.urgency" : "demarche.cards.caution")}
                  </span>
                ) : null}

                <div
                  className="touch-manipulation select-none"
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerCancelGesture}
                >
                  <button
                    type="button"
                    onClick={onCardActivate}
                    style={{
                      transform: `translateX(${offset}px) rotate(${offset * 0.02}deg)`,
                      transition: dragging ? "none" : "transform 180ms var(--ease-out)",
                    }}
                    className="optimus-card group flex min-h-56 w-full flex-col justify-between p-5 text-left shadow-[var(--shadow-md)] transition-shadow hover:shadow-[var(--shadow-md)] lg:min-h-[30rem] lg:p-7"
                    aria-label={revealed ? t("demarche.cards.hide") : t("demarche.cards.reveal")}
                  >
                    <span className="flex w-full items-center justify-between text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
                      <span>
                        {revealed ? t("demarche.cards.answer") : t("demarche.cards.question")}
                      </span>
                      <span className="font-mono text-[10px] normal-case tabular-nums tracking-normal">
                        {current}/{cards.length}
                      </span>
                    </span>
                    {!revealed ? (
                      <span className="my-auto block break-words text-center font-display text-xl font-medium leading-snug sm:text-2xl">
                        {card.front}
                      </span>
                    ) : (
                      <AnswerLayout layout={structured} showAll={showAll} />
                    )}
                    {card.tags?.length ? (
                      <span className="mt-4 flex flex-wrap gap-1.5">
                        {card.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted"
                          >
                            {tag}
                          </span>
                        ))}
                      </span>
                    ) : null}
                    {!revealed ? (
                      <span
                        data-flashcard-tap-hint
                        className="mt-4 inline-flex items-center gap-1.5 self-center rounded-full bg-secondary px-3 py-1 text-[11px] font-medium text-muted transition-colors group-hover:text-fg"
                      >
                        <Hand className="size-3.5" aria-hidden />
                        {t("demarche.cards.tapToReveal")}
                      </span>
                    ) : null}
                  </button>
                </div>
              </div>

              {revealed && expandNeeded ? (
                <button
                  type="button"
                  data-flashcard-expand={showAll ? "all" : "summary"}
                  onClick={() => setShowAll((value) => !value)}
                  className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded-[var(--radius-md)] bg-secondary text-[12px] font-medium text-muted transition-colors hover:text-fg"
                >
                  <ChevronDown
                    className={cn("size-3.5 transition-transform", showAll && "rotate-180")}
                    aria-hidden
                  />
                  {showAll ? labels.less : `${labels.more} (${structured.bullets.length})`}
                </button>
              ) : null}

              {revealed ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => answer(false)}
                    className="flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-md)] bg-card text-sm font-medium text-muted shadow-[var(--shadow-border)]"
                  >
                    <RotateCcw className="size-4" aria-hidden />
                    {t("demarche.cards.again")}
                  </button>
                  <button
                    type="button"
                    onClick={() => answer(true)}
                    className="flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-md)] bg-primary text-sm font-medium text-primary-fg"
                  >
                    <ThumbsUp className="size-4" aria-hidden />
                    {t("demarche.cards.known")}
                  </button>
                </div>
              ) : (
                <p className="flex min-h-11 items-center justify-center text-center text-xs text-subtle">
                  {t("demarche.cards.hint")}
                </p>
              )}
            </>
          ) : null}
        </div>

        {/* ── Rail de paquet ────────────────────────────────────────────────
            Ce que l'ancienne vue ne montrait pas : où l'on en est dans le
            PAQUET, ce qui reste, et l'état de chaque carte. Cliquer une ligne
            y amène directement.
            Défilement interne (barre fine) : un rail plus haut que la fenêtre
            ne fait pas défiler la page. */}
        <aside
          data-flashcard-package
          aria-label={t("demarche.cards.packAria")}
          className="optimus-card min-w-0 p-4 [overscroll-behavior:contain] [scrollbar-width:thin] xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto"
        >
          <div className="flex items-baseline justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
              <Layers className="size-3.5" aria-hidden />
              {t("demarche.cards.packTitle")}
            </p>
            <p className="font-mono text-xs tabular-nums text-muted">
              {t("demarche.cards.packCounter", { current, total: cards.length })}
            </p>
          </div>

          {/* Barre de progression du rail : décorative (la barre sémantique est
              au-dessus de la carte, au plus près du lecteur d'écran). */}
          <div aria-hidden className="mt-2 h-1 w-full overflow-hidden rounded-full bg-secondary">
            <div
              className="h-full bg-primary transition-[width] duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>

          {tags.length > 0 ? (
            <div
              className="mt-3 flex flex-wrap gap-1"
              role="group"
              aria-label={t("demarche.cards.filterAria")}
            >
              <FilterChip
                active={tagFilter === null}
                label={t("demarche.cards.filterAll")}
                onClick={() => setTagFilter(null)}
              />
              {tags.map((tag) => (
                <FilterChip
                  key={tag}
                  active={tagFilter === tag}
                  label={tag}
                  onClick={() => setTagFilter(tagFilter === tag ? null : tag)}
                />
              ))}
            </div>
          ) : null}

          <ul className="mt-2 space-y-0.5" data-flashcard-package-list>
            {visible.map(({ card: item, position }) => {
              const state = answers[item.id];
              const style = STATE_STYLE[state ?? "pending"];
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    data-flashcard-jump={position}
                    aria-current={position === index ? "true" : undefined}
                    aria-label={t("demarche.cards.goTo", { n: position + 1 })}
                    onClick={() => goTo(position)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-1.5 py-1 text-left transition-colors hover:bg-secondary",
                      position === index && "bg-secondary",
                    )}
                  >
                    <span className="shrink-0 font-mono text-[10px] tabular-nums text-subtle">
                      {String(position + 1).padStart(2, "0")}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[12px] leading-snug text-fg">
                      {item.front}
                    </span>
                    <span
                      style={style}
                      className="shrink-0 rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide"
                    >
                      {state === "known"
                        ? t("demarche.cards.stateKnown")
                        : state === "review"
                          ? t("demarche.cards.stateReview")
                          : t("demarche.cards.statePending")}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <p className="mt-3 border-t border-border pt-2 text-[10.5px] leading-relaxed text-subtle">
            {t("demarche.cards.shortcuts")}
          </p>
        </aside>
      </div>
    </div>
  );
}

function FilterChip({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider transition-colors",
        active
          ? "bg-primary text-primary-fg"
          : "bg-secondary text-muted hover:text-fg",
      )}
    >
      {label}
    </button>
  );
}
