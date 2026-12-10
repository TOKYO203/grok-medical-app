/**
 * « Labo visuel » — rail premium de la page d'accueil : met en avant les
 * trois sections d'apprentissage par l'image avec de VRAIES vignettes
 * (Wikimedia Commons) plutôt que de simples icônes.
 *
 * Licences des vignettes (déjà vérifiées sur les pages Commons) :
 * - Plasmodium.jpg — CDC / PHIL, domaine public
 * - X-ray_of_lobar_pneumonia.jpg — Mikael Häggström, CC0
 * - Heart-and-lungs.jpg — Gray's Anatomy (1918), domaine public
 */
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";

/**
 * Les vignettes passent par `Special:FilePath`, le service de vignettes de
 * Wikimedia Commons : le paramètre `width` y produit une miniature à la largeur
 * demandée (déjà utilisé par ce rail avant le Lot 7). On s'en sert donc pour la
 * variante mobile — aucun CDN tiers n'est introduit.
 */
const COMMONS_FILE_PATH = "https://commons.wikimedia.org/wiki/Special:FilePath/";

type VisualLabItem = {
  to: "/histologie" | "/imagerie" | "/auscultation";
  /** Nom du fichier Commons (sans paramètre de largeur). */
  file: string;
  /**
   * Dimensions intrinsèques du fichier SOURCE, quand le dépôt les connaît
   * (relevées dans `src/content/data/…`). Elles ne fixent ici que le ratio
   * d'affichage avant chargement — la vignette servie est redimensionnée.
   * Absentes = dimensions inconnues du dépôt : on n'invente pas un ratio.
   */
  width?: number;
  height?: number;
  alt: string;
  kicker: string;
  title: string;
  detail: string;
};

const ITEMS: VisualLabItem[] = [
  {
    to: "/histologie",
    file: "Plasmodium.jpg",
    // src/content/data/histologie/paludisme.json — imageWidth/imageHeight
    width: 440,
    height: 473,
    alt: "Frottis sanguin au Giemsa : anneaux de Plasmodium falciparum",
    kicker: "11 lames · H&E, Ziehl, Giemsa",
    title: "Histologie",
    detail: "Vraies lames commentées + mode auto-évaluation",
  },
  {
    to: "/imagerie",
    file: "X-ray_of_lobar_pneumonia.jpg",
    // src/content/data/imagerie/cxr-001.json — imageWidth/imageHeight
    width: 1280,
    height: 1018,
    alt: "Radiographie thoracique : pneumonie lobaire",
    kicker: "5 cas · méthode A → H",
    title: "Imagerie",
    detail: "Interprétation guidée pas à pas, scorée",
  },
  {
    to: "/auscultation",
    file: "Heart-and-lungs.jpg",
    alt: "Planche anatomique : cœur et poumons, vue antérieure",
    kicker: "Cardio + pulmonaire",
    title: "Auscultation",
    detail: "Foyers et zones sur planche anatomique",
  },
];

export function VisualLabRail() {
  return (
    <div className="grid gap-3 sm:grid-cols-3" data-visual-lab-rail>
      {ITEMS.map((item) => (
        <Link
          key={item.title}
          to={item.to}
          className="optimus-card optimus-interactive-card group relative overflow-hidden p-0 active:scale-[0.99]"
        >
          <span className="block h-28 overflow-hidden bg-secondary">
            <img
              src={`${COMMONS_FILE_PATH}${item.file}?width=800`}
              srcSet={`${COMMONS_FILE_PATH}${item.file}?width=400 400w, ${COMMONS_FILE_PATH}${item.file}?width=800 800w`}
              sizes="(max-width: 640px) 100vw, 33vw"
              width={item.width}
              height={item.height}
              alt={item.alt}
              loading="lazy"
              className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          </span>
          <span className="block p-4">
            <span className="optimus-kicker block text-[10px] font-medium uppercase tracking-[0.14em] text-muted">
              {item.kicker}
            </span>
            <span className="mt-1 flex items-center justify-between font-medium">
              <span>{item.title}</span>
              <ChevronRight className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
            </span>
            <span className="mt-0.5 block text-xs leading-relaxed text-muted">{item.detail}</span>
          </span>
        </Link>
      ))}
    </div>
  );
}
