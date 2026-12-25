/**
 * Correspondance stricte entre un libellé de spécialité et sa photographie.
 *
 * Ne pas utiliser de `includes()` ici : « neurologie » contient la chaîne
 * « urologie », ce qui faisait afficher l'appareil urinaire sur la carte Neuro.
 */
const SPECIALTY_PHOTOS: Record<string, string> = {
  cardiologie: "/nosographie/cardiologie-heart.jpg",
  hematologie: "/nosographie/hematologie.jpg",
  infectiologie: "/nosographie/infectiologie.jpg",
  pneumologie: "/nosographie/pneumologie.jpg",
  nephrologie: "/nosographie/nephrologie.jpg",
  "chirurgie-viscerale": "/nosographie/chirurgie.jpg",
  urologie: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a4/Urinary_system.jpg/1280px-Urinary_system.jpg",
  endocrinologie: "/nosographie/endocrinologie.jpg",
  metabolisme: "/nosographie/metabolisme.jpg",
  dermatologie: "/nosographie/dermatologie.jpg",
  pediatrie: "/nosographie/pediatrie.jpg",
  "gynecologie-obstetrique": "/nosographie/gynecologie-obstetrique.jpg",
  psychiatrie: "/nosographie/psychiatrie.jpg",
  orl: "/nosographie/orl.jpg",
  rhumatologie: "/nosographie/rhumatologie.jpg",
  orthopedie: "/nosographie/orthopedie.jpg",
  "gastro-enterologie": "/nosographie/gastro-enterologie.jpg",
  urgences: "/nosographie/urgences.jpg",
  reanimation: "/nosographie/reanimation.jpg",
  ophtalmologie: "/nosographie/ophtalmologie.jpg",
  stomatologie: "/nosographie/stomatologie.jpg",
};

function normalizeSpecialty(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[’']/g, "-")
    .replace(/[\s_]+/g, "-");
}

/** Retourne null si aucune correspondance exacte n'est définie. */
export function specialtyPhotoFor(specialty: string): string | null {
  const key = normalizeSpecialty(specialty);
  if (key === "neurochirurgie") return null;
  return SPECIALTY_PHOTOS[key] ?? null;
}
