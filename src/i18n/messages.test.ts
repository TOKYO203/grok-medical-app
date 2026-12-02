import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_LOCALE, isLocale, localeDir, translate } from "./core.ts";
import { fr } from "./messages/fr.ts";
import { en } from "./messages/en.ts";
import { es } from "./messages/es.ts";
import { pt } from "./messages/pt.ts";

const catalogs = { fr, en, es, pt };

test("fr, en, es et pt sont des catalogues jumeaux aux clés identiques", () => {
  const frKeys = Object.keys(fr).sort();
  assert.ok(frKeys.length >= 100);
  assert.deepEqual(frKeys, Object.keys(en).sort());
  assert.deepEqual(frKeys, Object.keys(es).sort());
  assert.deepEqual(frKeys, Object.keys(pt).sort());
  for (const value of Object.values(fr)) {
    assert.ok(typeof value === "string" || typeof value === "function");
  }
});

test("translate résout les clés simples dans les quatre langues", () => {
  assert.equal(translate("fr", "nav.home", {}, catalogs), "Accueil");
  assert.equal(translate("en", "nav.home", {}, catalogs), "Home");
  assert.equal(translate("es", "nav.home", {}, catalogs), "Inicio");
  assert.equal(translate("pt", "nav.home", {}, catalogs), "Início");
  assert.equal(translate("fr", "nav.search", {}, catalogs), "Rechercher…");
  assert.equal(translate("en", "profil.confort", {}, catalogs), "Study comfort");
  assert.equal(translate("es", "profil.language", {}, catalogs), "Idioma");
  assert.equal(translate("pt", "profil.language", {}, catalogs), "Idioma");
});

test("translate fait un repli sur le français si la clé manque dans la langue", () => {
  // C21 : le registre complet est requis (Record<Locale, MessageCatalog>) ;
  // on retire la clé du seul catalogue anglais pour prouver le repli.
  const partial = { ...catalogs, en: { ...en } };
  delete partial.en["nav.home"];
  assert.equal(translate("en", "nav.home", {}, partial), "Accueil");
});

test("une clé inconnue renvoie la clé elle-même", () => {
  assert.equal(translate("fr", "clé.inconnue", {}, catalogs), "clé.inconnue");
});

