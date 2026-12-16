import { Link } from "@tanstack/react-router";
import { ArrowRight, Search, X } from "lucide-react";
import { useMemo, useState } from "react";

import { getDiagnostic } from "@/content/catalog";
import {
  extractSpecialties,
  filterDiagnostics,
} from "@/lib/cases/diagnostic-navigation-engine";

/**
 * Une entrée du catalogue d'orientation diagnostique. `routeId` est
 * l'identifiant réel de la démarche (`/demarche/$id`) ; il est optionnel car
 * certains appels ne disposent que de l'identifiant de chapitre.
 */
type Topic = {
  id: string;
  title: string;
  specialty: string;
  number: number;
  routeId?: string;
};

type Props = {
  topics: Topic[];
};

/**
 * Explorateur de parcours diagnostiques.
 *
 * Chaque carte est un lien vers la démarche réelle quand elle existe dans le
 * catalogue (`/demarche/$id`) ; sinon elle renvoie au catalogue
 * `/demarche` — jamais une carte morte. Le nombre d'étapes est dérivé des
 * données de la démarche : aucune mention « 8 étapes » en dur, et pas de
 * compteur inventé quand la démarche n'est pas disponible.
 */
export function DiagnosticExplorer({ topics }: Props) {
  const [query, setQuery] = useState("");
  const [specialty, setSpecialty] = useState<string>("");

  const specialties = useMemo(() => extractSpecialties(topics), [topics]);

  const results = useMemo(
    // `filterDiagnostics` renvoie le sous-ensemble filtré des entrées reçues :
    // le type enrichi (`routeId`) est conservé pour construire les liens.
    () => filterDiagnostics(topics, query, specialty || undefined) as Topic[],
    [topics, query, specialty],
  );

  /** Réinitialisation commune aux deux états vides (recherche et spécialité). */
  function resetFilters() {
    setQuery("");
    setSpecialty("");
  }

  const hasFilter = query.trim() !== "" || specialty !== "";

  return (
    <section className="mt-6">
      <div className="rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)]">
        <div className="flex items-center gap-2">
          <Search className="size-4 shrink-0 text-muted" aria-hidden />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher un symptôme…"
            aria-label="Rechercher un parcours diagnostique"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Effacer la recherche"
              className="-m-2 grid size-9 place-items-center rounded-full text-muted transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            >
              <X className="size-4" aria-hidden />
            </button>
          ) : null}
        </div>

        <div
          className="mt-3 flex gap-2 overflow-x-auto"
          role="group"
          aria-label="Filtrer par spécialité"
        >
          <button
            type="button"
            onClick={() => setSpecialty("")}
            aria-pressed={specialty === ""}
            className="shrink-0 rounded-full bg-primary-soft px-3 py-1 text-xs"
          >
            Toutes
          </button>
          {specialties.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setSpecialty(item)}
              aria-pressed={specialty === item}
              className="shrink-0 rounded-full bg-secondary px-3 py-1 text-xs"
            >
              {item}
            </button>
          ))}
        </div>

        <p className="mt-4 text-xs text-muted" aria-live="polite">
          {results.length} parcours {results.length > 1 ? "disponibles" : "disponible"}
        </p>
      </div>

      {results.length === 0 ? (
        <div className="mt-4 rounded-[var(--radius-xl)] bg-card p-6 text-center shadow-[var(--shadow-border)]">
          <p className="text-sm text-muted">
            {hasFilter
              ? `Aucun parcours ne correspond à « ${query.trim() || specialty} ».`
              : "Aucun parcours diagnostique n’est disponible pour le moment."}
          </p>
          {hasFilter ? (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-3 text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              Réinitialiser les filtres
            </button>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {results.map((topic) => {
            // La démarche réelle : `routeId` d'abord (identifiant catalogue),
            // sinon l'identifiant du chapitre.
            const diagnostic = getDiagnostic(topic.routeId ?? topic.id);
            const steps = diagnostic?.steps?.length ?? 0;
            const content = (
              <>
                <p className="text-xs text-muted">{topic.specialty}</p>
                <h3 className="mt-1 font-medium">{topic.title}</h3>
                <p className="mt-2 text-xs text-muted">
                  {diagnostic
                    ? `Démarche clinique · ${steps} étape${steps > 1 ? "s" : ""} de décision`
                    : `Chapitre ${topic.number} · démarche en préparation`}
                </p>
              </>
            );

            const cardClass =
              "block rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)] transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60";

            return diagnostic ? (
              <Link
                key={topic.id}
                to="/demarche/$id"
                params={{ id: diagnostic.id }}
                className={cardClass}
              >
                {content}
                <span className="mt-2 flex items-center gap-1.5 text-xs font-medium text-primary">
                  Ouvrir la démarche
                  <ArrowRight className="size-3.5" aria-hidden />
                </span>
              </Link>
            ) : (
              <Link key={topic.id} to="/demarche" className={cardClass}>
                {content}
                <span className="mt-2 flex items-center gap-1.5 text-xs font-medium text-primary">
                  Voir le catalogue des démarches
                  <ArrowRight className="size-3.5" aria-hidden />
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
