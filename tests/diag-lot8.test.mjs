// Fichier de DIAGNOSTIC (mission optimus-finalisation, Lot 8).
// Aucune assertion metier ici : on importe AU NIVEAU MODULE les suites
// suspectes de la "Suite de tests" CI (contrat de licence, integrite du
// catalogue signes, compteurs, livre). Les imports restent au top-level
// (await) et jamais dans un callback test(), sinon les test() importes
// deviennent des sous-tests du wrapper et sont annules des que son callback
// se resout (« test did not finish before its parent »).
//
// Chaque import est encadre pour qu'une suite qui explose a l'import
// n'empeche pas les suivantes de s'executer : le fichier fautif est alors
// nomme explicitement sur stderr, et un throw final fait echouer le run.
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

// La sortie brute du reporter node:test depasse la limite d'affichage de
// l'outil de test et tronque la liste finale des echecs. On ne supprime donc
// que les lignes de succes (`✔`) : tout le reste (echecs, details d'assertion,
// resume) est transmis tel quel.
const originalWrite = process.stdout.write.bind(process.stdout);
let buffered = "";
process.stdout.write = (chunk, encoding, callback) => {
  buffered += typeof chunk === "string" ? chunk : chunk.toString("utf8");
  const lines = buffered.split("\n");
  buffered = lines.pop() ?? "";
  const kept = lines.filter((line) => !/^\s*✔/.test(line));
  if (kept.length > 0) originalWrite(`${kept.join("\n")}\n`);
  if (typeof encoding === "function") encoding();
  else if (typeof callback === "function") callback();
  return true;
};
process.on("exit", () => {
  if (buffered) originalWrite(buffered);
});

const here = dirname(fileURLToPath(import.meta.url));

// Ordre exact demande par la mission Lot 8.
const FILES = [
  "content-licence-bridge.test.mjs",
  "signes-catalog-integrity.test.mjs",
  "signes-counter.test.mjs",
  "signes-book.test.mjs",
];

console.error(`[diag-lot8] ${FILES.length} suites scripts/*.test.mjs a importer`);

const importErrors = [];
for (const file of FILES) {
  // new URL(...).href : chemin absolu file://, insensible au cwd du runner.
  const url = new URL(`../scripts/${file}`, import.meta.url).href;
  try {
    await import(url);
  } catch (error) {
    importErrors.push({ file, message: error?.stack ?? String(error) });
    console.error(`[diag-lot8] IMPORT FAILED: scripts/${file}\n${error?.stack ?? String(error)}`);
  }
}

console.error(
  `[diag-lot8] imports OK: ${FILES.length - importErrors.length}/${FILES.length} ` +
    `(reference: ${resolve(here, "..", "scripts")})`,
);

if (importErrors.length > 0) {
  throw new Error(
    `[diag-lot8] ${importErrors.length}/${FILES.length} suite(s) ont echoue a l'import:\n` +
      importErrors.map((e) => `- scripts/${e.file}`).join("\n"),
  );
}
