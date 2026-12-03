import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  GraduationCap,
  Lightbulb,
  Quote,
  ShieldAlert,
  Stethoscope,
} from "lucide-react";
import type { SigneChapter } from "@/lib/signes/book";
import type { SigneItem } from "@/core/signes/types";
import { SigneFigure } from "@/components/signes/signe-image";
import { cn } from "@/lib/utils";

const CATEGORY_LABEL: Record<SigneItem["category"], string> = {
  syndrome: "Syndrome",
  triade: "Triade",
  tetrade: "Tétrade",
  signe: "Signe clinique",
  symptome: "Symptôme",
};

/** Une fiche du livre : lire, regarder, comprendre, puis s'entraîner. */
export function SigneFiche({
  item,
  chapter,
  position,
  total,
  bookmarked,
  mastered,
  onBack,
  onToggleBookmark,
  onTrain,
  onNext,
}: {
  item: SigneItem;
  chapter?: SigneChapter;
  position: number;
  total: number;
  bookmarked: boolean;
  mastered: boolean;
  onBack: () => void;
  onToggleBookmark: () => void;
  onTrain: () => void;
  onNext?: () => void;
}) {
  return (
    <article className="mx-auto max-w-3xl pb-16" data-signe-fiche={item.id}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-full px-1 py-1 text-muted transition-colors hover:text-fg"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          {chapter ? chapter.title : "Le livre"}
        </button>
        <span className="font-mono text-[11px] tabular-nums text-muted">
          Fiche {position} / {total}
        </span>
      </div>

      <header className="mt-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">
            {CATEGORY_LABEL[item.category]}
          </span>
          {chapter ? (
            <span className="rounded-full border border-border bg-card px-2.5 py-1 text-[11px] text-muted">
              Chapitre {chapter.order} · {chapter.title}
            </span>
          ) : null}
          {mastered ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-success/12 px-2.5 py-1 text-[11px] font-medium text-success">
              <CheckCircle2 className="size-3" aria-hidden /> Maîtrisée
            </span>
          ) : null}
        </div>
        <h1 className="mt-3 font-display text-[2rem] font-medium leading-tight sm:text-4xl">
          {item.disease}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {item.signs.length} signe{item.signs.length > 1 ? "s" : ""} clé{item.signs.length > 1 ? "s" : ""} ·{" "}
          {item.images?.length ? `${item.images.length} illustration${item.images.length > 1 ? "s" : ""}` : "sans illustration"}
        </p>
      </header>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onTrain}
          className="inline-flex h-11 items-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 text-sm font-medium text-primary-fg transition-transform active:scale-[0.98]"
        >
          <GraduationCap className="size-4" aria-hidden />
          S'entraîner sur ce cas
        </button>
        <button
          type="button"
          onClick={onToggleBookmark}
          aria-pressed={bookmarked}
          className={cn(
            "inline-flex h-11 items-center gap-2 rounded-[var(--radius-md)] border border-border px-4 text-sm font-medium transition-colors",
            bookmarked ? "bg-primary/10 text-primary" : "bg-card text-fg hover:bg-secondary",
          )}
        >
          {bookmarked ? (
            <BookmarkCheck className="size-4" aria-hidden />
          ) : (
            <Bookmark className="size-4" aria-hidden />
          )}
          {bookmarked ? "Dans ma liste" : "À revoir"}
        </button>
        {onNext ? (
          <button
            type="button"
            onClick={onNext}
            className="inline-flex h-11 items-center gap-2 rounded-[var(--radius-md)] px-3 text-sm text-muted transition-colors hover:text-fg"
          >
            Suivante <ArrowRight className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>

      {item.images && item.images.length > 0 ? (
        <section aria-label="Illustrations du signe" className="mt-6 space-y-3">
          <div
            className={cn(
              "grid gap-3",
              item.images.length > 1 ? "sm:grid-cols-2" : "grid-cols-1",
            )}
          >
            {item.images.map((image, index) => (
              <div
                key={image.src}
                className={cn(
                  item.images && item.images.length > 1 && item.images.length % 2 === 1 && index === 0
                    ? "sm:col-span-2"
                    : undefined,
                )}
              >
                <SigneFigure image={image} />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="optimus-card mt-6 overflow-hidden" aria-labelledby="signes-titre">
        <div className="flex items-center justify-between gap-2 border-b border-border/70 px-5 py-3">
          <h2 id="signes-titre" className="flex items-center gap-2 font-display text-lg font-medium">
            <Stethoscope className="size-4 text-primary" aria-hidden />
            Les signes
          </h2>
          <span className="text-[11px] text-muted">à reconnaître ensemble</span>
        </div>
        <ul className="divide-y divide-border/60">
          {item.signs.map((sign, index) => (
            <li key={`${sign}-${index}`} className="flex gap-3 px-5 py-3.5">
              <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-accent/12 font-mono text-[11px] font-semibold text-accent">
                {index + 1}
              </span>
              <span className="text-sm leading-relaxed">{sign}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <section className="rounded-[var(--radius-lg)] border border-border bg-secondary/35 p-5" aria-labelledby="cas-titre">
          <h2 id="cas-titre" className="flex items-center gap-2 font-display text-lg font-medium">
            <Quote className="size-4 text-accent" aria-hidden />
            Le cas clinique
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-fg/90">{item.clinicalCase}</p>
        </section>

        <section aria-labelledby="pourquoi-titre">
          <h2 id="pourquoi-titre" className="font-display text-lg font-medium">
            Pourquoi ces signes ?
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            {item.explanation ?? "Explication en cours de rédaction éditoriale."}
          </p>
        </section>
      </div>

      {item.pearl ? (
        <aside
          className="mt-6 rounded-[var(--radius-lg)] border border-accent/35 bg-[color-mix(in_oklab,var(--app-accent)_9%,var(--app-card))] p-5"
          aria-label="La pépite"
          data-signe-pearl
        >
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
            <Lightbulb className="size-3.5" aria-hidden />
            La pépite
          </p>
          <p className="mt-2 text-sm leading-relaxed text-fg">{item.pearl}</p>
        </aside>
      ) : null}

      {item.redFlags && item.redFlags.length > 0 ? (
        <section className="mt-4 rounded-[var(--radius-lg)] border border-danger/30 bg-danger/8 p-5" aria-label="Drapeaux rouges">
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-danger">
            <ShieldAlert className="size-3.5" aria-hidden />
            Drapeaux rouges
          </p>
          <ul className="mt-2 space-y-1.5">
            {item.redFlags.map((flag) => (
              <li key={flag} className="text-sm leading-relaxed">
                • {flag}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {item.sources && item.sources.length > 0 ? (
        <section className="mt-6 border-t border-border pt-4" data-signe-sources={item.sources.length}>
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Sources</h2>
          <ul className="mt-2 space-y-1.5">
            {item.sources.map((source) => (
              <li key={source.url} className="text-xs leading-relaxed text-muted">
                <a
                  href={source.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="underline decoration-dotted underline-offset-2 hover:text-primary"
                >
                  {source.title}
                </a>{" "}
                — {source.organization}
                {source.verifiedAt ? (
                  <span className="text-muted/70"> (vérifié le {source.verifiedAt})</span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="mt-5 text-[11px] leading-relaxed text-muted">
        {item.disclaimer ??
          "Contenu pédagogique. Ne remplace ni un avis médical ni les protocoles locaux."}{" "}
        <Link to="/validation-clinique" className="underline decoration-dotted underline-offset-2">
          Statut de relecture
        </Link>
        .
      </p>

      <div className="mt-6 flex items-center justify-between gap-3 border-t border-border pt-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"
        >
          <ArrowLeft className="size-4" aria-hidden /> Le sommaire
        </button>
        {onNext ? (
          <button
            type="button"
            onClick={onNext}
            className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-md)] border border-border px-4 text-sm font-medium hover:bg-secondary"
          >
            Fiche suivante <ArrowRight className="size-4" aria-hidden />
          </button>
        ) : (
          <button
            type="button"
            onClick={onTrain}
            className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 text-sm font-medium text-primary-fg"
          >
            S'entraîner <GraduationCap className="size-4" aria-hidden />
          </button>
        )}
      </div>
    </article>
  );
}
