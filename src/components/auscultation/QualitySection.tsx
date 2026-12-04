import { ArrowUpRight, ExternalLink, Microscope, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { listPulmonaireSounds, listSounds } from "@/lib/auscultation/catalog";
import {
  QUALITY_TIER_LABEL,
  formatDuration,
  formatSampleRate,
  listRecordingClips,
  listRecordingSources,
  qualityTier,
} from "@/lib/auscultation/recordings";
function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-[var(--radius-md)] bg-card px-3 py-2.5 shadow-[var(--shadow-border)]">
      <p className="font-display text-lg font-semibold leading-none">{value}</p>
      <p className="mt-1 text-[10px] uppercase tracking-[0.12em] text-subtle">{label}</p>
    </div>
  );
}

export function QualitySection({ totalFiches }: { totalFiches: number }) {
  const labelById = new Map(
    [...listSounds(), ...listPulmonaireSounds()].map((entry) => [entry.id, entry.label]),
  );
  const clips = listRecordingClips();
  const sources = listRecordingSources();
  const maxClip = Math.max(...clips.map((c) => c.clippingPct));
  const meanSnr = clips.reduce((sum, c) => sum + c.snrDb, 0) / Math.max(clips.length, 1);

  return (
    <section
      id="qualite"
      aria-labelledby="qualite-title"
      className="mt-10 scroll-mt-6 rounded-[var(--radius-lg)] border border-border bg-secondary/30 p-5 md:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-primary">
            <ShieldCheck className="size-3.5" aria-hidden />
            Contrôle qualité
          </p>
          <h2 id="qualite-title" className="mt-1 font-display text-xl font-medium tracking-tight">
            D'où viennent les sons — et comment ils sont vérifiés
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {clips.length} des {totalFiches} fiches sont servies par un enregistrement réel sous
            licence ouverte. Les {totalFiches - clips.length} autres restent des simulations du
            moteur audio, étiquetées comme telles dans la fiche. Aucun enregistrement n'est présenté
            comme un patient sans sa source, sa licence et ses limites.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat value={`${clips.length}/${totalFiches}`} label="Réels" />
          <Stat value={String(sources.length)} label="Sources ouvertes" />
          <Stat value={`${meanSnr.toFixed(0)} dB`} label="SNR moyen" />
          <Stat value={`${maxClip.toFixed(2)} %`} label="Écrêtage max" />
        </div>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-3">
        <div className="rounded-[var(--radius-md)] bg-card p-3 shadow-[var(--shadow-border)]">
          <p className="flex items-center gap-1.5 text-xs font-semibold">
            <Microscope className="size-3.5 text-primary" aria-hidden />
            1. Source vérifiée
          </p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
            Bases hospitalières ouvertes : CirCor DigiScope (PhysioNet, ODC-BY 1.0) et SPRSound
            (CC BY 4.0). La licence autorise l'usage commercial avec attribution ; le nom du
            fichier source est conservé dans les données.
          </p>
        </div>
        <div className="rounded-[var(--radius-md)] bg-card p-3 shadow-[var(--shadow-border)]">
          <p className="flex items-center gap-1.5 text-xs font-semibold">
            <SlidersHorizontal className="size-3.5 text-primary" aria-hidden />
            2. Préparation identique
          </p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
            Extrait de 5 s, fondu de 15 ms, normalisation du pic à −3 dBFS, MP3 48 kbit/s. Aucun filtre
            « esthétique » : le timbre et le bruit de fond d'origine sont conservés.
          </p>
        </div>
        <div className="rounded-[var(--radius-md)] bg-card p-3 shadow-[var(--shadow-border)]">
          <p className="flex items-center gap-1.5 text-xs font-semibold">
            <ShieldCheck className="size-3.5 text-primary" aria-hidden />
            3. Mesures sur le fichier final
          </p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
            SNR (signal/bruit), écrêtage, extension spectrale et fréquence cardiaque sont mesurés
            sur l'extrait AVANT encodage. L'audit de build vérifie ensuite la structure du MP3
            livré (fréquence, débit, durée), la licence, la citation et le budget d'assets.
          </p>
        </div>
      </div>

      <div className="mt-5 overflow-x-auto rounded-[var(--radius-md)] border border-border bg-card">
        <table className="w-full min-w-[42rem] border-collapse text-left text-xs">
          <caption className="sr-only">
            Contrôle qualité des enregistrements auscultatoires réels
          </caption>
          <thead>
            <tr className="border-b border-border text-[10px] uppercase tracking-[0.1em] text-subtle">
              <th scope="col" className="px-3 py-2 font-medium">Fiche</th>
              <th scope="col" className="px-3 py-2 font-medium">Source</th>
              <th scope="col" className="px-3 py-2 font-medium">Sujet</th>
              <th scope="col" className="px-3 py-2 font-medium">Durée</th>
              <th scope="col" className="px-3 py-2 font-medium">SNR</th>
              <th scope="col" className="px-3 py-2 font-medium">Source</th>
              <th scope="col" className="px-3 py-2 font-medium">Verdict</th>
            </tr>
          </thead>
          <tbody>
            {clips.map((clip) => {
              const tier = qualityTier(clip);
              return (
                <tr key={clip.id} className="border-b border-border/60 last:border-0">
                  <th scope="row" className="px-3 py-2 font-medium">
                    {labelById.get(clip.id) ?? clip.id}
                    <span className="ml-1.5 text-[9px] font-normal uppercase tracking-wide text-subtle">
                      {clip.kind === "heart" ? "cœur" : "poumon"}
                    </span>
                  </th>
                  <td className="px-3 py-2 text-muted">{clip.source === "circor" ? "CirCor" : "SPRSound"}</td>
                  <td className="px-3 py-2 text-muted">
                    {clip.subject.ageGroup ?? `${clip.subject.ageYears} ans`} · {clip.subject.site}
                  </td>
                  <td className="px-3 py-2 font-mono tabular-nums text-muted">
                    {formatDuration(clip.durationSec)}
                  </td>
                  <td className="px-3 py-2 font-mono tabular-nums text-muted">{clip.snrDb.toFixed(1)} dB</td>
                  <td className="px-3 py-2 font-mono tabular-nums text-muted">
                    {formatSampleRate(clip.sourceSampleRate)} · MP3 {clip.encoding.bitrateKbps} kbit/s
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={
                        tier === "excellent" || tier === "solide"
                          ? "text-emerald-700 dark:text-emerald-400"
                          : tier === "correct"
                            ? "text-amber-700 dark:text-amber-400"
                            : "text-orange-700 dark:text-orange-400"
                      }
                    >
                      {QUALITY_TIER_LABEL[tier]}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-2">
        {sources.map((source) => (
          <div key={source.url} className="rounded-[var(--radius-md)] bg-card p-3 shadow-[var(--shadow-border)]">
            <p className="text-xs font-semibold">{source.name}</p>
            <p className="mt-1 text-[11px] text-muted">
              {source.authors} · {source.publisher} · {source.year}
            </p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{source.citation}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <a
                href={source.url}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
              >
                Jeu de données
                <ExternalLink className="size-3" aria-hidden />
              </a>
              <a
                href={source.licenseUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
              >
                Licence {source.license}
                <ArrowUpRight className="size-3" aria-hidden />
              </a>
            </div>
          </div>
        ))}
      </div>

      <p className="mt-4 text-[11px] leading-relaxed text-subtle">
        Limites : un enregistrement isolé ne porte pas le diagnostic. L'âge, la morphologie, le site
        d'écoute et la qualité du capteur modifient le timbre ; les annotations de la fiche décrivent
        le signe acoustique, pas l'étiologie du sujet enregistré. Matériel pédagogique — ne remplace
        pas l'examen clinique.
      </p>
    </section>
  );
}
