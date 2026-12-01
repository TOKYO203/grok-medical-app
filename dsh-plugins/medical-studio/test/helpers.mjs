import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function validFiche(overrides = {}) {
  return {
    schemaVersion: 1,
    kind: 'pathology',
    slug: 'test-pathologie',
    title: 'Test pathologie',
    subtitle: 'Fiche de test',
    objective: 'Savoir reconnaître et prendre en charge la situation testée.',
    language: 'fr',
    updatedAt: '2026-11-28',
    reviewStatus: 'pending-medical-review',
    disclaimer: 'Support pédagogique. Ne remplace ni un avis médical ni les protocoles locaux.',
    dosagePolicy: 'Molécules citées sans posologies : se référer aux protocoles locaux.',
    redFlags: [{ sign: 'Signe de danger', action: 'Référer immédiatement' }],
    sections: [
      {
        id: 'introduction',
        title: 'Introduction',
        blocks: [
          { type: 'paragraph', text: 'Une introduction clinique.' },
          { type: 'callout', tone: 'urgence', title: 'Urgence', text: 'Référer sans délai.' },
        ],
      },
    ],
    flashcards: Array.from({ length: 10 }, (_, index) => ({
      id: 'fc-' + index,
      front: 'Question ' + index,
      back: 'Réponse ' + index,
      tags: ['test'],
    })),
    mindmap: {
      root: { id: 'root', label: 'Test' },
      branches: [{ id: 'b-securite', label: 'Sécurité', detail: 'Toujours vérifier les signes de gravité.' }],
    },
    sources: [
      {
        id: 'SRC-1',
        title: 'WHO guidelines',
        organization: 'OMS',
        url: 'https://www.who.int/publications/test',
        verifiedAt: '2026-11-28',
      },
    ],
    ...overrides,
  };
}

export function validSigne(overrides = {}) {
  return {
    id: 'test-signe',
    category: 'syndrome',
    disease: 'Syndrome de test',
    signs: [
      'Signe clinique un',
      'Signe clinique deux',
      'Signe clinique trois',
    ],
    clinicalCase: 'Patient de 42 ans avec un tableau clinique de test suffisamment détaillé pour être évalué.',
    question: 'Quel syndrome évoquez-vous ?',
    options: ['Syndrome A', 'Syndrome B', 'Syndrome C'],
    correctIndex: 1,
    explanation: 'Explication de test, sans posologie chiffrée.',
    sources: [
      {
        organization: 'OMS',
        title: 'Référence de test',
        url: 'https://www.who.int/publications/test',
        verifiedAt: '2026-11-28',
      },
    ],
    schemaVersion: 1,
    reviewStatus: 'pending-medical-review',
    updatedAt: '2026-11-28',
    disclaimer: 'Support pédagogique. Ne remplace ni un avis médical ni les protocoles locaux.',
    ...overrides,
  };
}

export function makeRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'medical-studio-'));
  const dirs = [
    'docs',
    'scripts',
    'private/content/pathologies',
    'private/content/signes',
    'src',
    'server',
    'tests',
    'dsh-plugins',
  ];
  for (const dir of dirs) fs.mkdirSync(path.join(root, dir), { recursive: true });
  fs.writeFileSync(path.join(root, 'private/content/pathologies/paludisme.json'), JSON.stringify(validFiche()), 'utf8');
  fs.writeFileSync(path.join(root, 'docs/README.md'), '# Docs', 'utf8');
  fs.writeFileSync(path.join(root, 'docs/STANDARD-FICHES-COMPLET.md'), '# Standard', 'utf8');
  fs.writeFileSync(path.join(root, 'scripts/check.mjs'), 'export const ok = true\n', 'utf8');
  fs.writeFileSync(path.join(root, '.env'), 'SECRET=should-not-be-read\n', 'utf8');
  return root;
}

export function cleanRepo(root) {
  fs.rmSync(root, { recursive: true, force: true });
}
