# Security model — Medical Studio

## 1. Scope

This document covers the `@local/dsh-medical-studio` bundle installed in the
Desktop DSH profile. The suite protects the Optimus repository while a model
reads, writes, validates, and audits medical content.

**In scope**

- Confidentiality of private medical fiches and source notes.
- Integrity of content files, review status, and repository documents.
- Least-privilege tool use inside the eight medical presets.
- A bounded, hash-only audit trail for validation, development, and release decisions.
- SSRF and path-traversal resistance in the tool and guard layers.

**Out of scope**

- Operating-system sandboxing, disk encryption, endpoint antivirus, or network
  firewalls.
- Clinical correctness of a fiche. A passing gate is not a medical opinion.
- Tamper-proof audit storage.
- Malicious code already running in the DSH Host process or another plugin.

## 2. Assets and trust boundaries

| Asset | Why it matters |
|---|---|
| `private/content/**/*.json` | Unpublished medical IP, sources, and review state. |
| `.dsh-medical-reviews/<slug>.json` | Independent signed review records used by the gate. |
| `C:\Users\Admin\.dsh\medical-review-ed25519.key` | Human-held Ed25519 private key; outside the repository. |
| `docs/medical-review-public-key.pem` | Public verification key for the review records. |
| `docs/STANDARD-FICHES-COMPLET.md`, `AGENTS.md` | Content policy and operating rules. |
| `scripts/`, `.github/` | Quality gates and deployment automation. |
| `src/`, `tests/` | Application code and tests; Dev may edit only these through the dev guard. |
| User credentials in the environment | Must never enter model context, prompts, or audit logs. |
| `.dsh-medical-audit/audit.jsonl` | Evidence of validation and release decisions. |

Trust boundaries: the model output and fetched web pages are **untrusted**;
repository content may itself contain prompt injection. The DSH Host and the
local user are trusted. The guard is an application-level policy, not an OS
boundary.

## 3. Threats and controls

| Threat | Control | Residual risk |
|---|---|---|
| Prompt injection in a fiche or fetched page | QA is read-only; Content writes only JSON fiches; Hub is read-only; unknown tools denied; human review gate | A malicious fiche can still influence the model's reasoning inside the allowed tools |
| Path traversal (`../`) | `path.resolve` + `path.relative` confinement; relative write paths only | None known for the checked paths |
| Symlink escape | `lstat` rejects symlinks; `realpath` re-checks containment | A privileged local user can change the filesystem |
| Secret exfiltration by reading | `.env*`, keys, `.ssh`, `.aws`, `.azure`, `.git`, `.gnupg`, credential files denied before read | Secrets copied into ordinary docs or scripts are not detectable as secrets |
| Secret exfiltration by searching | `grep`/`glob` confined per mode: `docs`, `private/content`, `scripts` by default; the Hub additionally reaches `src`, `server`, `tests` (read-only) so it can analyse the project it is asked to judge | A secret committed inside those roots could be found. Dev still excludes `private/` from its search roots. |
| Data exfiltration by network | `web_fetch` HTTPS-only, host allow-list, no IPs/local hosts/credentials/custom ports. The default list covers the reference institutions (WHO, HAS, CDC, NICE…) and the learned societies that issued the recommendations the corpus cites (ESC/AHA/CNGOF/SFAR/SPILF…). Commercial manuals and publishers stay **off** the list. | `web_search` query text is a residual channel. A wider allow-list is a wider egress surface; treat it as a reviewed list, not a convenience. |
| Unauthorized publication | Gate requires `published`/`reviewed` with a human `reviewedBy` **and** a valid Ed25519-signed review record whose SHA-256 hash matches the current fiche; the Content preset can only use `medical_apply_fiche`, which forces pending/null | A human can still sign incorrectly; a compromised private key breaks the signature guarantee |
| Review-record tampering | Record path is outside `private/content`; Ed25519 signature and key fingerprint; hash mismatch blocks | A user with repo write can replace the public key; rotate/verify out of band |
| Delegation outside the fixed targets | `medical_delegate` accepts only `content`, `qa`, or `dev`; the child is created with that exact preset, `maxDepth: 1`, a 4,000-character task ceiling, a three-child limit, and a hash-only audit record. Dev requires acceptance criteria and writes only under `src/`/`tests/`; QA is read-only. The Hub has no direct `subagent`/`subagent_fork` tool. | The Dev child can modify allowed code/test files; that is its purpose. It cannot run tests or shell. Content can write JSON fiches inside the allowed content directories. |
| Shell or destructive commands | `bash`, terminals, `workflow`, `plugin_manager`, schedules, office tools denied by the guard; presets do not mount them. Dev has no shell at all. The only command anywhere in the suite is the fixed `medical_dev_run`: `content-check` for the read-only presets (Hub, QA), `typecheck` for Dev. | The DSH Host itself may have other plugins |
| Command scope confusion | The two fixed commands are split by **mode**, not by caller: `typecheck` runs `routes:generate`, which rewrites `src/routeTree.gen.ts`, so a read-only preset can never invoke it; `content-check` reads the corpus and writes nothing, so Dev never invokes it. | A future command must be classified the same way before being added. |
| Dev code execution | Dev can write `src/`/`tests/` but cannot execute tests. `medical_dev_run typecheck` requires `sandbox.confine` with `full` enforcement, a scrubbed environment, a fixed argv, a timeout, and bounded/redacted output. `npm test`, `node --test`, pwsh, bash, and terminal are denied. | A test file written by Dev can contain arbitrary code; a human or CI must review the diff before running it. The typecheck command executes the trusted repository typecheck script. |
| Dev secret access | Dev read is denied for `private/`, `.dsh-medical-audit`, `.dsh-medical-reviews`, `.env*`, keys, and credential paths. Its search roots exclude `private/`. | A human/CI test run outside the preset is not protected by this guard. |
| SSRF / internal services | HTTPS, host allow-list, IP literal/local/`.local` denial, default port only | DNS rebinding is not addressed |
| Malicious content (scripts, handlers) | Static scan flags `<script`, `javascript:`, event handlers, `eval`, `new Function`, `child_process` | The scan is heuristic, not a sandbox |
| Audit tampering | Append-only JSONL by convention; rotation at 5 MiB; hash-only records | A local user can edit or delete the file |
| Denial of service | 1 MiB per file, 500 files, 200 findings, bounded output, 30–60 s timeouts | Very large repositories may be partially scanned |
| Supply chain | Zero runtime dependencies; Node built-ins only; local bundle | The DSH Host and Node runtime are trusted |