test("les contrats de pluriel respectent les gabarits d'origine", () => {
  assert.equal(translate("fr", "dash.questionsLeft", { count: 1 }, catalogs), "1 question restante");
  assert.equal(
    translate("fr", "dash.questionsLeft", { count: 5 }, catalogs),
    "5 questions restantes",
  );
  assert.equal(translate("en", "dash.questionsLeft", { count: 5 }, catalogs), "5 questions left");
  assert.equal(
    translate("es", "dash.questionsLeft", { count: 5 }, catalogs),
    "5 preguntas restantes",
  );
  assert.equal(
    translate("pt", "dash.questionsLeft", { count: 5 }, catalogs),
    "5 perguntas restantes",
  );
  assert.equal(translate("fr", "dash.cardsDue", { count: 1 }, catalogs), "1 carte due");
  assert.equal(translate("fr", "dash.cardsDue", { count: 5 }, catalogs), "5 cartes dues");
  assert.equal(translate("en", "dash.cardsDue", { count: 1 }, catalogs), "1 card due");
  assert.equal(translate("fr", "dash.streakDays", { count: 1 }, catalogs), "1 jour d'affilée");
  assert.equal(translate("fr", "dash.streakDays", { count: 5 }, catalogs), "5 jours d'affilée");
  assert.equal(translate("en", "dash.streakDays", { count: 5 }, catalogs), "5 days in a row");
  assert.equal(translate("fr", "dash.hello", {}, catalogs), "Bonjour");
  assert.equal(translate("fr", "dash.hello", { name: "Fetra" }, catalogs), "Bonjour, Fetra");
  assert.equal(translate("en", "dash.hello", { name: "Fetra" }, catalogs), "Hello, Fetra");
  assert.equal(
    translate("fr", "quiz.correct", { count: 3, xp: 30 }, catalogs),
    "Juste · combo 3 · +30 XP combo",
  );
  assert.equal(
    translate("fr", "quiz.summary", { max: 3 }, catalogs),
    "Combo max 3. L’XP mesure l’effort — la Mastery, la compétence.",
  );
  assert.equal(translate("fr", "onb.step", { current: 2, total: 4 }, catalogs), "Étape 2 sur 4");
  assert.equal(translate("en", "onb.step", { current: 2, total: 4 }, catalogs), "Step 2 of 4");
  assert.equal(translate("es", "onb.step", { current: 2, total: 4 }, catalogs), "Paso 2 de 4");
  assert.equal(translate("pt", "onb.step", { current: 2, total: 4 }, catalogs), "Passo 2 de 4");
  assert.equal(translate("fr", "dash.questionsUnit", {}, catalogs), "questions");
  assert.equal(translate("en", "dash.questionsUnit", {}, catalogs), "questions");
  assert.equal(translate("es", "dash.questionsUnit", {}, catalogs), "preguntas");
  assert.equal(translate("pt", "dash.questionsUnit", {}, catalogs), "perguntas");
  assert.equal(
    translate("fr", "dash.idTooltip", {}, catalogs),
    "Ton identifiant Optimus — il lie tes achats et ton abonnement à ce profil",
  );
  assert.equal(
    translate("en", "dash.idTooltip", {}, catalogs),
    "Your Optimus ID — it links your purchases and subscription to this profile",
  );
  assert.equal(
    translate("es", "dash.idTooltip", {}, catalogs),
    "Tu identificador Optimus — vincula tus compras y tu suscripción a este perfil",
  );
  assert.equal(
    translate("pt", "dash.idTooltip", {}, catalogs),
    "O teu identificador Optimus — liga as tuas compras e a tua subscrição a este perfil",
  );
  assert.equal(translate("fr", "nav.pricing", {}, catalogs), "Combien ça coûte ?");
  assert.equal(translate("en", "nav.pricing", {}, catalogs), "How much does it cost?");
  assert.equal(translate("es", "nav.pricing", {}, catalogs), "¿Cuánto cuesta?");
  assert.equal(translate("pt", "nav.pricing", {}, catalogs), "Quanto custa?");
  assert.equal(translate("fr", "dash.compareTitle", {}, catalogs), "Gratuit ou Premium ?");
  assert.equal(translate("fr", "dash.compareCta", {}, catalogs), "Voir les tarifs");
  assert.equal(translate("en", "dash.compareCta", {}, catalogs), "See pricing");
  assert.equal(translate("es", "dash.compareCta", {}, catalogs), "Ver tarifas");
  assert.equal(translate("pt", "dash.compareCta", {}, catalogs), "Ver preços");
  assert.equal(translate("fr", "dash.new", {}, catalogs), "Actif");
  assert.equal(translate("en", "dash.new", {}, catalogs), "Active");
  assert.equal(translate("es", "dash.new", {}, catalogs), "Activo");
  assert.equal(translate("pt", "dash.new", {}, catalogs), "Ativo");
  assert.equal(translate("fr", "onb.back", {}, catalogs), "Retour");
  assert.equal(translate("en", "onb.back", {}, catalogs), "Back");
  assert.equal(translate("es", "onb.back", {}, catalogs), "Atrás");
  assert.equal(translate("pt", "onb.back", {}, catalogs), "Voltar");
  assert.equal(translate("fr", "onb.subjectsTitle", {}, catalogs), "Tes matières prioritaires ?");
  assert.equal(translate("en", "onb.subjectsTitle", {}, catalogs), "Your priority subjects?");
  assert.equal(translate("es", "onb.subjectsTitle", {}, catalogs), "¿Tus asignaturas prioritarias?");
  assert.equal(translate("pt", "onb.subjectsTitle", {}, catalogs), "As tuas disciplinas prioritárias?");
  assert.equal(translate("fr", "ux.backToTop", {}, catalogs), "Remonter en haut de la page");
  assert.equal(translate("en", "ux.backToTop", {}, catalogs), "Back to top");
  assert.equal(translate("es", "ux.backToTop", {}, catalogs), "Volver arriba");
  assert.equal(translate("pt", "ux.backToTop", {}, catalogs), "Voltar ao topo");
  assert.equal(translate("fr", "ux.resumeKicker", {}, catalogs), "Reprendre où vous étiez");
  assert.equal(translate("en", "ux.resumeKicker", {}, catalogs), "Pick up where you left off");
  assert.equal(translate("es", "ux.resumeKicker", {}, catalogs), "Continúa donde lo dejaste");
  assert.equal(translate("pt", "ux.resumeKicker", {}, catalogs), "Retoma onde ficaste");
  assert.equal(translate("fr", "ux.resumeGo", {}, catalogs), "Reprendre");
  assert.equal(translate("en", "ux.resumeGo", {}, catalogs), "Resume");
  assert.equal(translate("es", "ux.resumeGo", {}, catalogs), "Continuar");
  assert.equal(translate("pt", "ux.resumeGo", {}, catalogs), "Retomar");
  assert.equal(translate("fr", "ux.resumeAria", {}, catalogs), "Revenir à la dernière page consultée");
  assert.equal(translate("en", "ux.resumeAria", {}, catalogs), "Return to the last visited page");
  assert.equal(translate("es", "ux.resumeAria", {}, catalogs), "Volver a la última página visitada");
  assert.equal(translate("pt", "ux.resumeAria", {}, catalogs), "Voltar à última página visitada");
  assert.equal(translate("fr", "ux.refreshAria", {}, catalogs), "Actualiser le contenu");
  assert.equal(translate("en", "ux.refreshAria", {}, catalogs), "Refresh content");
  assert.equal(translate("es", "ux.refreshAria", {}, catalogs), "Actualizar el contenido");
  assert.equal(translate("pt", "ux.refreshAria", {}, catalogs), "Atualizar o conteúdo");
  assert.equal(translate("fr", "ux.badgeUnlocked", {}, catalogs), "Badge débloqué");
  assert.equal(translate("en", "ux.badgeUnlocked", {}, catalogs), "Badge unlocked");
  assert.equal(translate("es", "ux.badgeUnlocked", {}, catalogs), "Insignia desbloqueada");
  assert.equal(translate("pt", "ux.badgeUnlocked", {}, catalogs), "Distintivo desbloqueado");
  assert.equal(translate("fr", "dash.streakTeaser", { days: 2 }, catalogs), "Encore 2 jours avant la Garde de 7 jours");
  assert.equal(translate("en", "dash.streakTeaser", { days: 2 }, catalogs), "Only 2 days left before the 7-day streak badge");
  assert.equal(translate("es", "dash.streakTeaser", { days: 2 }, catalogs), "Solo quedan 2 días para la Guardia de 7 días");
  assert.equal(translate("pt", "dash.streakTeaser", { days: 2 }, catalogs), "Só faltam 2 dias para a Guarda de 7 dias");
  assert.equal(translate("fr", "profil.studyTime", { hours: 3, minutes: 25 }, catalogs), "Temps d'étude total : 3 h 25 min");
  assert.equal(translate("en", "profil.studyTime", { hours: 3, minutes: 25 }, catalogs), "Total study time: 3h 25min");
  assert.equal(translate("es", "profil.studyTime", { hours: 3, minutes: 25 }, catalogs), "Tiempo total de estudio: 3 h 25 min");
  assert.equal(translate("pt", "profil.studyTime", { hours: 3, minutes: 25 }, catalogs), "Tempo total de estudo: 3 h 25 min");
  // Démarche enrichie (douleur thoracique) — onglets, tones et gabarits.
  assert.equal(translate("fr", "demarche.tab.fiche", {}, catalogs), "Fiche");
  assert.equal(translate("en", "demarche.tab.fiche", {}, catalogs), "Sheet");
  assert.equal(translate("es", "demarche.tab.map", {}, catalogs), "Mapa mental");
  assert.equal(translate("pt", "demarche.tab.map", {}, catalogs), "Mapa mental");
  assert.equal(translate("fr", "demarche.tone.urgence", {}, catalogs), "Urgence");
  assert.equal(translate("en", "demarche.tone.urgence", {}, catalogs), "Emergency");
  assert.equal(
    translate("fr", "demarche.cards.progress", { current: 3, total: 12 }, catalogs),
    "Carte 3 sur 12",
  );
  assert.equal(
    translate("en", "demarche.cards.progress", { current: 3, total: 12 }, catalogs),
    "Card 3 of 12",
  );
  assert.equal(translate("fr", "demarche.map.reset", {}, catalogs), "Recentrer");
  assert.equal(translate("pt", "demarche.map.reset", {}, catalogs), "Recentrar");
  // Polish mindmap : criticité, dépliage, affordance de révélation des cartes.
  assert.equal(translate("fr", "demarche.criticity.critique", {}, catalogs), "Critique");
  assert.equal(translate("en", "demarche.criticity.grave", {}, catalogs), "Serious");
  assert.equal(translate("es", "demarche.criticity.examens", {}, catalogs), "Exámenes");
  assert.equal(translate("pt", "demarche.criticity.benin", {}, catalogs), "Benigno");
  assert.equal(translate("fr", "demarche.map.expandAll", {}, catalogs), "Tout déplier");
  assert.equal(
    translate("fr", "demarche.map.expand", { label: "Bilan" }, catalogs),
    "Déplier Bilan",
  );
  assert.equal(
    translate("en", "demarche.map.expand", { label: "Bilan" }, catalogs),
    "Expand Bilan",
  );
  assert.equal(
    translate("fr", "demarche.map.children", { count: 6 }, catalogs),
    "6 sous-branches",
  );
  assert.equal(translate("fr", "demarche.cards.tapToReveal", {}, catalogs), "Toucher pour révéler");
  assert.equal(translate("en", "demarche.cards.tapToReveal", {}, catalogs), "Tap to reveal");
  assert.equal(translate("fr", "demarche.cards.urgency", {}, catalogs), "Urgence");
  assert.equal(translate("fr", "demarche.cards.caution", {}, catalogs), "Piège");
  assert.equal(
    translate("fr", "demarche.cards.xpPerCard", { xp: 5 }, catalogs),
    "+5 XP par carte",
  );
});

