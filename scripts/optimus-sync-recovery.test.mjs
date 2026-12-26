import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("runs the TypeScript synchronization recovery suite", () => {
  const result = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "--test", "src/lib/optimus-sync-recovery.test.ts"],
    { cwd: process.cwd(), stdio: "inherit" },
  );
  if (result.error) throw result.error;
  assert.equal(result.status, 0, "the TypeScript synchronization recovery tests must pass");
});