## 4. Security invariants

1. Content writes only `private/content/pathologies` or
   `private/content/signes`, and only `.json`; the only fiche writer is
   `medical_apply_fiche`, which forces `reviewStatus: pending-medical-review`
   and `reviewedBy: null`. Dev writes only `src/` and `tests/`, with an explicit
   extension allowlist and protected-path denials; the two write scopes never
   overlap.
2. No read of `.env*`, private keys, cloud credentials, `.git`, `.ssh`, `.aws`,
   `.azure`, or `.gnupg`.
3. QA and Hub have no `write`, `edit`, `bash`, `terminal`, `workflow`,
   `plugin_manager`, or schedule access.
4. Unknown tool names are denied, not passed through.
5. `web_fetch` cannot reach an arbitrary host, an IP literal, localhost, a
   non-HTTPS URL, or a URL carrying credentials.
6. The publish gate cannot PASS without a human `reviewedBy` on a published
   fiche, plus a valid signed review record whose hash matches the fiche.
7. Audit records contain file paths, hashes, verdicts, counts, and finding
   codes — never fiche text and never secrets.
8. The suite performs no outbound request on its own; only the model-invoked
   `web_search`/`web_fetch` tools do, under the guard.
9. Delegation is fixed-target: only `content`, `qa`, or `dev`, `maxDepth: 1`,
   at most three live children per Hub session, a 4,000-character task limit,
   and one hash-only audit record per delegation. Dev tasks require verifiable
   acceptance criteria; QA is read-only. The Hub has no direct
   `subagent`/`subagent_fork` tool. The child's own preset guard is the final
   authority.
10. A fiche can only be published by the human CLI, which updates the review
    fields and signs the external record. The Content agent cannot sign or
    modify the record.
11. Dev has no shell and no test command. Its only runner is the fixed
    `medical_dev_run`, which fails closed without a full DSH sandbox, strips the
    environment, redacts possible secrets, and never returns the command as a
    success when the process or sandbox fails. `content-check` is available to
    the read-only presets (Hub, QA) and `typecheck` to Dev only.
12. Dev cannot write `private/`, `dsh-plugins/`, `docs/`, `server/`,
    `package.json`, lockfiles, `.env*`, review records, auth, payments, cloud,
    ECG, auscultation, or calculators.
13. `read_image` is confined by the same path resolution, secret denial, and
    read-deny roots as `read`; it is not a second, unguarded read path.
14. The Hub alone can hold a goal (`create_goal`, `get_goal`, `update_goal`).
    Every other medical preset is denied those tools.

## 5. Verification

The bundle ships unit tests for the security-relevant pure logic:

```sh
node --test test/paths.test.mjs test/guard.test.mjs test/guard-dev.test.mjs \
  test/validate.test.mjs test/security.test.mjs test/reviews.test.mjs \
  test/gate.test.mjs test/apply.test.mjs test/hub.test.mjs \
  test/dev-run.test.mjs test/manifest.test.mjs
node --check index.js
node --check dev-runner.js
node --check guard.js
node --check lib/dev-run.mjs
```

Covered:

