#!/usr/bin/env node
/**
 * Vérifie qu'un modèle servi par OmniRoute est utilisable par DSH.
 *
 * DSH est un agent à outils : un modèle qui ne renvoie pas de `tool_calls`
 * exploitables produira des tours vides. Ce script fait un aller-retour réel
 * (pas un simple GET /v1/models) et exige un appel d'outil bien formé.
 *
 * Usage :
 *   node scripts/omni/verify-model.mjs                       # liste les modèles servis
 *   node scripts/omni/verify-model.mjs groq/openai/gpt-oss-120b
 *
 * La clé OmniRoute est lue dans ~/.omniroute/.env (OMNIROUTE_API_KEY) :
 * aucun secret n'est passé en argument ni affiché.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.env.OMNIROUTE_BASE_URL || 'http://127.0.0.1:20128/v1';

function readKey() {
  const envFile = path.join(os.homedir(), '.omniroute', '.env');
  if (!fs.existsSync(envFile)) return process.env.OMNIROUTE_API_KEY || '';
  const line = fs
    .readFileSync(envFile, 'utf8')
    .split(/\r?\n/)
    .find((l) => /^\s*OMNIROUTE_API_KEY\s*=/.test(l));
  return line ? line.split('=').slice(1).join('=').trim() : process.env.OMNIROUTE_API_KEY || '';
}

const key = readKey();
if (!key) {
  console.error('Pas de clé OmniRoute (OMNIROUTE_API_KEY dans ~/.omniroute/.env).');
  process.exit(2);
}
const auth = { authorization: `Bearer ${key}` };

if (process.argv.length < 3) {
  const res = await fetch(`${BASE}/models`, { headers: auth });
  if (!res.ok) {
    console.error(`GET /models -> ${res.status}`);
    process.exit(1);
  }
  const { data } = await res.json();
  const byOwner = new Map();
  for (const m of data) byOwner.set(m.owned_by, (byOwner.get(m.owned_by) || 0) + 1);
  for (const [owner, count] of [...byOwner].sort((a, b) => b[1] - a[1])) {
    console.log(`${String(count).padStart(4)}  ${owner}`);
  }
  console.log(`\n${data.length} modèles. Passer un id pour tester son tool-calling.`);
  process.exit(0);
}

const model = process.argv[2];
const started = Date.now();
const res = await fetch(`${BASE}/chat/completions`, {
  method: 'POST',
  headers: { ...auth, 'content-type': 'application/json' },
  body: JSON.stringify({
    model,
    messages: [
      { role: 'system', content: 'You are a tool-using agent. Call tools when asked.' },
      { role: 'user', content: 'Read the file docs/AGENTS.md with the read tool, then stop.' },
    ],
    tools: [
      {
        type: 'function',
        function: {
          name: 'read',
          description: 'Read a UTF-8 text file',
          parameters: {
            type: 'object',
            properties: { file_path: { type: 'string' } },
            required: ['file_path'],
          },
        },
      },
    ],
    tool_choice: 'auto',
    max_tokens: 200,
  }),
});
const elapsed = Date.now() - started;
const text = await res.text();
let payload;
try {
  payload = JSON.parse(text);
} catch {
  console.log(`FAIL ${res.status} (${elapsed} ms) réponse non JSON : ${text.slice(0, 200)}`);
  process.exit(1);
}
if (payload.error) {
  console.log(`FAIL ${res.status} (${elapsed} ms) ${JSON.stringify(payload.error).slice(0, 300)}`);
  process.exit(1);
}

const choice = payload.choices?.[0];
const calls = choice?.message?.tool_calls || [];
const valid = calls.filter(
  (c) =>
    c.function?.name === 'read' &&
    (() => {
      try {
        return typeof JSON.parse(c.function.arguments || '{}').file_path === 'string';
      } catch {
        return false;
      }
    })(),
);

if (!valid.length) {
  console.log(
    `FAIL (${elapsed} ms) finish=${choice?.finish_reason} aucun tool_call valide. ` +
      `Contenu : ${JSON.stringify(choice?.message?.content || '').slice(0, 160)}`,
  );
  process.exit(1);
}

console.log(`TOOL_CALL ok (${elapsed} ms) ${model} -> read(${valid[0].function.arguments})`);
