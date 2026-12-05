import assert from "node:assert/strict";
import test from "node:test";
import {
  clampVolume,
  DEFAULT_EXPERIENCE_PREFERENCES,
  normalizeExperiencePreferences,
  readExperiencePreferences,
  writeExperiencePreferences,
} from "./experience-feedback.ts";

test("volume : borné entre 0 et 1, valeur par défaut si absente ou invalide", () => {
  assert.equal(clampVolume(undefined), DEFAULT_EXPERIENCE_PREFERENCES.volume);
  assert.equal(clampVolume(null), DEFAULT_EXPERIENCE_PREFERENCES.volume);
  assert.equal(clampVolume(Number.NaN), DEFAULT_EXPERIENCE_PREFERENCES.volume);
  assert.equal(clampVolume(-4), 0);
  assert.equal(clampVolume(4), 1);
  assert.equal(clampVolume(0.35), 0.35);
  assert.equal(clampVolume("0.25"), 0.25);
});

test("préférences : les sauvegardes existantes sans volume restent honorées", () => {
  const legacy = normalizeExperiencePreferences({
    sounds: false,
    haptics: true,
    enhancedMotion: false,
  });
  assert.equal(legacy.sounds, false);
  assert.equal(legacy.haptics, true);
  assert.equal(legacy.enhancedMotion, false);
  assert.equal(legacy.volume, DEFAULT_EXPERIENCE_PREFERENCES.volume);
});

test("persistance locale : le volume est écrit puis relu", () => {
  const store = new Map<string, string>();
  const fakeWindow = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
    dispatchEvent: () => true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  const host = globalThis as unknown as { window?: unknown };
  const previous = host.window;
  host.window = fakeWindow;

  try {
    writeExperiencePreferences({
      sounds: true,
      haptics: false,
      enhancedMotion: true,
      volume: 0.35,
    });

    const raw = store.get("optimus-experience-v1");
    assert.ok(raw, "les préférences doivent être écrites sous optimus-experience-v1");
    assert.equal((JSON.parse(raw) as { volume: number }).volume, 0.35);
    assert.equal(readExperiencePreferences().volume, 0.35);
    assert.equal(readExperiencePreferences().haptics, false);

    // Une sauvegarde ancienne (sans volume) garde ses choix et récupère la
    // valeur par défaut du volume.
    store.set(
      "optimus-experience-v1",
      JSON.stringify({ sounds: false, haptics: true, enhancedMotion: true }),
    );
    const legacy = readExperiencePreferences();
    assert.equal(legacy.sounds, false);
    assert.equal(legacy.volume, DEFAULT_EXPERIENCE_PREFERENCES.volume);
  } finally {
    if (previous === undefined) delete host.window;
    else host.window = previous;
  }
});
