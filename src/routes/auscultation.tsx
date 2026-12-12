import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Filter, HeartPulse, RotateCcw, Search, SlidersHorizontal, Waves, Wind, X } from "lucide-react";
import { Page, PageHeader, Shell } from "@/components/shell";
import { cn } from "@/lib/utils";
import {
  foyerById,
  getFiche,
  getPulmonaireFiche,
  listPulmonaireSounds,
  listSounds,
  pulmonaireZoneById,
  type AuscultationSoundEntry,
  type PulmonaireSoundEntry,
} from "@/lib/auscultation/catalog";
import { isSupported, playLungSound, playSound, stop } from "@/lib/auscultation/engine";
import { buildCycle } from "@/lib/auscultation/phonocardiogram";
import {
  getRecordingClip,
  hasRecording,
  listRecordingClips,
  listRecordingSources,
} from "@/lib/auscultation/recordings";
import { ThoraxMap, THORAX_LEGEND, type FoyerId } from "@/components/auscultation/ThoraxMap";
import { RecordingPlayer } from "@/components/auscultation/RecordingPlayer";
import { SyntheticPlayer } from "@/components/auscultation/SyntheticPlayer";
import { SoundCard } from "@/components/auscultation/SoundCard";
import { QualitySection } from "@/components/auscultation/QualitySection";
import {
  CATEGORIE_LABEL,
  HeartFicheDetail,
  LungFicheDetail,
  RespiratoryStrip,
  TimingStrip,
} from "@/components/auscultation/FicheDetail";
import {
  AuscultationPlaybackProvider,
  usePlaybackControls,
} from "@/components/auscultation/playback";
import { ExamenMode } from "@/components/auscultation/ExamenMode";

export const Route = createFileRoute("/auscultation")({ component: AuscultationPage });

type Tab = "cardiaque" | "pulmonaire";

const NO_PARAMS: Record<string, number> = {};

/** Applique la vitesse de lecture aux params audio (même logique que le moteur). */
function scaleAudioParams(params: Record<string, number>, rate: number): Record<string, number> {
  if (rate === 1) return params;
  const scaled: Record<string, number> = {};
  for (const [key, value] of Object.entries(params)) {
    if (key === "bpm" || key === "bpmMin" || key === "bpmMax" || key === "breathsPerMin") {
      scaled[key] = value * rate;
    } else if (key.endsWith("Ms") || key.endsWith("Dur")) {
      scaled[key] = value / rate;
    } else {
      scaled[key] = value;
    }
  }
  return scaled;
}

function AuscultationPage() {
  const totalFiches = listSounds().length + listPulmonaireSounds().length;

  return (
    <Shell title="Auscultation">
      <Page
        className="mx-auto max-w-6xl"
        header={
          <PageHeader
            kicker="Sémiologie · Oreille clinique"
            title="Auscultation"
            description="Écouter, situer, nommer : bruits du cœur et du poumon, enregistrements réels quand ils existent, simulations étiquetées sinon. Topographie, timing, timbre, manœuvres et pièges — 20 fiches."
            action={
              <div className="flex flex-wrap gap-1.5">
                <span className="optimus-type-badge bg-primary-soft text-primary">
                  {listRecordingClips().length} enregistrements réels
                </span>
                <span className="optimus-type-badge bg-secondary text-muted">
                  {totalFiches - listRecordingClips().length} simulations
                </span>
                <span className="optimus-type-badge bg-secondary text-muted">
                  {listRecordingSources().length} sources ouvertes
                </span>
              </div>
            }
          />
        }
      >
        <AuscultationPlaybackProvider>
          <AuscultationWorkspace totalFiches={totalFiches} />
        </AuscultationPlaybackProvider>
      </Page>
    </Shell>
  );
}

