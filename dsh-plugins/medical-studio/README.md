# Medical Studio

Eight least-privilege DSH presets and eight audit/write tools for the Optimus
medical repository. The suite is deliberately small: it does not create one
plugin per role from the specification. It gives the founder a secure content
loop — inventory, write one fiche, validate, security-scan, gate, and hand off to
a human reviewer — plus lightweight strategy and development roles.

## Presets

| Preset | Purpose | Write access |
|---|---|---|
| **Hub médical** (`medical-hub`) | Inventory, route, and read-only analysis. Runs the corpus lint and can hold a goal across rounds. Can delegate a bounded task to Content, QA, or Dev (code/tests under `src/` and `tests/`). | None |
| **Atelier contenu** (`medical-content`) | Write or enrich one JSON fiche under `private/content`. | JSON only, inside the configured content directories |
| **QA médicale** (`medical-qa`) | Independent audit and publication gate. | None |
| **Projet médical** (`medical-pm`) | Backlog, priorities, delivery constraints. | None |
| **Business médical** (`medical-business`) | Market, pricing, costs, scenarios. | None |
| **Git médical** (`medical-git`) | Diff/commit/PR review without running Git. | None |
| **Release médicale** (`medical-release`) | Release checklist and rollback planning. | None |
| **Grok Medical Dev** (`medical-dev`) | Read code/tests, propose diffs, and run the fixed typecheck only. | `src/` and `tests/`, protected paths excluded |

Select a preset when creating a new DSH session. Existing sessions keep their
preset revision; validate changed behavior in a new session.

## Tools

| Tool | Effect |
|---|---|
| `medical_content_inventory` | Counts by review status, missing sources, published fiches without a reviewer, recent fiches. |
| `medical_content_validate` | Schema, sources, review status, flashcards, mindmap, NFC, dosages, secrets, forbidden sources, prompt injection. |
| `medical_apply_fiche` | Content-only write path. Forces `reviewStatus: pending-medical-review` and `reviewedBy: null`; rejects schema/security errors; atomic write. |
| `medical_publish_gate` | PASS only when schema and security are clean, the fiche is published, **and** an independent Ed25519-signed review record matches the current file hash. |
| `medical_security_scan` | Secrets, dangerous content, prompt-injection markers, forbidden sources, numbered dosages; secrets are redacted. |
| `medical_delegate` | Hub-only: delegates a bounded task to the fixed `medical-content`, `medical-qa`, or `medical-dev` preset. The child inherits its own guard; Dev tasks require verifiable acceptance criteria. |
| `medical_dev_run` | Runs one fixed command through the DSH sandbox: `content-check` (corpus lint, writes nothing) for the Hub and QA, `typecheck` (`routes:generate` + `tsc --noEmit`, which rewrites the generated route tree) for Dev only. No npm, no shell, no tests, no arbitrary command. |
| `medical_audit_read` | Last hash-only audit records. |

Medical content is never written by a generic `write`/`edit`: only
`medical_apply_fiche` can write a fiche, and it cannot set review fields. The
human review CLI writes the review fields and a signed record. Validation, gate,
scan, apply, and delegation append one hash-only record to
`.dsh-medical-audit/audit.jsonl`.

The Dev preset is the only preset with a generic `write`/`edit`: it is confined
to `src/` and `tests/`, refuses private content, plugin code, docs, server code,
sensitive modules, and configuration files, and has no shell. Its only command is
the fixed typecheck runner. `npm test` is intentionally disabled until an
isolated execution sandbox is available.

## Security model

The preset guard is the enforcement layer:

- **Tool allow-list per mode.** Bash, terminals, workflows, plugin manager,
  schedules, office tools, and every unknown tool are denied by default. The
  only command in the suite is the fixed `medical_dev_run`, split by mode:
  `content-check` for the read-only presets, `typecheck` for Dev alone. Goal
  tools (`create_goal`/`get_goal`/`update_goal`) exist for the Hub only.
- **Delegation is fixed-target.** The Hub can call `medical_delegate` only for
  `content`, `qa`, or `dev`; the child is created with that exact preset,
  inherits its guard, and cannot be a standard/coding agent. Dev tasks require
  verifiable acceptance criteria and may write only under `src/` and `tests/`;
  QA remains read-only; Content writes only JSON fiches. There is a three-child
  limit per Hub session and a 4,000-character task ceiling. The Hub has no
  direct `subagent`/`subagent_fork` spawn tool: `medical_delegate` is the only
  creation path. A started delegation is not a success; the Hub must read the
  child result and report executed actions, tests actually run, and blockers.
- **Repository confinement.** Reads are confined to the configured repository;
  searches are confined to `docs`, `private/content`, and `scripts` — plus
  `src`, `server`, and `tests` for the Hub, so it can grep the code it is asked
  to judge without gaining any write path. `read_image` follows the same
  resolution, secret denial, and read-deny roots as `read`.
- **Write confinement.** Fiches are written only through
  `medical_apply_fiche`, only under `private/content/pathologies` or
  `private/content/signes`, only `.json`, no symlinks, no parent-directory
  traversal. The tool forces `reviewStatus: pending-medical-review` and
  `reviewedBy: null`; generic `write`/`edit` are not available in the Content
  preset.