test("carte mentale : outils de lecture (recherche, isolement, plein écran, export)", () => {
  // Les 4 catalogues doivent porter les nouvelles clés outillées.
  assert.equal(translate("fr", "demarche.map.focus", {}, catalogs), "Isoler la branche");
  assert.equal(translate("en", "demarche.map.focus", {}, catalogs), "Isolate branch");
  assert.equal(translate("es", "demarche.map.overview", {}, catalogs), "Vista general");
  assert.equal(translate("pt", "demarche.map.overview", {}, catalogs), "Vista geral");
  assert.equal(translate("fr", "demarche.map.overview", {}, catalogs), "Vue d'ensemble");
  assert.equal(translate("fr", "demarche.map.spotlightHint", {}, catalogs), "Double-clic : isoler une branche");
  assert.equal(translate("en", "demarche.map.exitFullscreen", {}, catalogs), "Exit full screen");
  assert.equal(translate("fr", "demarche.map.exportPng", {}, catalogs), "Image PNG");
  assert.equal(translate("es", "demarche.map.noMatch", {}, catalogs), "Sin resultados");
  assert.equal(translate("pt", "demarche.map.search", {}, catalogs), "Procurar um nó…");
  assert.equal(translate("fr", "demarche.map.nodes", { count: 8 }, catalogs), "8 nœuds");
  assert.equal(translate("en", "demarche.map.nodes", { count: 40 }, catalogs), "40 nodes");
  assert.equal(translate("es", "demarche.map.nodes", { count: 2 }, catalogs), "2 nodos");
  assert.equal(translate("pt", "demarche.map.nodes", { count: 5 }, catalogs), "5 nós");
});

