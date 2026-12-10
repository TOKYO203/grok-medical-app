# Medical Studio

Eight least-privilege DSH presets and fifteen audit/write/verify tools for the
Optimus medical repository. The suite is deliberately small: it does not create
one plugin per role from the specification. It gives the founder a secure content
loop — inventory, triage, write one fiche, validate, security-scan, gate, and
hand off to a human reviewer — plus a bounded delivery loop (branch, commit,
push, pull request, merge on explicit instruction), local PDF library search, and
lightweight strategy roles.

## Presets

| Preset | Purpose | Write access |
|---|---|---|
| **Hub médical** (`medical-hub`) | Dashboard, triage, routing, delegation, local library search, and delivery. Can commit declared paths, push a `medical-hub/*` branch, open a pull request, and merge it on explicit instruction after green required checks; never `main`, never force, never a clinical publication. | Git only through `medical_git`; no generic write |
| **Atelier contenu** (`medical-content`) | Write or enrich one JSON fiche under `private/content`. | JSON only, inside the configured content directories |
| **QA médicale** (`medical-qa`) | Independent audit and publication gate. | None |
| **Projet médical** (`medical-pm`) | Backlog, priorities, delivery constraints. | None |
| **Business médical** (`medical-business`) | Market, pricing, costs, scenarios. | None |
| **Git médical** (`medical-git`) | Real `status`/`diff`/`log` inspection, commit and PR proposals, secret detection. | None |
| **Release médicale** (`medical-release`) | Release checklist and rollback planning. | None |
| **Grok Medical Dev** (`medical-dev`) | Read code/tests, propose diffs, run the fixed typecheck and explicit test files. | `src/` and `tests/`; auth, payments, cloud and `src/server` on an explicit mission; ECG, auscultation, content and calculators remain protected |

Select a preset when creating a new DSH session. Existing sessions keep their
preset revision; validate changed behavior in a new session.

## Tools

| Tool | Effect |
|---|---|
| `medical_library_search` | Hub-only search over the local PDF index (`E:\medecine`, extracted outside the repository): page-level matches with file, page, score, bounded snippet. Read-only; the library is copyrighted local material. |
| `medical_library_open` | Hub-only open of one indexed page by file and page, with the original PDF path. Bounded text; cite and reformulate. |
| `medical_preview_check` | Hub-only loopback HTTP check (`127.0.0.1`, port 8080/8081): status, title, and whether expected text appears in the served HTML. With `screenshot: true`, captures a headless Chromium PNG (Playwright installed on the host), reports console/page errors, and the Hub reads it with `read_image`. |
| `medical_dev_server` | Hub-only managed dev server: `start`, `stop`, `status` for the fixed command `node scripts/with-app-env.mjs vite dev --host 0.0.0.0 --port <port>`. PID and log under `.dsh-medical-audit/`; a server not started by this tool is never stopped. |
| `medical_git` | Hub and Git read CI: `status`, `diff`, `log`, `checks`. Delivery is Hub-only: `sync` (fetch + fast-forward main), create a `medical-hub/*` branch from `origin/main`, commit declared files, push the branch, open a pull request, and merge it on explicit founder instruction after green required checks. Refuses `main`/`master`, force pushes, secrets, unrelated staged files, and a failing corpus lint when content is touched. |
| `medical_test_run` | Runs explicit test files (max 10) under `src/`, `tests/` or `scripts/` through the DSH sandbox. No glob, no directory, no npm, no shell. |
| `medical_hub_status` | Dashboard: validates every fiche with the path-selected schema and security policy, then returns counts by review status, blocked fiches sorted by priority and error count, top error/warning codes by fiche, coverage of the six AGENTS.md priority items, and a bounded next-actions plan. Records counts and codes only. |
| `medical_content_inventory` | Counts by review status, missing sources, published fiches without a reviewer, recent fiches. |
| `medical_content_validate` | Schema, sources, review status, flashcards, mindmap, NFC, dosages, secrets, forbidden sources, prompt injection. |
| `medical_apply_fiche` | Content-only write path. Forces `reviewStatus: pending-medical-review` and `reviewedBy: null`; rejects schema/security errors; atomic write. |
| `medical_publish_gate` | PASS only when schema and security are clean, the fiche is published, **and** an independent Ed25519-signed review record matches the current file hash. |
| `medical_security_scan` | Secrets, dangerous content, prompt-injection markers, forbidden sources, numbered dosages; secrets are redacted. |
| `medical_delegate` | Hub-only: delegates a bounded task to the fixed `medical-content`, `medical-qa`, or `medical-dev` preset. The child inherits its own guard; Dev tasks require verifiable acceptance criteria. |
| `medical_dev_run` | Runs one fixed command through the DSH sandbox: `content-check` (corpus lint, writes nothing), `lint` (ESLint, writes nothing) for every preset that mounts it, `typecheck` (`routes:generate` + `tsc --noEmit`, which rewrites the generated route tree) for the Hub and Dev. No npm, no shell, no arbitrary command. |
| `medical_audit_read` | Last hash-only audit records. |
| `medical_mission_create` | Create a persistent mission (title, objective, acceptance criteria, priority, owner, optional human-validation requirement). |
| `medical_mission_list` | List missions with status counts; `dashboard: true` adds active/blocked/review counts and the latest delegations. |
| `medical_mission_get` | Read one mission and its bounded event history. |
| `medical_mission_update` | Edit mission metadata only; status changes go through the transition tool. |
| `medical_mission_transition` | Move a mission through its controlled lifecycle; blocked or clinically-validated missions need an explicit, logged override. |
| `medical_task_create` | Add a task with assignee, priority, dependencies and acceptance criteria. |
| `medical_task_update` | Update a task; done requires a result, and evidence when acceptance criteria exist. |
| `medical_mission_delegate` | Record a planned delegation, or close it with delegationId + childId + verdict + summary + evidence (content/qa/dev/pm/git/release); content, qa, dev, pm, git and release are routable; business is advisory only. |
| `medical_mission_resume` | Compact resume: active tasks, blockers, last events, next actions. |
| `medical_mission_report` | Consolidated report from persisted state, plus `<id>.report.md` in the mission directory. |

