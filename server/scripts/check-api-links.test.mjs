import assert from "node:assert/strict";
import test from "node:test";
import { checkApi } from "./check-api-links.mjs";

test("retries a failed health check before checking resources", async () => {
  let healthAttempts = 0;
  const fetchImpl = async (url) => {
    if (new URL(url).pathname.endsWith("/health")) {
      healthAttempts += 1;
      if (healthAttempts === 1) throw new Error("temporary timeout");
      return { ok: true, json: async () => ({ status: "ok" }) };
    }
    return { ok: true, json: async () => [] };
  };

  const result = await checkApi({
    apiBaseUrl: "https://api.example.test/api",
    fetchImpl,
    log: () => {},
    sleep: async () => {},
  });

  assert.equal(healthAttempts, 2);
  assert.deepEqual(result.issues, []);
});

test("stops after the configured number of health attempts", async () => {
  let healthAttempts = 0;
  const result = await checkApi({
    apiBaseUrl: "https://api.example.test/api",
    fetchImpl: async () => {
      healthAttempts += 1;
      throw new Error("unavailable");
    },
    log: () => {},
    sleep: async () => {},
  });

  assert.equal(healthAttempts, 4);
  assert.match(result.issues[0], /API health request failed: unavailable/);
});
