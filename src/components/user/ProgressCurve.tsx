import { useId, useMemo, useState } from "react";
import { buildProgressSeries, type ProgressPoint } from "@/lib/progress-curve";
import { cn } from "@/lib/utils";

/**
 * E45 — « Courbe de progression ».
 *
 * Graphique SVG sans dépendance, alimenté par `buildProgressSeries` (module
 * pur). Les couleurs passent uniquement par les jetons du thème
 * (`var(--app-primary)`, `var(--app-border)`, `currentColor`) : lisible en
 * thème clair/sombre et avec les quatre palettes d'accent.
 *
 * Accessibilité : le SVG porte `role="img"` + un `aria-label` qui résume la
 * période et le cumul ; le détail de chaque point est fourni dans un tableau
 * `sr-only`. Les boutons 7 j / 30 j font au moins 44 px (`min-h-11`), exposent
 * `aria-pressed` et un anneau de focus plein (`focus-visible:ring-2 ring-ring`).
 * Aucune donnée n'est inventée : l'état vide dépend de la FENÊTRE affichée
 * (`series.totalXp > 0`), pas de tout l'historique — un gain hors fenêtre ne
 * fait pas croire à une courbe vide « fantôme ».
 */

const WINDOWS = [7, 30] as const;
type WindowDays = (typeof WINDOWS)[number];

const PLOT_LEFT = 8;
const PLOT_RIGHT = 312;
const PLOT_BASELINE = 84;
const PLOT_HEIGHT = 68;

function barGeometry(point: ProgressPoint, maxXp: number, slot: number) {
  const barWidth = Math.max(1.5, Math.min(18, slot * 0.62));
  const height = maxXp > 0 ? (point.xp / maxXp) * PLOT_HEIGHT : 0;
  return {
    x: PLOT_LEFT + slot * 0.5 - barWidth / 2,
    y: PLOT_BASELINE - height,
    width: barWidth,
    height,
  };
}

export function ProgressCurve({
  history,
  today,
  className,
}: {
  /** Historique quotidien d'XP (`YYYY-MM-DD` → XP gagné ce jour). */
  history: Record<string, number>;
  /** Jour de référence `YYYY-MM-DD`, obligatoire (rendu SSR/client déterministe). */
  today: string;
  className?: string;
}) {
  const titleId = useId();
  const [days, setDays] = useState<WindowDays>(7);
  const series = useMemo(
    () => buildProgressSeries(history, { today, days }),
    [history, today, days],
  );
  const hasWindowXp = series.totalXp > 0;

  const slot = (PLOT_RIGHT - PLOT_LEFT) / series.points.length;
  const summaryLabel =
    `Courbe d'XP des ${days} derniers jours : ${series.totalXp} XP cumulés, ` +
    `${series.activeDays} jour${series.activeDays > 1 ? "s" : ""} actif` +
    `${series.activeDays > 1 ? "s" : ""}, moyenne ${Math.round(series.averageXp)} XP par jour.`;

  return (
    <section
      className={cn(
        "mt-5 min-w-0 rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)] md:p-5",
        className,
      )}
      aria-labelledby={titleId}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="optimus-kicker text-xs font-medium uppercase tracking-[0.16em]">
            Régularité
          </p>
          <h2
            id={titleId}
            className="mt-0.5 font-display text-xl font-medium tracking-tight md:text-2xl"
          >
            Ta progression
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            Ton XP gagné chaque jour sur les {days} derniers jours
          </p>
        </div>

        <div
          className="flex shrink-0 items-center gap-1 rounded-[var(--radius-md)] bg-secondary p-1"
          role="group"
          aria-label="Période affichée"
        >
          {WINDOWS.map((windowDays) => {
            const pressed = days === windowDays;
            return (
              <button
                key={windowDays}
                type="button"
                aria-pressed={pressed}
                onClick={() => setDays(windowDays)}
                className={cn(
                  "inline-flex min-h-11 items-center justify-center rounded-[var(--radius-sm)] px-3 text-xs font-medium transition-colors motion-reduce:transition-none",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  pressed
                    ? "bg-primary text-primary-fg"
                    : "text-muted hover:bg-card hover:text-fg",
                )}
              >
                {windowDays} j
              </button>
            );
          })}
        </div>
      </div>

      {hasWindowXp ? (
        <>
          <dl className="mt-4 grid grid-cols-3 gap-2">
            <div className="min-w-0 rounded-[var(--radius-md)] bg-secondary px-3 py-2">
              <dt className="text-xs text-muted">Cumul</dt>
              <dd className="mt-0.5 font-display text-lg font-medium tabular-nums text-fg">
                {series.totalXp.toLocaleString("fr-FR")} XP
              </dd>
            </div>
            <div className="min-w-0 rounded-[var(--radius-md)] bg-secondary px-3 py-2">
              <dt className="text-xs text-muted">Jours actifs</dt>
              <dd className="mt-0.5 font-display text-lg font-medium tabular-nums text-fg">
                {series.activeDays}/{days}
              </dd>
            </div>
            <div className="min-w-0 rounded-[var(--radius-md)] bg-secondary px-3 py-2">
              <dt className="text-xs text-muted">Moyenne</dt>
              <dd className="mt-0.5 font-display text-lg font-medium tabular-nums text-fg">
                {Math.round(series.averageXp)} XP/j
              </dd>
            </div>
          </dl>

          <svg
            role="img"
            aria-label={summaryLabel}
            viewBox="0 0 320 96"
            className="mt-4 h-auto w-full text-primary"
          >
            <line
              x1={PLOT_LEFT}
              x2={PLOT_RIGHT}
              y1={PLOT_BASELINE}
              y2={PLOT_BASELINE}
              stroke="var(--app-border)"
              strokeWidth={1}
            />
            {series.points.map((point) => {
              const bar = barGeometry(point, series.maxXp, slot);
              if (bar.height <= 0) return null;
              return (
                <rect
                  key={point.date}
                  x={bar.x}
                  y={bar.y}
                  width={bar.width}
                  height={bar.height}
                  rx={1.5}
                  fill="var(--app-primary)"
                />
              );
            })}
          </svg>

          <table className="sr-only">
            <caption>
              Détail de la courbe d'XP des {days} derniers jours (jour, XP gagné, XP cumulé)
            </caption>
            <thead>
              <tr>
                <th scope="col">Jour</th>
                <th scope="col">XP gagné</th>
                <th scope="col">XP cumulé</th>
              </tr>
            </thead>
            <tbody>
              {series.points.map((point) => (
                <tr key={point.date}>
                  <th scope="row">{point.date}</th>
                  <td>{point.xp}</td>
                  <td>{point.cumulative}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <div className="mt-4 rounded-[var(--radius-md)] bg-secondary px-4 py-5 text-center">
          <p className="text-sm font-medium text-fg">
            Commence une session pour voir ta courbe
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Aucun gain sur les {days} derniers jours. Chaque question, dossier ou fiche lue ajoute
            son XP au jour correspondant — aucune donnée n’est inventée.
          </p>
        </div>
      )}
    </section>
  );
}
