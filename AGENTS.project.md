# AGENTS.project.md — Optimus / Grok Medical App

These instructions are specific to this repository. The repository is an existing
medical-learning PWA; it is **not** a request to scaffold a new Grok Build app.

## Source of truth and startup

- GitHub repository: `TOKYO203/grok-medical-app`; `main` is the protected integration branch.
- Treat the checked-in application, scripts, workflows and documentation as the source
  of truth. Do not invent a separate app, schema, deployment target or preview contract.
- Generic App Builder sandbox instructions in `AGENTS.md` (for example
  `/workspace/startup.sh`, the live-preview proxy, scaffold replacement, Grok branding
  and mandatory Vercel deployment assumptions) do not describe this repository's
  contribution workflow. Follow the actual scripts and GitHub Actions in this repo.
- Never push directly to `main`, bypass branch protection, force-push shared work,
  or claim a deployment from a branch push or preview.

## Mandatory handoff and coordination

Before changing files, read in this order:

1. `AGENTS.md` and this file.
2. `docs/AGENT-ONBOARDING.md`.
3. `docs/AGENT-HANDOFF.md` (verify its statements against current GitHub state).
4. `docs/MISSION-INTERNATIONAL.md` and `docs/DECISIONS.md`.
5. For medical content, also read `docs/STANDARD-FICHES-COMPLET.md`,
   `scripts/pathologies-catalog-integrity.test.mjs`, and any task-specific audit.

Then inspect the current `main` SHA, open PRs, relevant branches, changed files and
workflow checks. Choose a non-overlapping scope. If another agent is working in the
same area or files, do not duplicate or overwrite that work; coordinate in the relevant
PR/handoff first. Use one focused branch and PR per task. Record meaningful decisions
in the appropriate project log without editing another agent's branch.

## Protected scope

- Do not modify checkout, payment, purchases, orders, webhooks, commercial RPCs,
  payment-related licence delivery or financial records unless the user explicitly
  changes this scope.
- During the current quality programme, do not undertake Vercel configuration or
  troubleshooting; use the repository's designated GitHub checks and Netlify preview
  where applicable.
- Do not change production secrets, create or commit `.env` files, or expose credentials.
- Never merge or deploy automatically. A draft PR may be marked ready for review
  only after its diff and required checks have been verified; merging remains subject
  to the repository's protections and human review.

## Medical-content safety

- Never invent a clinical fact, prevalence, recommendation, DOI, reference or dosage.
  If a fact cannot be verified, mark it `[À COMPLÉTER AVEC SOURCE]` and report it.
- Keep medication doses unnumbered; refer to the applicable validated protocol.
- Put sources at the fiche root with a dated `verifiedAt` and HTTPS URL, following
  the canonical schema.
- Keep `reviewStatus: pending-medical-review` until a qualified human reviewer has
  signed the exact content version. A script, AI review or green CI is not medical
  approval. Reviewed states require the documented reviewer identity and evidence.
- Keep universal clinical guidance separate from country-specific adaptations.
  Local protocols belong only in the designated adaptation fields/sections.
- Do not rewrite clinical assertions merely to improve style. Separate safe editorial
  changes from questions requiring a clinician.

## Engineering and validation

- Prefer the repository's existing architecture, components, state model and scripts.
  Inspect callers and tests before changing a shared contract.
- Add focused regression tests for bug fixes. For route/UI work, use existing
  Playwright conventions and stable fixtures; do not duplicate the mobile smoke
  coverage already present.
- Run the narrowest relevant test first, then the required checks documented by the
  onboarding and workflow. Report exactly which checks ran and their actual outcomes.
- A green build validates code, not clinical content or production deployment.
- Keep PR descriptions explicit about scope, files, risks, test results and anything
  not verified.

When instructions conflict, preserve repository safety, protected-branch rules,
medical-content safeguards and the user's latest explicit scope. Ask before taking
an irreversible or ambiguous action.
