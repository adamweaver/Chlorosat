/* [AI] Purpose: Tests for the feedback API as a whole (../server.js): each
 *      test starts a real server on a spare port with its own temporary
 *      folder, sends it requests, and checks the answers and the files.
 *        Correct:   a valid post is saved; health and inbox answer.
 *        Incorrect: bad JSON, wrong content type, wrong method or address.
 *        Boundary:  the 5th and 6th post from one visitor; the body size
 *                   limit; the daily limit; a new rate-limit window.
 *        Edge:      the hidden spam field, file names (CWE-22), a read/
 *                   subfolder, CORS headers on and off.
 *      Context: Needs no internet: everything stays on 127.0.0.1.
 *               Run from server/feedback/:  npm test
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createFeedbackServer, createRateLimiter, createDailyCounter, BODY_LIMIT_BYTES, WINDOW_MS } from "../server.js";

const FILE_NAME = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z-[0-9a-f]{8}\.json$/;
const VALID = { message: "The legend is hard to read.", topic: "confusing", page: "/map/" };

// Start a server for one test. It is closed and its folder deleted when the
// test ends. Returns the folder and helpers that send requests to it.
async function start(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chlorosat-feedback-test-"));
  const server = createFeedbackServer({ dir, ...options });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.close();
    server.closeAllConnections();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const base = "http://127.0.0.1:" + server.address().port;
  const post = (body, headers = {}) =>
    fetch(base + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  const get = (address) => fetch(base + address);
  const savedFiles = () => fs.readdirSync(dir).filter((name) => name.endsWith(".json"));
  return { dir, base, post, get, savedFiles };
}

// ---------------------------------------------------------------- correct

test("correct: a valid post answers 201 and writes exactly one file", async (t) => {
  const api = await start(t);
  const res = await api.post(VALID);
  assert.equal(res.status, 201);
  assert.deepEqual(await res.json(), { ok: true });

  const files = api.savedFiles();
  assert.equal(files.length, 1);
  const saved = JSON.parse(fs.readFileSync(path.join(api.dir, files[0]), "utf8"));
  assert.deepEqual(Object.keys(saved), ["id", "receivedAt", "topic", "page", "message", "contact", "reason", "ease"]);
  assert.equal(saved.message, VALID.message);
  assert.equal(saved.topic, "confusing");
  assert.equal(saved.page, "/map/");
  assert.equal(saved.contact, "");
  assert.equal(saved.reason, "");
  assert.equal(saved.ease, null);
});

test("correct: the two optional answers are saved with the message", async (t) => {
  const api = await start(t);
  const res = await api.post({ ...VALID, reason: "research", ease: 5 });
  assert.equal(res.status, 201);
  const saved = JSON.parse(fs.readFileSync(path.join(api.dir, api.savedFiles()[0]), "utf8"));
  assert.equal(saved.reason, "research");
  assert.equal(saved.ease, 5);
});

test("correct: the saved file can only be read by the service's own user", async (t) => {
  const api = await start(t);
  await api.post(VALID);
  const mode = fs.statSync(path.join(api.dir, api.savedFiles()[0])).mode & 0o777;
  assert.equal(mode, 0o600);
});

test("correct: a charset after the content type is fine", async (t) => {
  const api = await start(t);
  const res = await api.post(VALID, { "Content-Type": "application/json; charset=utf-8" });
  assert.equal(res.status, 201);
});

test("correct: /health answers ok", async (t) => {
  const api = await start(t);
  const res = await api.get("/api/feedback/health");
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "ok");
});

test("correct: /inbox answers empty, then new: 2 after two posts", async (t) => {
  const api = await start(t);
  assert.equal(await (await api.get("/api/feedback/inbox")).text(), "empty");
  await api.post(VALID);
  await api.post(VALID);
  const res = await api.get("/api/feedback/inbox");
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "new: 2");
});

// ---------------------------------------------------------------- incorrect

test("incorrect: bad JSON answers 400 and saves nothing", async (t) => {
  const api = await start(t);
  const res = await api.post("{ not json");
  assert.equal(res.status, 400);
  assert.equal(typeof (await res.json()).error, "string");
  assert.equal(api.savedFiles().length, 0);
});

test("incorrect: a failed check answers 400 with the message for the visitor", async (t) => {
  const api = await start(t);
  const res = await api.post({ message: "hi" });
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: "Please write at least 5 characters." });
  assert.equal(api.savedFiles().length, 0);
});

test("incorrect: text/plain answers 415", async (t) => {
  const api = await start(t);
  const res = await api.post(VALID, { "Content-Type": "text/plain" });
  assert.equal(res.status, 415);
  assert.equal(api.savedFiles().length, 0);
});

test("incorrect: GET /api/feedback answers 405", async (t) => {
  const api = await start(t);
  const res = await api.get("/api/feedback");
  assert.equal(res.status, 405);
  assert.equal(res.headers.get("allow"), "POST");
});

test("incorrect: an unknown address answers 404", async (t) => {
  const api = await start(t);
  assert.equal((await api.get("/api/feedback/list")).status, 404);
  assert.equal((await api.get("/")).status, 404);
});

test("incorrect: /health answers 500 error when the folder is gone", async (t) => {
  const api = await start(t);
  fs.rmSync(api.dir, { recursive: true });
  const res = await api.get("/api/feedback/health");
  assert.equal(res.status, 500);
  assert.equal(await res.text(), "error");
});

// ---------------------------------------------------------------- boundary

test("boundary: a 9 KB body answers 413 and saves nothing", async (t) => {
  const api = await start(t);
  const res = await api.post({ message: "a".repeat(9 * 1024) });
  assert.equal(res.status, 413);
  assert.equal(api.savedFiles().length, 0);
});

test("boundary: a body sent in pieces is cut off once it passes the limit", async (t) => {
  // No Content-Length here, so the server has to count the bytes as they arrive.
  const api = await start(t);
  const status = await new Promise((resolve, reject) => {
    const req = http.request(api.base + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Transfer-Encoding": "chunked" },
    });
    req.on("response", (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on("error", reject);
    req.write('{"message":"');
    req.write("a".repeat(BODY_LIMIT_BYTES));
    req.end('"}');
  });
  assert.equal(status, 413);
  assert.equal(api.savedFiles().length, 0);
});

test("boundary: the 5th post from one visitor is saved, the 6th answers 429", async (t) => {
  const api = await start(t);
  const visitor = { "X-Real-IP": "203.0.113.5" };
  for (let i = 1; i <= 5; i++) {
    assert.equal((await api.post(VALID, visitor)).status, 201, "post " + i);
  }
  assert.equal((await api.post(VALID, visitor)).status, 429);
  assert.equal(api.savedFiles().length, 5);

  // A different visitor is not affected.
  assert.equal((await api.post(VALID, { "X-Real-IP": "203.0.113.6" })).status, 201);
});

test("boundary: a faked X-Forwarded-For or CF-Connecting-IP doesn't dodge the limit", async (t) => {
  const api = await start(t);
  for (let i = 1; i <= 6; i++) {
    const res = await api.post(VALID, {
      "X-Real-IP": "203.0.113.5",
      "X-Forwarded-For": "198.51.100." + i,
      "CF-Connecting-IP": "198.51.100." + i,
    });
    assert.equal(res.status, i <= 5 ? 201 : 429, "post " + i);
  }
});

test("boundary: the rate limit opens again when its 10 minutes are over", () => {
  const allow = createRateLimiter(5, WINDOW_MS);
  const start = 1000;
  for (let i = 1; i <= 5; i++) assert.equal(allow("visitor", start), true);
  assert.equal(allow("visitor", start), false);
  assert.equal(allow("visitor", start + WINDOW_MS - 1), false);
  assert.equal(allow("visitor", start + WINDOW_MS), true);
});

test("boundary: the rate limit refuses new visitors once its list is full", () => {
  const allow = createRateLimiter(5, WINDOW_MS, 2);
  assert.equal(allow("a", 0), true);
  assert.equal(allow("b", 0), true);
  assert.equal(allow("c", 0), false); // list full, nobody expired yet
  assert.equal(allow("c", WINDOW_MS), true); // a and b expired and were removed
});

test("boundary: the daily limit answers 503 and starts again the next day", async (t) => {
  let clock = Date.UTC(2026, 11, 7, 12, 0, 0);
  const api = await start(t, { dailyLimit: 2, now: () => clock });
  assert.equal((await api.post(VALID, { "X-Real-IP": "203.0.113.1" })).status, 201);
  assert.equal((await api.post(VALID, { "X-Real-IP": "203.0.113.2" })).status, 201);
  assert.equal((await api.post(VALID, { "X-Real-IP": "203.0.113.3" })).status, 503);
  assert.equal(api.savedFiles().length, 2);

  clock = Date.UTC(2026, 11, 8, 0, 0, 1); // just after midnight UTC
  assert.equal((await api.post(VALID, { "X-Real-IP": "203.0.113.4" })).status, 201);
});

test("boundary: the daily counter allows exactly its limit", () => {
  const takeDailySlot = createDailyCounter(3);
  const noon = Date.UTC(2026, 11, 7, 12);
  assert.deepEqual([1, 2, 3, 4].map(() => takeDailySlot(noon)), [true, true, true, false]);
});

// ---------------------------------------------------------------- edge

test("edge: a filled hidden field answers 204 and writes nothing", async (t) => {
  const api = await start(t);
  const res = await api.post({ ...VALID, website: "http://spam.example" });
  assert.equal(res.status, 204);
  assert.equal(await res.text(), "");
  assert.equal(api.savedFiles().length, 0);
});

test("edge: the file name contains none of the input (CWE-22)", async (t) => {
  const api = await start(t);
  await api.post({
    message: "PWNED ../../etc/passwd",
    topic: "bug",
    page: "/about/",
    contact: "../evil@example.com", // an email address, so the post is saved
    id: "../../chosen-by-visitor",
    name: "chosen-by-visitor.json",
  });
  const files = fs.readdirSync(api.dir);
  assert.equal(files.length, 1);
  assert.match(files[0], FILE_NAME);
  for (const text of ["PWNED", "passwd", "evil", "chosen", "bug", "about"]) {
    assert.equal(files[0].includes(text), false, text);
  }
});

test("edge: escape codes never reach the saved file (CWE-150)", async (t) => {
  const api = await start(t);
  await api.post({ message: "\u001b[31mred text\u001b[0m" });
  const text = fs.readFileSync(path.join(api.dir, api.savedFiles()[0]), "utf8");
  assert.equal(text.includes("\u001b"), false);
  assert.equal(text.includes("\\u001b"), false);
});

test("edge: a file inside a read/ subfolder isn't counted by /inbox", async (t) => {
  const api = await start(t);
  await api.post(VALID);
  fs.mkdirSync(path.join(api.dir, "read"));
  fs.writeFileSync(path.join(api.dir, "read", "2026-12-01T00-00-00Z-aaaaaaaa.json"), "{}");
  fs.writeFileSync(path.join(api.dir, "notes.txt"), "not a response");
  assert.equal(await (await api.get("/api/feedback/inbox")).text(), "new: 1");
});

test("edge: /inbox never sends any feedback text, only the count", async (t) => {
  const api = await start(t);
  await api.post({ message: "a secret only the team should read" });
  const text = await (await api.get("/api/feedback/inbox")).text();
  assert.equal(text, "new: 1");
});

test("edge: every kind of response carries Cache-Control: no-store", async (t) => {
  const api = await start(t);
  const responses = [
    await api.post(VALID), // 201
    await api.post("{ not json"), // 400
    await api.post({ ...VALID, website: "x" }), // 204
    await api.get("/api/feedback"), // 405
    await api.get("/api/nothing"), // 404
    await api.get("/api/feedback/health"),
    await api.get("/api/feedback/inbox"),
  ];
  for (const res of responses) {
    assert.equal(res.headers.get("cache-control"), "no-store", "status " + res.status);
  }
});

test("edge: no CORS header unless FEEDBACK_ALLOW_ORIGIN is set", async (t) => {
  const api = await start(t);
  const res = await api.post(VALID, { Origin: "http://localhost:3000" });
  assert.equal(res.headers.get("access-control-allow-origin"), null);
  // Without the setting, OPTIONS is just a wrong method.
  const preflight = await fetch(api.base + "/api/feedback", { method: "OPTIONS" });
  assert.equal(preflight.status, 405);
});

test("edge: with FEEDBACK_ALLOW_ORIGIN set, exactly that origin is allowed", async (t) => {
  const api = await start(t, { allowOrigin: "http://localhost:3000" });
  const preflight = await fetch(api.base + "/api/feedback", { method: "OPTIONS" });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "http://localhost:3000");
  assert.equal(preflight.headers.get("access-control-allow-headers"), "Content-Type");

  const res = await api.post(VALID);
  assert.equal(res.status, 201);
  assert.equal(res.headers.get("access-control-allow-origin"), "http://localhost:3000");
});
