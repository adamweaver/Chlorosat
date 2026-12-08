// Chlorosat feedback API: a small web server that saves feedback from the
// site's /feedback/ page as files. It uses only Node's built-in modules.
//
//   POST /api/feedback         save one response (JSON in, JSON out)
//   GET  /api/feedback/health  "ok" if responses can be saved
//   GET  /api/feedback/inbox   "empty" or "new: N" (a count, never content)
//
// It listens on 127.0.0.1 only, so nothing outside the machine can reach it
// directly: nginx passes the three addresses above to it (see
// deploy/chlorosat.nginx.conf). It makes no outgoing connections.
//
// Settings (environment variables):
//   FEEDBACK_DIR           folder the responses are saved in (required)
//   PORT                   port to listen on (default 3100)
//   FEEDBACK_ALLOW_ORIGIN  local development only: lets a dev site on
//                          another port call this API (see docs/DEPLOYMENT.md)
//
// Tests: tests/server.test.js (run with: npm test).
import http from "node:http";
import fs from "node:fs";
import { validateFeedback } from "./validate.js";
import { saveFeedback, countNew } from "./store.js";

// CWE-770 (no limits on resource use): every limit the server enforces.
export const BODY_LIMIT_BYTES = 8 * 1024; // largest request body that is read
export const POSTS_PER_WINDOW = 5; // posts allowed per visitor...
export const WINDOW_MS = 10 * 60 * 1000; // ...in any 10 minutes
export const DAILY_LIMIT = 300; // responses saved per day, all visitors together
const MAX_TRACKED_CLIENTS = 10000; // visitors the rate limit remembers at once
const REQUEST_TIMEOUT_MS = 15000; // a request must arrive completely within this

const TEXT = "text/plain; charset=utf-8";
const JSON_TYPE = "application/json; charset=utf-8";

// Which handler answers which address and method. Anything else is 404 (no
// such address) or 405 (wrong method for that address).
const ROUTES = new Map([
  ["/api/feedback", new Map([["POST", handlePost]])],
  ["/api/feedback/health", new Map([["GET", handleHealth]])],
  ["/api/feedback/inbox", new Map([["GET", handleInbox]])],
]);