- **Secret denial.** `.env*`, private keys, `id_rsa`, cloud credential files,
  `.git`, `.ssh`, `.aws`, `.azure`, and `.gnupg` are refused before any read.
- **Web egress.** `web_fetch` is HTTPS-only, rejects credentials and IP
  literals, and uses a source-host allow-list. The list covers the reference
  institutions (WHO, HAS, CDC, NICE…) and the learned societies that issued the
  recommendations the corpus cites (ESC, CNGOF, SFAR, SPILF, SPLF…), so a
  reviewer can verify a citation; commercial manuals and publishers stay off
  it. `web_search` is allowed; its query is the residual exfiltration channel.
- **Audit.** Every validation, gate, scan, apply, and delegation writes a JSONL
  record with file hash, verdict, counts, and finding codes. No content and no
  secrets.
- **Independent signed review.** The gate requires a review record in
  `.dsh-medical-reviews/<slug>.json` whose Ed25519 signature verifies against
  `docs/medical-review-public-key.pem` and whose SHA-256 hash equals the current
  fiche. The Content agent cannot create or edit that record; the human CLI
  does.

## Human review

A human reviewer runs the CLI from the repository root:

```sh
node scripts/medical-review.mjs --file private/content/pathologies/<fiche>.json \
  --reviewer "Dr ..." --status published --note "..." --confirm
```

The CLI:

- validates the fiche and refuses blocking schema/security errors;
- writes `reviewStatus`/`editorial.reviewStatus` and `editorial.reviewedBy`;
- computes the final SHA-256 hash;
- signs the review record with the Ed25519 private key at
  `C:\Users\Admin\.dsh\medical-review-ed25519.key` (outside the repository);
- writes `.dsh-medical-reviews/<slug>.json`.

The public key is `docs/medical-review-public-key.pem` (keyId
`d8b51537528d8611` in this installation). The private key must never be committed
or synced in clear. Backup it with an encrypted archive (7-Zip AES-256 with
`-mhe=on`, or `age -p`) and store the passphrase in a password manager. Test the
restore once; losing the key means no new signed reviews.

Read [SECURITY.md](SECURITY.md) for the threat model, residual risks, and
verification steps.

## Configuration

The installed presets point `allowedRoot` and `workspaceRoot` at:

```text
C:/Users/Admin/.gemini/antigravity/scratch/grok-medical-app
```

If the repository moves, update **both** values in the preset rows. The guard
fails activation when its root is not an existing directory. Content directories
and audit location are configured in the `medical-tools` row.

## Verification

From this directory:

```sh
node --test test/paths.test.mjs test/guard.test.mjs test/guard-dev.test.mjs \
  test/validate.test.mjs test/security.test.mjs test/reviews.test.mjs \
  test/gate.test.mjs test/apply.test.mjs test/hub.test.mjs \
  test/dev-run.test.mjs test/manifest.test.mjs
node --check index.js
node --check dev-runner.js
node --check guard.js
node --check lib/dev-run.mjs
node --check lib/reviews.mjs
node --check ../../scripts/medical-review.mjs
```

The official repository checks remain mandatory, but the Dev preset does not run
them: `npm run content:check` and `npm test` are human/CI commands. `npm test`
must not be run from the Dev preset until an isolated execution sandbox exists.

The gate is a pre-check. It does not run those scripts, does not replace the
human medical review, and does not guarantee clinical correctness.

## Limitations

- The guard is an application-level policy inside the DSH Host process. It is
  not an operating-system sandbox, an antivirus, or a cryptographic review.
- Dev can write code and tests but cannot execute tests. A human or CI must run
  `npm test` outside the preset; a test file written by Dev can contain arbitrary
  code, so review the diff before running it.
- The Dev typecheck runner requires the DSH sandbox with `full` enforcement; it
  fails closed when the sandbox is unavailable or partial.
- The private review key is outside the repository but readable by a standard
  agent with full host access. The medical presets cannot read it; the human CLI
  is the intended signer.
- If the private key is lost, no new signed review can be produced. If the public
  key is rotated, old review records fail verification. Back up and rotate
  deliberately.
- The Hub can delegate to Content, QA, or Dev, but only with a fixed target, a
  bounded task, and the child's own guard. Dev can modify only allowed code/test
  files and cannot run tests; QA stays read-only. The Hub cannot delegate to the
  standard coding preset and cannot spawn an agent directly.
- The audit log is append-only by convention and bounded by rotation, but a
  local user with file access can edit it.
- `web_search` queries are not content-filtered; a malicious fiche could try to
  encode private text into a query. `web_fetch` is host-constrained.
- The Git preset does not run Git. It reviews diffs/files you provide and scans
  the working tree; it never commits, pushes, merges, or checks out.
- Numbered-dosage detection is heuristic. A full corpus scan currently finds
  255 probable dose values and 94 warnings (69 possible biological thresholds
  and 25 commercial citations). The gate blocks probable doses fiche by fiche,
  but they are not mass-rewritten without medical review.