function AuscultationWorkspace({ totalFiches }: { totalFiches: number }) {
  const [tab, setTab] = useState<Tab>("cardiaque");
  const [selectedId, setSelectedId] = useState<string>("b1-b2-normal");
  const [activeFoyer, setActiveFoyer] = useState<FoyerId | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const [onlyReal, setOnlyReal] = useState(false);
  const [query, setQuery] = useState("");
  const [synthPlaying, setSynthPlaying] = useState(false);
  const [synthRate, setSynthRate] = useState(1);
  const [canPlay, setCanPlay] = useState(false);
  const detailRef = useRef<HTMLDivElement | null>(null);

  const controls = usePlaybackControls();
  const isLung = tab === "pulmonaire";

  // isSupported() lit `window` : on l'évalue après le montage (hydratation).
  useEffect(() => setCanPlay(isSupported()), []);
  useEffect(() => () => stop(), []);

  // Un enregistrement réel démarre → coupe l'état « synthèse en cours ».
  useEffect(() => {
    if (controls.playing) setSynthPlaying(false);
  }, [controls.playing]);

  const heartFiche = !isLung ? getFiche(selectedId) : undefined;
  const lungFiche = isLung ? getPulmonaireFiche(selectedId) : undefined;
  const clip = getRecordingClip(selectedId);

  const entries: (AuscultationSoundEntry | PulmonaireSoundEntry)[] = isLung
    ? listPulmonaireSounds()
    : listSounds();
  const available = entries.filter((e) => e.status === "available");

  const categories = useMemo(() => {
    const set = new Map<string, number>();
    for (const e of available) set.set(e.categorie, (set.get(e.categorie) ?? 0) + 1);
    return [...set.entries()].sort((a, b) => b[1] - a[1]);
  }, [available]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return available.filter((entry) => {
      if (filter !== "all" && entry.categorie !== filter) return false;
      if (onlyReal && !hasRecording(entry.id)) return false;
      if (!q) return true;
      const focus = isLung
        ? ((entry as PulmonaireSoundEntry).zones ?? [])
            .map((z) => pulmonaireZoneById(z)?.label ?? "")
            .join(" ")
        : ((entry as AuscultationSoundEntry).foyers ?? [])
            .map((f) => foyerById(f)?.label ?? "")
            .join(" ");
      return `${entry.label} ${entry.categorie} ${focus}`.toLowerCase().includes(q);
    });
  }, [available, filter, isLung, onlyReal, query]);

  // Trois filtres se cumulent : l'état vide doit proposer de tout réinitialiser.
  const filtersActive = filter !== "all" || onlyReal || query.trim().length > 0;

  function resetFilters() {
    setFilter("all");
    setOnlyReal(false);
    setQuery("");
  }

  const ficheParams = (heartFiche ?? lungFiche)?.audio.params ?? NO_PARAMS;
  const fichePreset =
    (heartFiche ?? lungFiche)?.audio.preset ?? (isLung ? "normal_vesicular" : "normal_s1s2");
  const monitorCycle = useMemo(
    () => buildCycle(fichePreset, ficheParams),
    [fichePreset, ficheParams],
  );

  const monitorFoyer: FoyerId | null =
    activeFoyer ??
    ((heartFiche?.foyer?.[0] as FoyerId | undefined) ??
      (lungFiche?.zone?.[0] as FoyerId | undefined) ??
      null);

  const synthIsPlaying = synthPlaying && !clip;

  function startSynth(preset: string, params: Record<string, number>, lung: boolean) {
    stop();
    controls.pause();
    const scaled = scaleAudioParams(params, synthRate);
    if (lung) playLungSound(preset, scaled);
    else playSound(preset, scaled);
    setSynthPlaying(true);
  }

  function toggleSynth(preset: string, params: Record<string, number>, lung: boolean) {
    if (synthPlaying) {
      stop();
      setSynthPlaying(false);
      return;
    }
    startSynth(preset, params, lung);
  }

  function toggleSynthRate(next: number) {
    if (next === synthRate) return;
    setSynthRate(next);
    if (!synthPlaying) return;
    const f = heartFiche ?? lungFiche;
    if (!f) return;
    const scaled = scaleAudioParams(f.audio.params, next);
    if (isLung) playLungSound(f.audio.preset, scaled);
    else playSound(f.audio.preset, scaled);
  }

  function syncFoyer(id: string) {
    if (isLung) {
      const f = getPulmonaireFiche(id);
      setActiveFoyer((f?.zone?.[0] as FoyerId | undefined) ?? null);
    } else {
      const f = getFiche(id);
      setActiveFoyer((f?.foyer?.[0] as FoyerId | undefined) ?? null);
    }
  }

  function selectSound(id: string, opts: { scroll?: boolean } = {}) {
    const same = id === selectedId;
    if (same) {
      const c = getRecordingClip(id);
      if (c) controls.toggle(c);
      else {
        const f = isLung ? getPulmonaireFiche(id) : getFiche(id);
        if (f) toggleSynth(f.audio.preset, f.audio.params, isLung);
      }
      return;
    }

    stop();
    setSynthPlaying(false);
    setSelectedId(id);
    syncFoyer(id);

    const c = getRecordingClip(id);
    if (c) {
      controls.playClip(c);
    } else {
      controls.pause();
      const f = isLung ? getPulmonaireFiche(id) : getFiche(id);
      if (f) startSynth(f.audio.preset, f.audio.params, isLung);
    }

    if (
      opts.scroll !== false &&
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 1023px)").matches
    ) {
      requestAnimationFrame(() => {
        detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }

  function changeTab(next: Tab) {
    if (next === tab) return;
    stop();
    controls.pause();
    setSynthPlaying(false);
    setFilter("all");
    setQuery("");
    setTab(next);
    const first = next === "pulmonaire" ? listPulmonaireSounds()[0] : listSounds()[0];
    if (first) {
      setSelectedId(first.id);
      if (next === "pulmonaire") {
        setActiveFoyer((getPulmonaireFiche(first.id)?.zone?.[0] as FoyerId) ?? null);
      } else {
        setActiveFoyer((getFiche(first.id)?.foyer?.[0] as FoyerId) ?? null);
      }
    }
  }

  const detailPlaying = clip
    ? controls.activeId === selectedId && controls.playing
    : synthPlaying && !clip;

  const summaryFor = (entry: AuscultationSoundEntry | PulmonaireSoundEntry) => {
    if (isLung) {
      const lf = getPulmonaireFiche(entry.id);
      return lf ? `${lf.timing.moment} — ${lf.timing.caractere}` : "";
    }
    const hf = getFiche(entry.id);
    return hf ? `${hf.timing.phase} — ${hf.timbre}` : "";
  };

  const focusLabelsFor = (entry: AuscultationSoundEntry | PulmonaireSoundEntry) =>
    isLung
      ? ((entry as PulmonaireSoundEntry).zones ?? []).map(
          (z) => pulmonaireZoneById(z)?.short ?? z,
        )
      : ((entry as AuscultationSoundEntry).foyers ?? []).map(
          (f) => foyerById(f)?.short ?? f,
        );

  return (
    <>
      {/* ─────────────────────────── Studio d'écoute ─────────────────────────── */}
      <section aria-labelledby="studio-title" className="mb-6">
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <ThoraxMap
              mode={tab}
              activeFoyer={monitorFoyer ?? undefined}
              onFoyerClick={setActiveFoyer}
            />
            <ul className="mt-2 grid grid-cols-2 gap-1 sm:grid-cols-3" aria-label="Repères numérotés">
              {THORAX_LEGEND[tab].map((marker, i) => {
                const isActive = monitorFoyer === marker.id;
                return (
                  <li key={marker.id}>
                    <button
                      type="button"
                      onClick={() => setActiveFoyer(marker.id)}
                      aria-pressed={isActive}
                      className={cn(
                        "flex w-full items-center gap-1.5 rounded-full border px-2 py-1 text-left text-[10px] leading-tight transition-colors",
                        isActive
                          ? "border-accent bg-secondary text-fg"
                          : "border-border bg-card text-muted hover:text-fg",
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-4 shrink-0 items-center justify-center rounded-full font-mono text-[9px] font-bold",
                          isActive ? "bg-secondary text-fg ring-1 border border-accent" : "bg-secondary text-subtle",
                        )}
                      >
                        {i + 1}
                      </span>
                      <span className="truncate">{marker.short}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                  À l'écoute
                </p>
                <h2 id="studio-title" className="mt-0.5 font-display text-xl font-medium tracking-tight">
                  {heartFiche?.label ?? lungFiche?.label ?? "Choisissez un son"}
                </h2>
                <p className="mt-0.5 font-mono text-[11px] text-subtle">
                  {(heartFiche ?? lungFiche)?.timing.schema ?? ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="optimus-type-badge bg-secondary text-muted">
                  {CATEGORIE_LABEL[(heartFiche ?? lungFiche)?.categorie ?? ""] ??
                    (heartFiche ?? lungFiche)?.categorie}
                </span>
                {clip ? (
                  <span className="optimus-type-badge bg-primary-soft text-primary">Réel</span>
                ) : (
                  <span className="optimus-type-badge bg-amber-500/15 text-amber-700 dark:text-amber-300">
                    Simulation
                  </span>
                )}
              </div>
            </div>

            {clip ? (
              <RecordingPlayer clip={clip} />
            ) : (
              <SyntheticPlayer
                cycle={monitorCycle}
                playing={synthIsPlaying}
                rate={synthRate}
                disabled={!canPlay}
                onToggle={() => {
                  const f = heartFiche ?? lungFiche;
                  if (f) toggleSynth(f.audio.preset, f.audio.params, isLung);
                }}
                onRate={toggleSynthRate}
              />
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-[var(--radius-md)] bg-card p-3 shadow-[var(--shadow-border)]">
                <p className="text-[9px] font-medium uppercase tracking-[0.14em] text-subtle">
                  {isLung ? "Cycle respiratoire" : "Timing cardiaque"}
                </p>
                <div className="mt-1.5">
                  {isLung ? (
                    <RespiratoryStrip
                      inspirationMs={
                        ((heartFiche ?? lungFiche)?.audio.params as { inspirationMs?: number })
                          ?.inspirationMs
                      }
                      expirationMs={
                        ((heartFiche ?? lungFiche)?.audio.params as { expirationMs?: number })
                          ?.expirationMs
                      }
                      phase={lungFiche?.timing.phase}
                    />
                  ) : (
                    <TimingStrip
                      systoleMs={
                        ((heartFiche ?? lungFiche)?.audio.params as { systoleMs?: number })?.systoleMs
                      }
                      diastoleMs={
                        ((heartFiche ?? lungFiche)?.audio.params as { diastoleMs?: number })?.diastoleMs
                      }
                    />
                  )}
                </div>
              </div>
              <div className="rounded-[var(--radius-md)] bg-card p-3 shadow-[var(--shadow-border)]">
                <p className="text-[9px] font-medium uppercase tracking-[0.14em] text-subtle">
                  {clip ? "Provenance" : "Moteur"}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted">
                  {clip
                    ? `${clip.source === "circor" ? "CirCor DigiScope · ODC-BY" : "SPRSound · CC BY"} — ${clip.subject.ageGroup ?? `${clip.subject.ageYears} ans`}, site ${clip.subject.site}.`
                    : "Synthèse Web Audio (timing et timbre pédagogiques), sans enregistrement patient."}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ─────────────────────────── Les quatre réflexes ─────────────────────────── */}
      <section aria-labelledby="protocole-title" className="mb-8">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2
            id="protocole-title"
            className="font-display text-base font-medium tracking-tight"
          >
            Les quatre réflexes avant d'écouter
          </h2>
          <span className="hidden text-[10px] uppercase tracking-[0.14em] text-subtle sm:block">
            Protocole d'auscultation
          </span>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Silencieux et dévêtu", "Pièce calme, torse nu, respiration tranquille ; jamais à travers un vêtement."],
            ["Bonne face du stéthoscope", "Cloche pour les bruits graves (B3, B4, souffle mitral), membrane pour les souffles aigus."],
            ["Comparer", "Droit/gauche, foyers et zones ; repérer le maximum d'intensité et son irradiation."],
            ["Faire varier", "Inspiration profonde (cœur droit), décubitus latéral gauche (mitral), Valsalva."],
          ].map(([title, body], i) => (
            <div
              key={title}
              className="rounded-[var(--radius-md)] border border-border bg-card p-3 shadow-[var(--shadow-border)]"
            >
              <div className="flex items-center gap-2">
                <span className="flex size-5 items-center justify-center rounded-full bg-secondary font-mono text-[10px] font-semibold text-muted">
                  {i + 1}
                </span>
                <p className="text-xs font-semibold leading-tight">{title}</p>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ─────────────────────────── Bibliothèque ─────────────────────────── */}
      <section aria-labelledby="bibliotheque-title" className="mb-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="bibliotheque-title" className="font-display text-xl font-medium tracking-tight">
              Bibliothèque auscultatoire
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              {filtered.length} son{filtered.length > 1 ? "s" : ""} · cliquez une carte pour
              sélectionner et écouter
            </p>
          </div>
          <div
            role="tablist"
            aria-label="Type d'auscultation"
            className="inline-flex rounded-full bg-secondary p-1 shadow-[var(--shadow-border)]"
          >
            {(
              [
                ["cardiaque", "Cœur", HeartPulse],
                ["pulmonaire", "Poumons", Wind],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => changeTab(value)}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors",
                  tab === value ? "bg-card text-fg shadow-[var(--shadow-soft)]" : "text-muted hover:text-fg",
                )}
              >
                <Icon className="size-3.5" aria-hidden />
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="relative min-w-[12rem] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-subtle" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un son, un foyer…"
              aria-label="Rechercher dans la bibliothèque"
              className="h-9 w-full rounded-full border border-border bg-card pl-8 pr-3 text-xs text-fg placeholder:text-subtle focus:border-primary/50 focus:outline-none focus:ring-1 focus:ring-primary/30"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Effacer la recherche"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-subtle hover:text-fg"
              >
                <X className="size-3" aria-hidden />
              </button>
            ) : null}
          </label>

          <div className="flex flex-1 flex-wrap items-center gap-1.5">
            <Filter className="size-3 text-subtle" aria-hidden />
            <button
              type="button"
              onClick={() => setFilter("all")}
              aria-pressed={filter === "all"}
              className={cn(
                "rounded-full border px-2.5 py-1 text-[10px] font-medium transition-colors",
                filter === "all"
                  ? "border-primary bg-primary-soft text-primary"
                  : "border-border bg-card text-muted hover:text-fg",
              )}
            >
              Tout
            </button>
            {categories.map(([categorie, count]) => (
              <button
                key={categorie}
                type="button"
                onClick={() => setFilter(categorie)}
                aria-pressed={filter === categorie}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[10px] font-medium transition-colors",
                  filter === categorie
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-border bg-card text-muted hover:text-fg",
                )}
              >
                {CATEGORIE_LABEL[categorie] ?? categorie}
                <span className="ml-1 tabular-nums text-subtle">{count}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setOnlyReal((v) => !v)}
              aria-pressed={onlyReal}
              className={cn(
                "ml-auto inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-medium transition-colors",
                onlyReal
                  ? "border-primary bg-primary-soft text-primary"
                  : "border-border bg-card text-muted hover:text-fg",
              )}
            >
              <Waves className="size-3" aria-hidden />
              Enregistrements réels
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-5 lg:grid-cols-3">
          <div className="space-y-2 lg:col-span-1">
            {filtered.length === 0 ? (
              <div className="rounded-[var(--radius-md)] border border-dashed border-border p-6 text-center text-sm text-muted">
                <p>Aucun son ne correspond à ce filtre.</p>
                {filtersActive ? (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-xs font-medium text-fg transition-colors hover:bg-primary-soft hover:text-primary"
                  >
                    <RotateCcw className="size-3.5" aria-hidden />
                    Réinitialiser les filtres
                  </button>
                ) : null}
              </div>
            ) : (
              filtered.map((entry, i) => {
                const entryClip = getRecordingClip(entry.id);
                const cardPlaying = entryClip
                  ? controls.activeId === entry.id && controls.playing
                  : synthPlaying && selectedId === entry.id;
                return (
                  <SoundCard
                    key={entry.id}
                    entry={entry}
                    index={i}
                    selected={entry.id === selectedId}
                    playing={cardPlaying}
                    clip={entryClip}
                    focusLabels={focusLabelsFor(entry)}
                    summary={summaryFor(entry)}
                    audioUnavailable={!canPlay}
                    onSelect={() => selectSound(entry.id)}
                  />
                );
              })
            )}
          </div>

          <div ref={detailRef} className="scroll-mt-4 lg:col-span-2">
            {heartFiche ? (
              <HeartFicheDetail
                fiche={heartFiche}
                clip={clip}
                playing={detailPlaying}
                canPlay={clip ? true : canPlay}
                onToggle={() => {
                  if (clip) controls.toggle(clip);
                  else toggleSynth(heartFiche.audio.preset, heartFiche.audio.params, false);
                }}
              />
            ) : lungFiche ? (
              <LungFicheDetail
                fiche={lungFiche}
                clip={clip}
                playing={detailPlaying}
                canPlay={clip ? true : canPlay}
                onToggle={() => {
                  if (clip) controls.toggle(clip);
                  else toggleSynth(lungFiche.audio.preset, lungFiche.audio.params, true);
                }}
              />
            ) : (
              <div className="flex min-h-64 items-center justify-center rounded-[var(--radius-lg)] border border-dashed border-border p-8 text-center text-sm text-muted">
                Sélectionnez un son dans la bibliothèque.
              </div>
            )}
          </div>
        </div>
      </section>

      <ExamenMode />

      <QualitySection totalFiches={totalFiches} />

      {/* Note de méthode, discrète et vérifiable */}
      <p className="mt-4 flex items-start gap-2 text-[11px] leading-relaxed text-subtle">
        <SlidersHorizontal className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        Les sons réels sont des extraits de bases hospitalières ouvertes (CirCor/PhysioNet, SPRSound)
        recadrés et normalisés ; les autres fiches utilisent le moteur de synthèse de l'application.
        Aucun enregistrement n'est inventé ni attribué à un patient sans source.
      </p>
    </>
  );
}