Medical content is never written by a generic `write`/`edit`: only
`medical_apply_fiche` can write a fiche, and it cannot set review fields. The
human review CLI writes the review fields and a signed record. Validation, gate,
scan, apply, and delegation append one hash-only record to
`.dsh-medical-audit/audit.jsonl`.

The Dev preset is the only preset with a generic `write`/`edit`: it is confined
to `src/` and `tests/`, refuses private content, plugin code, docs, server code,
sensitive modules, and configuration files, and has no shell. Its commands are
the fixed typecheck runner and explicit test files. `npm test` stays disabled:
the full suite is CI's job.

## Persistent missions

The Hub can run missions across turns, sessions and restarts. One JSON document per mission lives under
`.dsh-medical-audit/missions/` (inside the workspace, never in `private/content`), with atomic writes,
schema versioning and a per-mission event log. The mission tools are allowed by the guard **only in `hub`
mode**; they never accept a filesystem path, and they never grant `write`, `edit` or a shell.

The four states stay distinct: a technical task is done, QA may have passed, clinical validation remains
human (and blocks completion unless explicitly derogated), and publication is never allowed from the Hub.
See [docs/MISSIONS-HUB.md](../../docs/MISSIONS-HUB.md) for the lifecycle, tools, activation and the
end-to-end test scenario.
## Security model

The preset guard is the enforcement layer:

- **Tool allow-list per mode.** Bash, terminals, workflows, plugin manager,
  schedules, office tools, and every unknown tool are denied by default. The
  fixed command tool is split by mode: `content-check` for the read-only
  presets, `typecheck` for the Hub and Dev. The dashboard is read-only and
  available to every preset that mounts the medical tools; the Git actions are
  not: the Hub holds all of them, the Git preset holds `status`/`diff`/`log`/
  `checks` only.
- **Bounded delivery instead of a shell.** `medical_git` maps to fixed argv
  shapes. The Hub may fetch and fast-forward `main` (`sync`), create a
  `medical-hub/*` branch from `origin/main`, commit declared files, push that
  branch, open a pull request, and merge it on an explicit founder instruction
  once the required checks are green (`merge`). It cannot reach `main`/`master`,
  force a push, change branch during a commit, or merge without green required
  checks. A commit refuses any
  path outside `src/`, `tests/`, `private/content/`, `dsh-plugins/`, and `docs/`,
  any file already staged outside the declared paths, any secret in the staged
  diff, a truncated diff it cannot inspect, and a failing corpus lint when
  content is touched. Every action is audited.
- **Local library stays outside the repository.** `medical_library_search` and
  `medical_library_open` read a text index built from `E:\medecine` PDFs. The
  index and the PDFs are never committed; the tools return bounded snippets with
  a file and page citation, and the library is copyrighted local material.
- **Explicit test files only.** `medical_test_run` accepts at most 10 named
  files under `src/` or `tests/` with a `.test.*` suffix; no glob, no
  directory, no npm, no shell. It runs through the sandbox in
  `workspace-write` mode and reports only the exit facts it observed. Tests are
  code: a reviewed file can still write inside the repository.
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
  `src`, `server`, and `tests` for the Hub and the Git preset, so they can read
  the code and the real diff without gaining a generic write path. `read_image`
  follows the same resolution, secret denial, and read-deny roots as `read`.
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

From this directory. Under the Windows DSH sandbox, `node --test` fails with
`spawn EPERM`; run each test file directly so `node:test` stays in-process.

