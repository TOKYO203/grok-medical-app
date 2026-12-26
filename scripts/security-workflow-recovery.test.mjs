import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const securityWorkflow = readFileSync(".github/workflows/security.yml", "utf8");
const recoveryWorkflow = readFileSync(".github/workflows/db-recovery.yml", "utf8");

test("scheduled and manually dispatched secret scans do not rescan revoked git history", () => {
  assert.match(securityWorkflow, /echo "scan=false" >> "\$GITHUB_OUTPUT"/);
  assert.match(securityWorkflow, /if: steps\.range\.outputs\.scan == 'true'/);
  assert.match(securityWorkflow, /Scan the tracked working tree/);
  assert.doesNotMatch(securityWorkflow, /git rev-list --max-parents=0 HEAD/);
});

test("pull-request secret scanning remains limited to the base-to-head delta", () => {
  assert.match(securityWorkflow, /github\.event\.pull_request\.base\.sha \|\| github\.event\.before/);
  assert.match(securityWorkflow, /--log-opts "\$\{\{ steps\.range\.outputs\.base \}\}\.\.\$\{\{ steps\.range\.outputs\.head \}\}"/);
});

test("database recovery provisions the postgres role before running migrations", () => {
  const roleStep = recoveryWorkflow.indexOf("Create postgres role expected by migrations");
  const migrateStep = recoveryWorkflow.indexOf("npm run db:migrate");
  assert.ok(roleStep >= 0, "the missing postgres role must be provisioned");
  assert.ok(migrateStep > roleStep, "role creation must precede migrations");
  assert.match(recoveryWorkflow, /CREATE ROLE postgres NOLOGIN/);
  assert.match(recoveryWorkflow, /pg_roles WHERE rolname = 'postgres'/);
  assert.match(recoveryWorkflow, /pg_dump --format=custom/);
  assert.match(recoveryWorkflow, /pg_restore .*--exit-on-error/);
});
