import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const bridge = readFileSync(
  new URL("../src/components/optimus-sync-bridge.tsx", import.meta.url),
  "utf8",
);

test("in-flight sync pushes ignore responses after the auth bridge is disposed", () => {
  const pushResults = bridge.match(
    /(?:let result|result) = await pushOptimusState\([\s\S]*?\n\s*if \(disposed\) return;/g,
  ) ?? [];
  assert.equal(pushResults.length, 2, "both the initial push and conflict retry need a disposal guard");

  const initializationResults = bridge.match(
    /const pushed = await pushOptimusSnapshotWithRecovery\([\s\S]*?\n\s*if \(disposed\) return;/g,
  ) ?? [];
  assert.equal(
    initializationResults.length,
    2,
    "both initialization paths must ignore stale responses after account changes",
  );

  assert.match(
    bridge,
    /const remote = await pullOptimusState\(\);\s*if \(disposed\) return;/,
    "the initial pull must also stop after disposal",
  );
});