test("rails de paquet (flashcards) et de détail (carte mentale) dans les 4 langues", () => {
  // Ces libellés appartiennent aux deux vues d'exploration refondues : le rail
  // doit nommer le paquet, l'état de chaque carte et le détail d'un nœud dans
  // TOUTES les langues (aucun repli silencieux sur le français à l'écran).
  assert.equal(translate("fr", "demarche.cards.packTitle", {}, catalogs), "Paquet de cartes");
  assert.equal(translate("en", "demarche.cards.packTitle", {}, catalogs), "Card pack");
  assert.equal(translate("es", "demarche.cards.packTitle", {}, catalogs), "Paquete de tarjetas");
  assert.equal(translate("pt", "demarche.cards.packTitle", {}, catalogs), "Pacote de cartões");
  assert.equal(
    translate("fr", "demarche.cards.packCounter", { current: 3, total: 12 }, catalogs),
    "3 / 12",
  );
  assert.equal(translate("fr", "demarche.cards.stateKnown", {}, catalogs), "Acquise");
  assert.equal(translate("en", "demarche.cards.stateReview", {}, catalogs), "To review");
  assert.equal(translate("es", "demarche.cards.statePending", {}, catalogs), "Pendiente");
  assert.equal(translate("pt", "demarche.cards.statePending", {}, catalogs), "Pendente");
  assert.equal(translate("fr", "demarche.cards.filterAll", {}, catalogs), "Toutes");
  assert.equal(translate("fr", "demarche.cards.goTo", { n: 4 }, catalogs), "Aller à la carte 4");
  assert.equal(
    translate("fr", "demarche.cards.shortcuts", {}, catalogs),
    "Espace : révéler · ← → : naviguer · 1 / 2 : répondre",
  );
  assert.equal(translate("fr", "demarche.map.leaves", { count: 1 }, catalogs), "1 feuille");
  assert.equal(translate("fr", "demarche.map.leaves", { count: 3 }, catalogs), "3 feuilles");
  assert.equal(translate("en", "demarche.map.leaves", { count: 1 }, catalogs), "1 leaf");
  assert.equal(translate("en", "demarche.map.leaves", { count: 3 }, catalogs), "3 leaves");
  assert.equal(translate("es", "demarche.map.leaves", { count: 3 }, catalogs), "3 hojas");
  assert.equal(translate("pt", "demarche.map.leaves", { count: 3 }, catalogs), "3 folhas");
  assert.equal(
    translate("fr", "demarche.map.selectChild", { label: "Bilan" }, catalogs),
    "Sélectionner Bilan",
  );
  assert.equal(translate("en", "demarche.map.child", {}, catalogs), "Sub-branch");
  assert.equal(
    translate("fr", "demarche.map.detailAria", {}, catalogs),
    "Détail du nœud sélectionné",
  );
});

