import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { Activity, ChevronRight, ListChecks } from "lucide-react";
import { useEffect, useState } from "react";
import { Page, Shell, PageHeader } from "@/components/shell";
import { listEcg } from "@/lib/ecg/catalog";
import { getParcours } from "@/lib/ecg/parcours/catalog";
import { difficultyLabel, rhythmLabel } from "@/lib/ecg/labels";
import { EcgMonitor } from "@/components/ecg/EcgMonitor";
import { EcgCinema } from "@/components/ecg/EcgCinema";
import { ExamenModeEcg } from "@/components/ecg/ExamenModeEcg";
import { LevelCard } from "@/components/ecg/parcours/LevelCard";
import {
  isUnlockAllActive,
  setUnlockAll,
} from "@/lib/ecg/parcours/progression";

export const Route = createFileRoute("/ecg")({
  component: EcgLibraryPage,
});

/**
 * Parent : décide si on affiche l'enfant (/ecg/$id) ou le hub.
 * Aucun hook ici → pas de violation rules-of-hooks.
 */
function EcgLibraryPage() {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });

  if (pathname !== "/ecg" && pathname !== "/ecg/") {
    return <Outlet />;
  }

  return <EcgHub />;
}

/**
 * Enfant : contient TOUS les hooks (useState, useEffect).
 * Monté uniquement quand on est bien sur /ecg → hooks toujours appelés
 * dans le même ordre.
 */
function EcgHub() {
  const cases = listEcg();
  const parcours = getParcours();

  const [unlockAll, setUnlockAllState] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setUnlockAllState(isUnlockAllActive());
    setMounted(true);
  }, []);

  function toggleUnlockAll() {
    const next = !unlockAll;
    setUnlockAll(next);
    setUnlockAllState(next);
  }

  return (
    <Shell title="ECG">
      <Page
        className="mx-auto max-w-2xl"
        header={
          <PageHeader
            kicker="Parcours d'apprentissage"
            title="Apprendre l'ECG de A à Z"
            description="5 niveaux progressifs, de la lecture du papier à l'interprétation des urgences."
          />
        }
      >
        <Link
          to="/ecg/methode"
          className="mb-4 flex items-center gap-3 rounded-[var(--radius-lg)] bg-primary-soft p-4 ring-1 ring-primary/30 transition hover:ring-primary/60"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-fg">
            <ListChecks size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-medium text-fg">Fiche méthode — lire un ECG en 8 étapes</span>
            <span className="block text-sm text-muted">
              La checklist à garder sous les yeux : seuils, pièges et drapeaux rouges.
            </span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-primary" />
        </Link>

        <div className="space-y-3">
          {parcours.levels.map((level) => (
            <LevelCard key={level.id} level={level} />
          ))}
        </div>

        <div className="mt-6 flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
          <span className="text-subtle">Mode révision libre</span>
          {mounted && (
            <button
              type="button"
              onClick={toggleUnlockAll}
              aria-pressed={unlockAll}
              className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                unlockAll
                  ? "bg-[color:var(--tone-accent)] text-[color:var(--tone-accent-fg)]"
                  : "bg-secondary text-fg hover:bg-surface-2"
              }`}
            >
              {unlockAll ? "Désactiver" : "Tout déverrouiller"}
            </button>
          )}
        </div>

        <section id="ecg-anime" className="mt-6 scroll-mt-24 border-t border-border pt-6">
          <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold">
            <Activity size={18} /> Le tracé se dessine
          </h2>
          <p className="mb-4 text-sm text-subtle">
            Même électrophysiologie, autre point de vue : le tracé s'écrit battement par battement, avec les
            vitesses ×1, ×2 et ×4. Idéal pour comprendre la chronologie P–QRS–T avant de lire un ECG complet.
            L'ancienne page « ECG animé » a été fusionnée ici.
          </p>
          <EcgCinema bpm={75} cycles={6} autoPlay={false} />
        </section>

        <div className="mt-6 border-t border-subtle pt-6">
          <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold">
            <Activity size={18} /> Mode examen libre
          </h2>
          <p className="mb-4 text-sm text-subtle">
            Accès direct aux {cases.length} cas sans parcours guidé. Chaque cas se lit avec la{" "}
            <Link to="/ecg/methode" className="text-primary underline-offset-2 hover:underline">
              fiche méthode en 8 étapes
            </Link>
            .
          </p>
          <EcgMonitor bpm={75} autoStart />
          <p className="mt-2 text-xs text-subtle">
            Astuce : le bouton <strong>PAP</strong> affiche le même tracé en mode papier 12 dérivations, avec le
            créneau d'étalonnage et les références 25 mm/s · 10 mm/mV. Le bouton <strong>Gain</strong> permet de
            comparer 10 et 5 mm/mV ; le plein écran passe en paysage.
          </p>
          <div className="mt-4">
            <ExamenModeEcg />
          </div>
          <div className="mt-4 space-y-2">
            {cases.map((c) => (
              <Link
                key={c.id}
                to="/ecg/$id"
                params={{ id: c.id }}
                className="flex items-center justify-between rounded-lg border border-border p-3 transition hover:border-border-strong"
              >
                <div>
                  <p className="text-sm font-medium">{c.title}</p>
                  <p className="text-xs text-subtle">
                    {difficultyLabel(c.difficulty)} · {rhythmLabel(c.rhythm)}
                  </p>
                </div>
                <ChevronRight size={16} className="text-subtle" />
              </Link>
            ))}
          </div>
        </div>

        <p className="mt-8 border-t border-border pt-4 text-xs text-subtle">
          Contenu pédagogique pour étudiants. Il ne remplace ni l'avis d'un médecin, ni le jugement clinique, et ne
          constitue pas un dispositif médical. Références de lecture : J. Hampton, <em>The ECG Made Easy</em> ;
          recommandations ESC sur le SCA et les arythmies.
        </p>
      </Page>
    </Shell>
  );
}
