import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const securityWorkflow = readFileSync(".github/workflows/security.yml", "utf8");
const recoveryWorkflow = readFileSync(".github/workflows/db-recovery.yml", "utf8");

test("scheduled and manually dispatched secret scans do not rescan revoked git history", () => {
  assert.ok(securityWorkflow.includes('echo "scan=false" >> "$GITHUB_OUTPUT"'));
  assert.ok(securityWorkflow.includes("if: steps.range.outputs.scan == 'true'"));
  assert.ok(securityWorkflow.includes("Scan the tracked working tree"));
  assert.ok(!securityWorkflow.includes("git rev-list --max-parents=0 HEAD"));
});

test("pull-request secret scanning remains limited to the base-to-head delta", () => {
  assert.ok(securityWorkflow.includes("github.event.pull_request.base.sha || github.event.before"));
  assert.ok(securityWorkflow.includes("--log-opts"));
});

test("database recovery provisions the postgres role before running migrations", () => {
  const roleStep = recoveryWorkflow.indexOf("Create postgres role expected by migrations");
  const migrateStep = recoveryWorkflow.indexOf("npm run db:migrate");
  assert.ok(roleStep >= 0, "the missing postgres role must be provisioned");
  assert.ok(migrateStep > roleStep, "role creation must precede migrations");
  assert.ok(recoveryWorkflow.includes("CREATE ROLE postgres NOLOGIN"));
  assert.ok(recoveryWorkflow.includes("pg_roles WHERE rolname = 'postgres'"));
  assert.ok(recoveryWorkflow.includes("pg_dump --format=custom"));
  assert.ok(recoveryWorkflow.includes("pg_restore"));
});
