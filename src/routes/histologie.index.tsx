import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Microscope } from "lucide-react";
import { Page, PageHeader, Shell } from "@/components/shell";
import { listSlides } from "@/content/histologie";

export const Route = createFileRoute("/histologie/")({
  component: HistologieIndexPage,
});

function HistologieIndexPage() {
  const slides = listSlides();

  return (
    <Shell title="Histologie">
      <Page
        className="mx-auto max-w-5xl"
        header={
          <PageHeader
            kicker="Histologie"
            title="Lire une lame, pas seulement la reconnaître"
            description="Coloration, architecture, cellules : une méthode de lecture appliquée à des lames réelles, avec annotations et diagnostics différentiels."
          />
        }
      >
        <div className="mb-6 flex flex-wrap items-center gap-3 text-sm text-muted">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1">
            <Microscope className="size-3.5" aria-hidden />
            {slides.length} lames publiées
          </span>
          <span>Mode auto-évaluation disponible sur chaque lame</span>
        </div>

        {slides.length === 0 ? (
          <p className="text-sm text-muted">Aucune lame disponible pour le moment.</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {slides.map((slide) => (
              <li key={slide.id}>
                <Link
                  to="/histologie/$slideId"
                  params={{ slideId: slide.id }}
                  className="group flex h-full flex-col overflow-hidden rounded-[var(--radius-lg)] bg-card shadow-[var(--shadow-border)] transition hover:shadow-[var(--shadow-md)]"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-black">
                    <img
                      src={slide.imageUrl}
                      alt={slide.imageAlt}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                      loading="lazy"
                      decoding="async"
                    />
                    <span className="absolute left-3 top-3 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/90 ring-1 ring-white/15">
                      {slide.staining}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col gap-1.5 p-4">
                    <h2 className="font-display text-base font-medium leading-snug">{slide.title}</h2>
                    <p className="text-xs text-muted">{slide.tissue}</p>
                    <div className="mt-auto flex items-center justify-between gap-2 pt-2 text-xs text-subtle">
                      <span>{slide.magnification}</span>
                      <span className="inline-flex items-center gap-1 font-medium text-primary">
                        Ouvrir <ArrowRight className="size-3.5" aria-hidden />
                      </span>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-6 text-xs text-subtle">
          Lames issues de Wikimedia Commons, créditées sous chaque fiche avec leur licence. Contenu pédagogique :
          une lame ne remplace pas la lecture d'un pathologiste.
        </p>
      </Page>
    </Shell>
  );
}