- `isInside` / `resolveExistingFile` / `resolveNewFile` traversal and symlink
  rejection.
- Guard denial of unknown tools, writes outside content, secret paths, and
  disallowed fetch URLs.
- Signed review records: valid PASS, missing record, stale hash, reviewer
  mismatch, broken signature.
- `medical_apply_fiche`: review fields forced to pending/null, schema errors
  reject the write.
- Delegation payload: fixed preset, depth 1, task bounds, three-child limit,
  dev acceptance requirement, and a structured result contract.
- Secret redaction and prompt-injection detection.
- Fiche validation: missing sources, numbered dosage, published without
  reviewer, duplicate IDs, NFC, forbidden sources.
- Host allow-list: exact host, subdomain, HTTP rejection, IP rejection.
- Delegation guard: only `content`/`qa`/`dev` targets, task and acceptance
  bounds, and Hub-only availability. Direct `subagent`/`subagent_fork` calls
  are denied for the Hub.
- Dev guard: `src`/`tests` writes, protected paths, private read denial, secret
  denial, no shell/test/medical/delegation tools.
- Dev runner: fixed argv, full sandbox requirement, scrubbed environment,
  timeout, redacted output, no test command.
- Command scope: `content-check` reachable by Hub and QA, refused for Dev;
  `typecheck` reachable by Dev, refused for the read-only presets and for
  Content.
- Image reads: `read_image` denied on a secret path, on a traversal, and on a
  missing file, exactly like `read`; Dev has no image tool at all.
- Goal tools: Hub only; denied for QA, Content, Dev, and the readonly presets.
- Search widening: the Hub reaches `src`/`server`/`tests` only when the preset
  grants it, and the widening never opens a write path.
- Preset roots: no preset declares a WSL `/mnt/` path or a relative root.

After installation, run DSH's plugin security scanner on the bundle and review
its evidence. The gate remains a pre-check; run `npm run content:check`,
`npm test`, and the human medical review separately. `npm test` is never run by
the Dev preset.

## 6. Residual risks

- **Dev tests are not executed.** Dev can write tests but has no test runner. A
  test file written by Dev can contain arbitrary code; a human or CI must review
  the diff before running it. This is a deliberate Phase 2a restriction, not a
  claim that the tests are safe.
- **No OS sandbox.** A bug in the guard or DSH Host could allow a wider file
  operation. DSH's own file policy is the outer boundary. The Dev runner uses
  `sandbox.confine` and requires `full` enforcement; it refuses to run otherwise.
- **Prompt injection is not solved.** The guard limits blast radius; it does not
  make the model immune to misleading content.
- **Web search can leak text in a query.** `web_fetch` is host-constrained; a
  search query is not content-filtered.
- **Key management.** The private key is outside the repository but readable by
  a standard agent with full host access. The medical presets cannot read it.
  Losing the key blocks new reviews; rotating the public key invalidates old
  records. Back up the private key with an encrypted archive and a passphrase in
  a password manager.
- **Audit log is not tamper-proof.** It is append-only by convention and
  hash-only, not signed or externally anchored.
- **Heuristics.** Dosage, secret, and injection detection can miss paraphrases
  or flag legitimate text. A commercial publisher citation (Elsevier, MedG) is
  a warning, not an automatic block: the reviewer must verify that no text or
  image is reproduced and that the citation is permitted.
- **Hardcoded root.** The guard's `allowedRoot` and the tools' `workspaceRoot`
  are configured for the current checkout. Move them together. They are native
  absolute paths (`C:/…`): a WSL `/mnt/…` path silently fails activation.
- **The verification command is not a test suite.** `content-check` lints the
  corpus; it does not run `npm test`, and it does not execute a fiche. A green
  `content-check` in the Hub is not a green CI run.
- **A goal can outlive a turn.** Giving the Hub goal tools means an objective can
  span continuation rounds. The blast radius stays bounded by the read-only tool
  set and the three-child delegation cap, but an unattended goal still consumes
  tokens and can produce delegated content writes (pending review) in a loop.
  Create a goal only on an explicit founder request.

## 7. Operating rules

- Disable the bundle in **Plugins** before investigating a suspected incident.
- Read `.dsh-medical-audit/audit.jsonl` for the last gate/scan decisions.
- If a credential is suspected exposed, rotate it outside DSH; the suite stores
  no credentials and cannot rotate them.
- Add a source host to `allowedFetchHosts` only after checking that it is an
  official or peer-reviewed source. The default list is deliberately limited to
  reference institutions and the learned societies cited by the corpus;
  commercial manuals and publishers (Elsevier, MedG, UWorld, Amboss) stay off.
- Never grant `medical-content` a wider write prefix without reviewing the
  standard's content-integrity rules.
- Keep the human review key outside the repository, never commit it, and never
  sync it in clear. The Content preset cannot write the review record or set
  review fields.
