import { ChevronRight } from "lucide-react";
import type { ParcoursPlan } from "@/lib/parcours/plan";
import { cn } from "@/lib/utils";

export type ParcoursExplorerGroup = {
  specialtyId: string;
  specialtyLabel: string;
  specialtyIcon: string;
  plans: ParcoursPlan[];
};

/**
 * Section secondaire « Explorer les parcours ».
 *
 * Une spécialité = un bloc natif `<details>` (clavier gratuit, pas d'état
 * React) ; chaque parcours de la spécialité peut être affiché en tête de page.
 * Aucun défilement automatique n'est déclenché : l'utilisateur garde la main.
 */
export function ParcoursExplorer({
  groups,
  selectedPlanId,
  onSelect,
}: {
  groups: ParcoursExplorerGroup[];
  selectedPlanId: string | null;
  onSelect: (planId: string) => void;
}) {
  return (
    <div className="space-y-2">
      {groups.map((group) => {
        const stepCount = group.plans.reduce((sum, plan) => sum + plan.steps.length, 0);
        return (
          <details
            key={group.specialtyId}
            className="group rounded-[var(--radius-lg)] bg-card shadow-[var(--shadow-border)]"
            data-explore-specialty={group.specialtyId}
          >
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
              <span className="text-xl" aria-hidden>
                {group.specialtyIcon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{group.specialtyLabel}</span>
                <span className="block text-xs text-muted">
                  {group.plans.length} parcours · {stepCount} étape{stepCount > 1 ? "s" : ""}
                </span>
              </span>
              <ChevronRight
                className="accordion-chevron size-4 shrink-0 text-subtle"
                aria-hidden
              />
            </summary>
            <ul className="border-t border-border px-4 py-1">
              {group.plans.map((plan) => {
                const selected = plan.id === selectedPlanId;
                return (
                  <li
                    key={plan.id}
                    className="flex flex-wrap items-center gap-3 border-b border-border/60 py-3 last:border-b-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{plan.label}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        {plan.positionLabel} · {plan.doneCount}/{plan.steps.length} terminée
                        {plan.doneCount > 1 ? "s" : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelect(plan.id)}
                      disabled={selected}
                      aria-pressed={selected}
                      data-explore-plan={plan.id}
                      className={cn(
                        "inline-flex min-h-11 items-center justify-center rounded-full px-4 text-xs font-semibold transition-colors motion-reduce:transition-none",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
                        selected
                          ? "bg-secondary text-muted"
                          : "bg-primary text-primary-fg hover:opacity-90",
                      )}
                    >
                      {selected ? "Affiché" : "Afficher"}
                    </button>
                  </li>
                );
              })}
            </ul>
          </details>
        );
      })}
    </div>
  );
}
