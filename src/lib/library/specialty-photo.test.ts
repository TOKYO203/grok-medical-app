import assert from "node:assert/strict";
import test from "node:test";
import { specialtyPhotoFor } from "./specialty-photo.ts";

test("Neurologie never resolves to the urology illustration", () => {
  assert.equal(specialtyPhotoFor("Neurologie"), null);
  assert.equal(specialtyPhotoFor("neurologie"), null);
  assert.equal(specialtyPhotoFor("Neurochirurgie"), null);
});

test("Urologie keeps its urinary-system illustration", () => {
  assert.match(specialtyPhotoFor("Urologie") ?? "", /Urinary_system\.jpg/);
});

test("accented specialty labels resolve without substring collisions", () => {
  assert.equal(
    specialtyPhotoFor("Gastro-entérologie"),
    "/nosographie/gastro-enterologie.jpg",
  );
  assert.equal(
    specialtyPhotoFor("Gynécologie-obstétrique"),
    "/nosographie/gynecologie-obstetrique.jpg",
  );
});

test("unknown and composite labels do not inherit another specialty photo", () => {
  assert.equal(specialtyPhotoFor("Neurologie / Urologie"), null);
  assert.equal(specialtyPhotoFor("Spécialité inconnue"), null);
});

test("Chirurgie viscérale uses the existing surgical illustration", () => {
  assert.equal(specialtyPhotoFor("Chirurgie viscérale"), "/nosographie/chirurgie.jpg");
});
