import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ScanLine } from "lucide-react";
import { Page, PageHeader, Shell } from "@/components/shell";
import { listImagingCases, IMAGING_METHODS } from "@/content/imagerie";

export const Route = createFileRoute("/imagerie/")({
  component: ImagerieIndexPage,
});

const MODALITY_LABEL: Record<string, string> = {
  radio: "Radiographie",
  scanner: "Scanner",
  irm: "IRM",
  echo: "Échographie",
  autre: "Autre",
};

function ImagerieIndexPage() {
  const cases = listImagingCases();

  return (
    <Shell title="Imagerie">
      <Page
        className="mx-auto max-w-5xl"
        header={
          <PageHeader
            kicker="Imagerie"
            title="Apprendre à lire une image"
            description="Des cas réels, commentés pas à pas avec la méthode ABCDE étendue (A→H) : ce que l'on regarde, dans quel ordre, et pourquoi. Images libres de droits, créditées."
          />
        }
      >
        <div className="mb-6 flex flex-wrap items-center gap-3 text-sm text-muted">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1">
            <ScanLine className="size-3.5" aria-hidden />
            {cases.length} cas publiés
          </span>
          <span>Méthode ABCDE étendue, A→H · correction expliquée à chaque étape</span>
        </div>

        {cases.length === 0 ? (
          <p className="text-sm text-muted">Aucun cas disponible pour le moment.</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {cases.map((c) => (
              <li key={c.id}>
                <Link
                  to="/imagerie/$caseId"
                  params={{ caseId: c.id }}
                  className="group flex h-full flex-col overflow-hidden rounded-[var(--radius-lg)] bg-card shadow-[var(--shadow-border)] transition hover:shadow-[var(--shadow-md)]"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-black">
                    <img
                      src={c.imageUrl}
                      alt={c.imageAlt}
                      className="h-full w-full object-contain transition duration-300 group-hover:scale-[1.02]"
                      loading="lazy"
                      decoding="async"
                    />
                    <span className="absolute left-3 top-3 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/90 ring-1 ring-white/15">
                      {MODALITY_LABEL[c.modality] ?? c.modality}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-4">
                    <h2 className="font-display text-lg font-medium leading-snug">{c.title}</h2>
                    <p className="text-sm leading-relaxed text-muted">{c.clinical}</p>
                    <div className="mt-auto flex items-center justify-between gap-2 pt-1 text-xs text-subtle">
                      <span>{c.steps.length} étapes · {c.method}</span>
                      <span className="inline-flex items-center gap-1 font-medium text-primary">
                        Lire le cas <ArrowRight className="size-3.5" aria-hidden />
                      </span>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}

        <section className="mt-8 rounded-[var(--radius-lg)] bg-card p-5 shadow-[var(--shadow-border)]">
          <h2 className="font-display text-lg font-medium">La méthode ABCDE étendue, de A à H</h2>
          <p className="mt-1 text-sm text-muted">
            Toujours le même ordre, pour ne rien oublier. Chaque cas vous fait valider une étape à la fois.
          </p>
          <ol className="mt-3 grid gap-2 sm:grid-cols-2">
            {IMAGING_METHODS.ABCDE.map((step) => (
              <li key={step} className="rounded-[var(--radius-md)] bg-secondary px-3 py-2 text-sm">
                {step}
              </li>
            ))}
          </ol>
        </section>

        <p className="mt-6 text-xs text-subtle">
          Images issues de Wikimedia Commons, créditées sous chaque cas. Contenu pédagogique : il ne remplace pas
          l'interprétation d'un radiologue.
        </p>
      </Page>
    </Shell>
  );
}