```sh
node --test test/paths.test.mjs test/guard.test.mjs test/guard-dev.test.mjs \
  test/validate.test.mjs test/security.test.mjs test/reviews.test.mjs \
  test/gate.test.mjs test/apply.test.mjs test/hub.test.mjs \
  test/dev-run.test.mjs test/manifest.test.mjs test/hub-status.test.mjs \
  test/git.test.mjs test/test-run.test.mjs test/library-index.test.mjs test/preview-check.test.mjs test/dev-server.test.mjs
```

If the all-at-once form is denied by the sandbox, run the files one by one
(`node test/<file>.test.mjs`). Then:

```sh
node --check index.js
node --check dev-runner.js
node --check git-runner.js
node --check guard.js
node --check lib/dev-run.mjs
node --check lib/git-policy.mjs
node --check lib/git-run.mjs
node --check lib/library-index.mjs
node --check lib/test-run.mjs
node --check lib/hub-status.mjs
node --check lib/reviews.mjs
node --check ../../scripts/medical-review.mjs
```

The official repository checks remain mandatory, but the presets do not run
them: `npm run content:check` and `npm test` stay human/CI commands. Dev can run
the fixed typecheck and explicit test files only; the full suite remains CI's.

The gate is a pre-check. It does not run those scripts, does not replace the
human medical review, and does not guarantee clinical correctness.

## Limitations

- The guard is an application-level policy inside the DSH Host process. It is
  not an operating-system sandbox, an antivirus, or a cryptographic review.
- Dev can write code and tests and can run explicit test files, not the whole
  suite. A test file is executable code: review it before running it, and do not
  treat a scoped PASS as proof about the rest of the repository.
- The Hub can commit and push on a `medical-hub/*` branch, open a pull request,
  and merge it on explicit instruction after green required checks. It cannot
  push `main` or sign a clinical review. Publication remains human.
- The local library is a text index of copyrighted PDFs kept outside the
  repository. It is a local study aid, not a source licensed for reproduction:
  cite the file and page and reformulate.
- Git transport depends on the DSH sandbox and the local credential helper. A
  blocked transport is reported as `GIT_PUSH_FAILED` or `GIT_GH_FAILED`; the
  tool never claims a push or a pull request it did not observe. When the helper
  fails and `gh` is authenticated, the push is retried once with the gh token as
  a one-shot HTTP header (never logged or stored).
- `medical_preview_check` without `screenshot` reads only the HTTP/HTML served on
  loopback; it does not execute JavaScript. With `screenshot: true` it launches
  headless Chromium, writes a PNG under `.dsh-medical-audit/`, and reports
  console/page errors. The screenshot is an anonymous session: it does not share
  the founder's authentication or client state. Chromium is a host dependency
  (`npx playwright install chromium`), not a bundle dependency.
- `medical_dev_server` runs one fixed command and one port; it accepts no
  arbitrary arguments and no shell. The process is detached from DSH, with PID
  and log under `.dsh-medical-audit/` (log rotation at 5 MB). A port that answers
  without a managed PID is reported busy, never adopted or killed.
- The typecheck and test runners require the DSH sandbox; by default they fail
  closed when the sandbox is unavailable or partial. With
  `allowPartialSandbox: true` (configured for the Hub and Dev presets), a
  `partial` enforcement is accepted and the result carries a `sandboxWarning`.
  That is a deliberate trade-off on a host that cannot enforce fully: the fixed
  argv and the guard remain, but the OS-level confinement is weaker.
- The private review key is outside the repository but readable by a standard
  agent with full host access. The medical presets cannot read it; the human CLI
  is the intended signer.
- If the private key is lost, no new signed review can be produced. If the public
  key is rotated, old review records fail verification. Back up and rotate
  deliberately.
- The Hub can delegate to Content, QA, Dev (writers) or PM, Git, Release (read-only), but only with a fixed target, a
  bounded task, and the child's own guard. QA stays read-only. The Hub cannot
  delegate to the standard coding preset and cannot spawn an agent directly.
- The audit log is append-only by convention and bounded by rotation, but a
  local user with file access can edit it.
- `web_search` queries are not content-filtered; a malicious fiche could try to
  encode private text into a query. `web_fetch` is host-constrained.
- The Git preset now runs real `status`/`diff`/`log`, but it still never
  commits, pushes, merges, or checks out.
- The Hub dashboard is a snapshot of schema and security validation at call
  time. It does not assess clinical accuracy, does not replace the gate, and its
  counts age as soon as a fiche changes. `POSOLOGY_NUMBER` is a medical finding:
  the dashboard never authorises a rewrite.
- Numbered-dosage detection is heuristic. A full corpus scan currently finds
  255 probable dose values and 94 warnings (69 possible biological thresholds
  and 25 commercial citations). The gate blocks probable doses fiche by fiche,
  but they are not mass-rewritten without medical review.