test("année, ligue et niveau gardent leur formulation par langue", () => {
  assert.equal(translate("fr", "dash.yearShort", { year: 1 }, catalogs), "1re année");
  assert.equal(translate("fr", "dash.yearShort", { year: 5 }, catalogs), "5e année");
  assert.equal(translate("fr", "dash.yearShort", { year: 0 }, catalogs), "Cursus");
  assert.equal(translate("en", "dash.yearShort", { year: 1 }, catalogs), "1st year");
  assert.equal(translate("en", "dash.yearShort", { year: 5 }, catalogs), "5th year");
  assert.equal(translate("en", "dash.yearShort", { year: 0 }, catalogs), "Curriculum");
  assert.equal(translate("es", "dash.yearShort", { year: 5 }, catalogs), "5.º año");
  assert.equal(translate("pt", "dash.yearShort", { year: 5 }, catalogs), "5.º ano");
  const sep = translate("fr", "dash.levelSep", {}, catalogs);
  assert.equal(
    translate("fr", "dash.levelWithTitle", { level: 3, title: "Confirmé" }, catalogs),
    "Niveau 3" + sep + "Confirmé",
  );
  assert.equal(translate("fr", "dash.league", { label: "Or" }, catalogs), "ligue Or");
  assert.equal(translate("en", "dash.league", { label: "Gold" }, catalogs), "Gold league");
  assert.equal(translate("es", "dash.league", { label: "Oro" }, catalogs), "liga Oro");
  assert.equal(translate("pt", "dash.league", { label: "Ouro" }, catalogs), "liga Ouro");
});

test("les utilitaires de locale exposent le contrat des quatre langues", () => {
  assert.equal(DEFAULT_LOCALE, "fr");
  assert.equal(isLocale("fr"), true);
  assert.equal(isLocale("en"), true);
  assert.equal(isLocale("es"), true);
  assert.equal(isLocale("pt"), true);
  assert.equal(isLocale("mg"), false);
  assert.equal(localeDir("fr"), "ltr");
  assert.equal(localeDir("en"), "ltr");
  assert.equal(localeDir("es"), "ltr");
  assert.equal(localeDir("pt"), "ltr");
});

test("mode focus du lecteur de quiz (D33 — Session 16)", () => {
  // Les 4 catalogues doivent porter les clés du mode focus.
  assert.equal(translate("fr", "quiz.focus", {}, catalogs), "Mode focus");
  assert.equal(translate("en", "quiz.focus", {}, catalogs), "Focus mode");
  assert.equal(translate("es", "quiz.focus", {}, catalogs), "Modo de concentración");
  assert.equal(translate("pt", "quiz.focus", {}, catalogs), "Modo de foco");
  assert.equal(translate("fr", "quiz.exitFocus", {}, catalogs), "Quitter le mode focus");
  assert.equal(translate("en", "quiz.exitFocus", {}, catalogs), "Exit focus mode");
});
