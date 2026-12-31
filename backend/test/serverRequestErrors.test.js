import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-request-errors-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "request-errors.sqlite");

const { default: app, logApiError } = await import("../src/server.js");
const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

test("API error logging never includes raw internal error messages", () => {
  const originalError = console.error;
  const loggedArguments = [];
  console.error = (...args) => loggedArguments.push(args);

  try {
    const sensitiveMessage = "SQLITE_ERROR: private database path /srv/private/customer-record.sqlite";
    logApiError(Object.assign(new Error(sensitiveMessage), { type: "database.failure" }), "production");

    assert.equal(loggedArguments.length, 1);
    assert.deepEqual(loggedArguments[0], ["[API_ERROR]", "Error", "database.failure"]);
    assert.equal(JSON.stringify(loggedArguments).includes(sensitiveMessage), false);
    assert.equal(JSON.stringify(loggedArguments).includes("/srv/private"), false);
  } finally {
    console.error = originalError;
  }
});

test("oversized JSON request receives a safe 413 response", async () => {
  const response = await fetch(`${baseUrl}/api/v1/not-a-real-route`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ payload: "x".repeat(110 * 1024) }),
  });

  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), {
    success: false,
    message: "Request body is too large. Please reduce the submitted data.",
  });
});

test("oversized URL-encoded request receives a safe 413 response", async () => {
  const response = await fetch(`${baseUrl}/api/v1/not-a-real-route`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `payload=${"x".repeat(22 * 1024)}`,
  });

  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), {
    success: false,
    message: "Request body is too large. Please reduce the submitted data.",
  });
});

test("malformed JSON continues to receive a 400 response", async () => {
  const response = await fetch(`${baseUrl}/api/v1/not-a-real-route`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalid-json",
  });

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    success: false,
    message: "Invalid JSON request body.",
  });
});

test.after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  const { closeDatabase } = await import("../src/config/database.js");
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
