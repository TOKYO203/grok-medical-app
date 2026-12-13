// Fichier de DIAGNOSTIC TEMPORAIRE (mission optimus-finalisation).
// Aucune assertion metier ici : on importe au niveau MODULE toutes les suites
// scripts/*.test.mjs (top-level await), pour reproduire exactement ce que fait
// `npm test` / la CI. Les imports doivent rester au niveau module et non dans
// un callback test(), sinon les test() importes deviennent des sous-tests du
// wrapper et sont annules des que son callback se resout
// (« test did not finish before its parent »).
//
// Seule difference avec l'import brut : chaque import est encadre pour qu'une
// suite qui explose a l'import n'empeche pas les suivantes de s'executer. Le
// fichier fautif est alors nomme explicitement sur stderr, et un throw final
// fait echouer le run de diagnostic.
import { readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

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
const scripts = join(here, "..", "scripts");

const files = readdirSync(scripts)
  .filter((f) => f.endsWith(".test.mjs"))
  .sort();

console.error(`[diag] ${files.length} suites scripts/*.test.mjs a importer`);

const importErrors = [];
for (const file of files) {
  try {
    await import(pathToFileURL(join(scripts, file)).href);
  } catch (error) {
    importErrors.push({ file, message: error?.stack ?? String(error) });
    console.error(`[diag] IMPORT FAILED: scripts/${file}\n${error?.stack ?? String(error)}`);
  }
}

if (importErrors.length > 0) {
  throw new Error(
    `[diag] ${importErrors.length}/${files.length} suite(s) ont echoue a l'import:\n` +
      importErrors.map((e) => `- scripts/${e.file}`).join("\n"),
  );
}
