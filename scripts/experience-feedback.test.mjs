import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const engine = readFileSync(new URL("../src/lib/experience-feedback.ts", import.meta.url), "utf8");
const controls = readFileSync(
  new URL("../src/components/experience-controls.tsx", import.meta.url),
  "utf8",
);
const quiz = readFileSync(new URL("../src/components/quiz-player.tsx", import.meta.url), "utf8");
const milestones = readFileSync(
  new URL("../src/components/experience-milestone-bridge.tsx", import.meta.url),
  "utf8",
);
const motionBridge = readFileSync(
  new URL("../src/components/experience-motion-bridge.tsx", import.meta.url),
  "utf8",
);
const root = readFileSync(new URL("../src/routes/__root.tsx", import.meta.url), "utf8");
const shell = readFileSync(new URL("../src/components/shell.tsx", import.meta.url), "utf8");
const profile = readFileSync(new URL("../src/routes/profil.tsx", import.meta.url), "utf8");
const premium = readFileSync(new URL("../src/routes/pro.tsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
// Phase 3 (i18n) : la copie française visible vit dans le catalogue de messages.
const frCatalog = readFileSync(new URL("../src/i18n/messages/fr.ts", import.meta.url), "utf8");

test("sensory feedback is user-configurable and local-only", () => {
  assert.match(engine, /optimus-experience-v1/);
  assert.match(engine, /sounds:\s*true/);
  assert.match(engine, /haptics:\s*true/);
  assert.match(engine, /enhancedMotion:\s*true/);
  assert.match(engine, /volume:\s*0\.7/);
  assert.match(controls, /Désactiver les sons|Activer les sons/);
  assert.match(controls, /Désactiver les vibrations|Activer les vibrations/);
});

test("volume is persisted and stays compatible with older local data", () => {
  // Les anciennes sauvegardes n'avaient pas `volume` : normalizeExperiencePreferences
  // doit compléter sans réinitialiser sounds/haptics/enhancedMotion.
  assert.match(engine, /normalizeExperiencePreferences/);
  assert.match(engine, /clampVolume/);
  assert.match(engine, /Number\.isFinite/);
  assert.match(engine, /Math\.min\(1, Math\.max\(0,/);
  assert.match(engine, /volume:\s*clampVolume\(parsed\?\.volume\)/);
  assert.match(engine, /JSON\.stringify\(normalized\)/);
  assert.match(engine, /localStorage\.getItem\(STORAGE_KEY\)/);
});

test("sound can be tested explicitly and never fails silently or loudly", () => {
  assert.match(engine, /export async function testExperienceSound/);
  assert.match(engine, /AudioTestResult = "played" \| "blocked" \| "unsupported"/);
  assert.match(engine, /hasUserActivation/);
  assert.match(engine, /resume\(\)\.catch/);
  assert.match(engine, /if \(!hasUserActivation\(\)\) return;/);
  assert.match(controls, /Tester le son/);
  assert.match(controls, /type="range"/);
  assert.match(controls, /Volume des sons/);
  assert.match(controls, /runSoundTest/);
  assert.match(controls, /navigateur a bloqué l’audio/);
});

test("audio feedback is synthesized instead of relying on external media files", () => {
  assert.match(engine, /AudioContext/);
  assert.match(engine, /createOscillator/);
  assert.match(engine, /createGain/);
  assert.doesNotMatch(engine, /\.mp3|\.wav|\.ogg/);
});

test("focus ambience is explicit session-only audio with a stop control", () => {
  assert.match(engine, /startFocusAmbience/);
  assert.match(engine, /stopFocusAmbience/);
  assert.match(engine, /FOCUS_INTERVAL_MS/);
  assert.match(engine, /visibilitychange/);
  assert.match(engine, /pagehide/);
  assert.doesNotMatch(engine, /localStorage\.setItem\([^\n]*focus/i);
  assert.match(controls, /Ambiance focus/);
  assert.match(controls, /uniquement pour cette session/);
});

test("quiz emits distinct start correct completion and combo feedback", () => {
  assert.match(quiz, /emitExperienceFeedback\("start"/);
  assert.match(quiz, /sessionStartCueSent/);
  assert.match(quiz, /emitExperienceFeedback\(isOk \? "correct" : "incorrect"/);
  assert.match(quiz, /emitExperienceFeedback\("complete"/);
  assert.match(quiz, /optimus-answer-correct/);
  assert.match(quiz, /optimus-answer-incorrect/);
  assert.match(quiz, /combo >= 2/);
  assert.match(quiz, /optimus-combo-pulse/);
});

test("milestones combine sensory cues with restrained visual celebration", () => {
  assert.match(milestones, /toast\.success\("Badge débloqué"/);
  assert.match(milestones, /toast\.success\("Niveau supérieur"/);
  assert.match(milestones, /toast\.success\("Optimus Premium activé"/);
  assert.match(milestones, /emitExperienceFeedback\("premium"/);
  assert.match(milestones, /emitExperienceFeedback\("badge"/);
});

test("motion feedback honors both app and operating-system reduced motion", () => {
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(styles, /data-optimus-motion="reduced"/);
  assert.match(styles, /optimus-answer-correct/);
  assert.match(styles, /optimus-answer-incorrect/);
  assert.match(styles, /optimus-session-complete/);
  assert.match(styles, /optimus-nav-active/);
  assert.match(styles, /optimus-combo-pulse/);
  assert.match(shell, /preferences\.enhancedMotion && active && "optimus-nav-active"/);
  assert.match(motionBridge, /dataset\.optimusMotion/);
  assert.match(root, /<ExperienceMotionBridge \/>/);
});

test("profile exposes clear study-comfort controls", () => {
  // Phase 3 (i18n) : « Confort d’étude » passe par t("profil.confort") ;
  // on vérifie le branchement dans la page et la copie française dans le catalogue.
  assert.match(profile, /t\("profil\.confort"\)/);
  assert.match(frCatalog, /Confort d’étude/);
  assert.match(profile, /Expérience sensorielle/);
  assert.match(profile, /<ExperienceControls \/>/);
});

test("Premium active state is user-facing rather than technical debug copy", () => {
  // Refonte abonnement (2026-10-20) : l'état actif n'est plus un simple
  // « Premium actif » sans échéance — il dit JUSQU'À QUAND et propose une
  // action. On verrouille donc le nouveau contrat, pas l'ancienne copie.
  assert.match(premium, /Abonnement actif/);
  assert.match(premium, /Accès illimité/);
  assert.match(premium, /Gérer mon abonnement/);
  assert.match(premium, /data-subscription-manage/);
  assert.doesNotMatch(premium, /Statut local vérifié/);
  // L'ancien modèle commercial ne doit pas revenir par copier-coller.
  assert.doesNotMatch(premium, /Activer ma clé/);
  assert.doesNotMatch(premium, /J’ai déjà reçu une clé/);
});
