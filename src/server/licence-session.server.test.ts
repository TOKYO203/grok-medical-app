import assert from "node:assert/strict";
import test from "node:test";
import { adminEmailAllowlist, verifyLicenceSession } from "./licence-session.server.ts";

const ENV = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_ANON_KEY: "anon-key",
  ADMIN_EMAILS: "founder@example.com, second@example.com",
};

function fetchUser(email: string) {
  return async (url: string | URL | Request) => {
    const target = String(url);
    if (target.endsWith("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "user-1", email }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (target.includes("/rest/v1/licences")) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response("not found", { status: 404 });
  };
}

test("admin email allowlist is parsed, normalized and empty by default", () => {
  assert.deepEqual(
    adminEmailAllowlist({ ADMIN_EMAILS: " Founder@Example.com , second@example.com " }),
    ["founder@example.com", "second@example.com"],
  );
  assert.deepEqual(adminEmailAllowlist({}), []);
});

test("an allowlisted email gets an admin session without any licence row", async () => {
  const result = await verifyLicenceSession("a".repeat(40), {
    env: ENV,
    fetchImpl: fetchUser("founder@example.com") as typeof fetch,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.admin, true);
  assert.equal(result.userId, "user-1");
  assert.match(result.licenceId, /^admin:user-1$/);
});

test("a non-allowlisted email without a licence is still refused", async () => {
  const result = await verifyLicenceSession("a".repeat(40), {
    env: ENV,
    fetchImpl: fetchUser("student@example.com") as typeof fetch,
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.reason, "no-licence");
});
