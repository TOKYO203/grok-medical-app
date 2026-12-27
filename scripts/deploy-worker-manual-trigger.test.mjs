import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflow = readFileSync(".github/workflows/deploy-worker.yml", "utf8");

test("Cloudflare Worker production deployment is never triggered by a push", () => {
  assert.doesNotMatch(workflow, /^\s{2}push:/m);
  assert.match(workflow, /^\s{2}workflow_dispatch:/m);
});

test("manual production deployment requires an explicit boolean confirmation", () => {
  assert.match(workflow, /confirm_production:/);
  assert.match(workflow, /required: true/);
  assert.match(workflow, /type: boolean/);
  assert.match(workflow, /if: \$\{\{ inputs\.confirm_production == true \}\}/);
});