/* [AI] Purpose: Build the feedback server without starting it, so the tests
 *               can run one on a spare port with a temporary folder.
 *      Does:    ({ dir, allowOrigin, dailyLimit, now }) -> an http.Server.
 *               dir is where responses are saved. allowOrigin is "" in
 *               production. now() returns the time in milliseconds; tests
 *               pass their own clock.
 *      Context: `app` holds what the handlers share: the settings and the
 *               two in-memory limits. Nothing is kept between restarts
 *               except the saved files.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
export function createFeedbackServer({ dir, allowOrigin = "", dailyLimit = DAILY_LIMIT, now = Date.now }) {
  const app = {
    dir,
    allowOrigin,
    now,
    allowPost: createRateLimiter(POSTS_PER_WINDOW, WINDOW_MS),
    takeDailySlot: createDailyCounter(dailyLimit),
  };
  const server = http.createServer((req, res) => {
    route(req, res, app).catch((err) => failRequest(res, err));
  });
  server.requestTimeout = REQUEST_TIMEOUT_MS;
  server.headersTimeout = REQUEST_TIMEOUT_MS;
  return server;
}

/* [AI] Purpose: Send each request to its handler.
 *      Does:    Looks the address up in ROUTES. Unknown address -> 404.
 *               Known address, wrong method -> 405. In development (when
 *               allowOrigin is set) it also answers the browser's OPTIONS
 *               "may I?" request and adds the CORS headers.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
async function route(req, res, app) {
  const address = req.url.split("?")[0];
  const methods = ROUTES.get(address);
  if (!methods) return send(res, 404, "not found");

  if (app.allowOrigin) {
    res.setHeader("Access-Control-Allow-Origin", app.allowOrigin);
    res.setHeader("Vary", "Origin");
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      return send(res, 204);
    }
  }

  const handler = methods.get(req.method);
  if (!handler) {
    res.setHeader("Allow", [...methods.keys()].join(", "));
    return send(res, 405, "method not allowed");
  }
  return handler(req, res, app);
}

/* [AI] Purpose: Save one feedback response.
 *      Does:    Checks, in order: JSON content type (415), the visitor's
 *               rate limit (429), body size (413), valid JSON and valid
 *               fields (400), the hidden spam field (204, nothing saved),
 *               and the daily limit (503). Then saves the file and answers
 *               201 { "ok": true }.
 *      Context: CWE-20 (validateFeedback) and CWE-770 (the limits). Each
 *               check returns early, so the save at the end only runs for a
 *               request that passed all of them. CWE-117: only the file name
 *               is logged, never what the visitor wrote.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
async function handlePost(req, res, app) {
  if (!isJsonRequest(req)) {
    return sendJson(res, 415, { error: "Send feedback as JSON." });
  }
  if (!app.allowPost(clientAddress(req), app.now())) {
    return sendJson(res, 429, { error: "Too many messages, try again in a few minutes." });
  }

  const text = await readBody(req, BODY_LIMIT_BYTES);
  if (text === null) {
    res.setHeader("Connection", "close"); // don't wait for the rest of the body
    return sendJson(res, 413, { error: "That message is too large." });
  }

  const body = parseJson(text);
  if (body === undefined) {
    return sendJson(res, 400, { error: "Feedback must be valid JSON." });
  }
  const result = validateFeedback(body);
  if (!result.ok) return sendJson(res, 400, { error: result.message });
  if (result.spam) return send(res, 204);

  if (!app.takeDailySlot(app.now())) {
    return sendJson(res, 503, { error: "Feedback is closed for today." });
  }
  const name = await saveFeedback(app.dir, result.value, new Date(app.now()));
  console.log("feedback saved " + name);
  return sendJson(res, 201, { ok: true });
}

/* [AI] Purpose: Let the maintainer's monitor check that the API is working.
 *      Does:    Answers "ok" if the feedback folder can be written to,
 *               otherwise 500 "error". The monitor looks for the exact text.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
async function handleHealth(req, res, app) {
  try {
    await fs.promises.access(app.dir, fs.constants.W_OK);
    return send(res, 200, "ok");
  } catch {
    return send(res, 500, "error");
  }
}

/* [AI] Purpose: Let the maintainer's monitor see that new feedback arrived.
 *      Does:    Answers "empty", or "new: N" where N is the number of unread
 *               responses. The monitor looks for the exact text.
 *      Context: Only a count leaves the server here, never any feedback.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
async function handleInbox(req, res, app) {
  try {
    const count = await countNew(app.dir);
    return send(res, 200, count === 0 ? "empty" : "new: " + count);
  } catch {
    return send(res, 500, "error");
  }
}

/* [AI] Purpose: CWE-770: stop one visitor from flooding the server.
 *      Does:    (limit, windowMs) -> a function allow(client, nowMs) that
 *               returns true for a client's first `limit` calls in a window
 *               and false for the rest. A new window starts with the first
 *               call after the old one ran out.
 *      Context: Kept in memory, so a restart clears it. The list of clients
 *               is capped: when it is full, expired entries are removed, and
 *               if it is still full new clients are refused, so the list
 *               itself can't be used to fill the server's memory.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
export function createRateLimiter(limit, windowMs, maxClients = MAX_TRACKED_CLIENTS) {
  const windows = new Map(); // client -> { start, count }
  return function allow(client, nowMs) {
    const current = windows.get(client);
    if (current && nowMs - current.start < windowMs) {
      current.count += 1;
      return current.count <= limit;
    }
    if (windows.size >= maxClients) removeExpired(windows, windowMs, nowMs);
    if (windows.size >= maxClients) return false;
    windows.set(client, { start: nowMs, count: 1 });
    return true;
  };
}

/* [AI] Purpose: Free the rate limit's memory of clients whose window is over.
 *      Does:    Deletes every entry that started more than windowMs ago.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function removeExpired(windows, windowMs, nowMs) {
  for (const [client, window] of windows) {
    if (nowMs - window.start >= windowMs) windows.delete(client);
  }
}

/* [AI] Purpose: CWE-770: cap how many responses are saved per day, so the
 *               disk can't be filled even by many different visitors.
 *      Does:    limit -> a function takeDailySlot(nowMs) that returns true
 *               and counts one response, or false once the day's limit is
 *               reached. The count starts again at midnight UTC.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
export function createDailyCounter(limit) {
  let day = "";
  let count = 0;
  return function takeDailySlot(nowMs) {
    const today = new Date(nowMs).toISOString().slice(0, 10); // "2026-12-07"
    if (today !== day) {
      day = today;
      count = 0;
    }
    if (count >= limit) return false;
    count += 1;
    return true;
  };
}

/* [AI] Purpose: Know which visitor a request came from, for the rate limit.
 *      Does:    req -> the X-Real-IP header, or the connection's own address
 *               when the header is missing (local development).
 *      Context: nginx always sets X-Real-IP itself, replacing anything the
 *               visitor sent. CF-Connecting-IP and X-Forwarded-For are never
 *               read: a visitor can put any value in those, which would let
 *               them dodge the limit. The address is used for counting only
 *               and is never saved or logged.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function clientAddress(req) {
  const header = req.headers["x-real-ip"];
  const address = typeof header === "string" && header !== "" ? header : req.socket.remoteAddress;
  return String(address || "unknown").slice(0, 64);
}

/* [AI] Purpose: Only accept JSON, so the body is never guessed at.
 *      Does:    req -> true when Content-Type is application/json; a
 *               "; charset=utf-8" ending is fine.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function isJsonRequest(req) {
  const type = (req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
  return type === "application/json";
}

/* [AI] Purpose: CWE-770: read a request body without letting it grow past a
 *               limit.
 *      Does:    (req, limitBytes) -> the body as text, or null when it is
 *               larger than the limit or the connection broke. Stops reading
 *               as soon as the limit is passed.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function readBody(req, limitBytes) {
  return new Promise((resolve) => {
    // The sender says up front how big the body is; believe it if it's too big.
    if (Number(req.headers["content-length"]) > limitBytes) return resolve(null);

    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        req.pause();
        return resolve(null);
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", () => resolve(null));
  });
}

/* [AI] Purpose: Turn the body into a value without ever throwing.
 *      Does:    text -> the parsed value, or undefined if it isn't JSON
 *               (JSON itself has no "undefined", so the two can't be mixed up).
 *      Context: CWE-117: the parse error is dropped, not logged, because its
 *               message can quote what the visitor sent.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/* [AI] Purpose: One place that writes every response, so none can forget
 *               the no-store header.
 *      Does:    (res, status, body, type) -> sends it. Cache-Control:
 *               no-store tells browsers and Cloudflare never to keep a copy.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function send(res, status, body = "", type = TEXT) {
  res.setHeader("Cache-Control", "no-store");
  if (body !== "") res.setHeader("Content-Type", type);
  res.writeHead(status);
  res.end(body);
}

/* [AI] Purpose: The same, for answers the feedback page reads as JSON.
 *      Does:    (res, status, data) -> sends data as JSON text.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function sendJson(res, status, data) {
  send(res, status, JSON.stringify(data), JSON_TYPE);
}

/* [AI] Purpose: Reliability: one failed request must not stop the server.
 *      Does:    Answers 500 "error" (or drops the connection if an answer
 *               was already started) and logs only the kind of error.
 *      Context: CWE-117: err.message is not logged; only the short code,
 *               such as ENOSPC (disk full) or EACCES (no permission).
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function failRequest(res, err) {
  console.error("feedback request failed: " + (err && (err.code || err.name)));
  if (res.headersSent) return res.destroy();
  return send(res, 500, "error");
}

/* [AI] Purpose: Start the server when this file is run (node server.js).
 *      Does:    Reads the settings, makes sure the feedback folder exists,
 *               and listens on 127.0.0.1 only. Exits with a message if a
 *               setting is missing or wrong.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function main() {
  const dir = process.env.FEEDBACK_DIR;
  const port = Number(process.env.PORT || 3100);
  if (!dir) {
    console.error("FEEDBACK_DIR is not set. Set it to the folder feedback is saved in.");
    process.exit(1);
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("PORT must be a number from 1 to 65535.");
    process.exit(1);
  }
  // Make the folder if it isn't there yet; only the service's own user may
  // open it. If that fails the server still starts, and /api/feedback/health
  // answers "error" so the problem shows up in monitoring.
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  } catch (err) {
    console.error("could not create FEEDBACK_DIR: " + err.code);
  }

  const server = createFeedbackServer({ dir, allowOrigin: process.env.FEEDBACK_ALLOW_ORIGIN || "" });
  server.listen(port, "127.0.0.1", () => {
    console.log("feedback API listening on 127.0.0.1:" + port);
  });
  process.on("SIGTERM", () => server.close());
}

// Run main() only when this file is the program being run, not when a test
// imports it. process.argv[1] is the path given to `node`.
if (process.argv[1] && fs.realpathSync(process.argv[1]) === import.meta.filename) {
  main();
}
