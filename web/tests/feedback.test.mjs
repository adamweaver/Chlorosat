/* [AI] Purpose: Unit tests for src/lib/feedback.js: the header's Feedback
 *      link (feedbackHref), the page a visitor came from (pageFromQuery),
 *      and sending the form (sendFeedback).
 *        Correct:   a known page gives a link that names it; a saved post
 *                   reports success.
 *        Incorrect: an unknown page or a made-up "from" value is not passed
 *                   on (CWE-20); every failed answer gives a message.
 *        Boundary:  each status the API can answer with (201, 204, 400, 429,
 *                   404, 500).
 *        Edge:      no network, an answer that isn't JSON, and that the
 *                   page's limits match the API's.
 *      Context: A fake fetch stands in for the browser's, so no network or
 *               running API is needed. Run from web/:  npm test
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FEEDBACK_API,
  FEEDBACK_PAGES,
  FEEDBACK_TOPICS,
  FEEDBACK_REASONS,
  EASE_OPTIONS,
  MESSAGE_MIN,
  MESSAGE_MAX,
  CONTACT_MAX,
  EMAIL_ERROR,
  isValidEmail,
  TOO_MANY_MESSAGE,
  COULD_NOT_SEND_MESSAGE,
  feedbackHref,
  pageFromPath,
  pageFromQuery,
  sendFeedback,
} from "../src/lib/feedback.js";
import * as api from "../../server/feedback/validate.js";

const FIELDS = {
  topic: "bug",
  message: "The legend is hard to read.",
  contact: "",
  reason: "school",
  ease: 4,
  page: "/map/",
  website: "",
};

// A stand-in for fetch that answers with the given status and JSON body,
// and remembers what it was asked to send.
function fakeFetch(status, body) {
  const calls = [];
  const fetchFn = async (url, options) => {
    calls.push({ url, options });
    return {
      status,
      json: async () => {
        if (body === undefined) throw new SyntaxError("not JSON");
        return body;
      },
    };
  };
  fetchFn.calls = calls;
  return fetchFn;
}

// ---------------------------------------------------------------- feedbackHref

test("feedbackHref correct: the link names the page it was clicked on", () => {
  assert.equal(feedbackHref("/about"), "/feedback/?from=/about/");
  assert.equal(feedbackHref("/map/"), "/feedback/?from=/map/");
  assert.equal(feedbackHref("/"), "/feedback/?from=/");
});

test("feedbackHref incorrect: an unknown page is not passed on", () => {
  assert.equal(feedbackHref("/admin"), "/feedback/");
  assert.equal(feedbackHref("https://evil.example/"), "/feedback/");
});

// ---------------------------------------------------------------- pageFromPath

test("pageFromPath correct: one of our pages is passed on, with its ending slash", () => {
  assert.equal(pageFromPath("/map/"), "/map/");
  assert.equal(pageFromPath("/about"), "/about/");
  assert.equal(pageFromPath("/"), "/");
});

test("pageFromPath incorrect: an unknown path gives the fallback", () => {
  assert.equal(pageFromPath("/admin"), "/feedback/");
  assert.equal(pageFromPath("https://evil.example/"), "/feedback/");
  assert.equal(pageFromPath("/admin", null), null); // the caller's own fallback
});

test("pageFromPath edge: no path at all is the home page", () => {
  assert.equal(pageFromPath(""), "/");
  assert.equal(pageFromPath(undefined), "/");
  assert.equal(pageFromPath(null), "/");
});

test("feedbackHref edge: on the feedback page itself, and with no path", () => {
  assert.equal(feedbackHref("/feedback"), "/feedback/");
  assert.equal(feedbackHref(""), "/feedback/?from=/");
  assert.equal(feedbackHref(undefined), "/feedback/?from=/");
});

// ---------------------------------------------------------------- pageFromQuery

test("pageFromQuery correct: a page of ours is read from the address", () => {
  assert.equal(pageFromQuery("?from=/about/"), "/about/");
  assert.equal(pageFromQuery("?from=%2Fmap%2F"), "/map/");
  assert.equal(pageFromQuery("?from=/"), "/");
});

test("pageFromQuery incorrect: anything else falls back to /feedback/", () => {
  assert.equal(pageFromQuery("?from=https://evil.example/"), "/feedback/");
  assert.equal(pageFromQuery("?from=/about"), "/feedback/"); // no trailing slash: not on the list
  assert.equal(pageFromQuery("?from=<script>"), "/feedback/");
});

test("pageFromQuery edge: no value at all", () => {
  assert.equal(pageFromQuery(""), "/feedback/");
  assert.equal(pageFromQuery(undefined), "/feedback/");
  assert.equal(pageFromQuery("?other=1"), "/feedback/");
});

// ---------------------------------------------------------------- sendFeedback

test("sendFeedback correct: a saved post (201) reports success", async () => {
  const fetchFn = fakeFetch(201, { ok: true });
  assert.deepEqual(await sendFeedback(FIELDS, fetchFn), { ok: true });

  // It was sent to the API as JSON, with every field.
  const { url, options } = fetchFn.calls[0];
  assert.equal(url, FEEDBACK_API);
  assert.equal(options.method, "POST");
  assert.equal(options.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(options.body), FIELDS);
});

test("sendFeedback boundary: 204 (a dropped spam post) also reads as success", async () => {
  assert.deepEqual(await sendFeedback(FIELDS, fakeFetch(204)), { ok: true });
});

test("sendFeedback incorrect: 400 shows the API's own message", async () => {
  const result = await sendFeedback(FIELDS, fakeFetch(400, { error: "Please write at least 5 characters." }));
  assert.deepEqual(result, { ok: false, message: "Please write at least 5 characters.", offerForm: false });
});

test("sendFeedback incorrect: 429 asks the visitor to wait", async () => {
  const result = await sendFeedback(FIELDS, fakeFetch(429, { error: "ignored" }));
  assert.deepEqual(result, { ok: false, message: TOO_MANY_MESSAGE, offerForm: false });
});

test("sendFeedback boundary: 404 and 500 offer the Google Form", async () => {
  for (const status of [404, 500, 503]) {
    const result = await sendFeedback(FIELDS, fakeFetch(status));
    assert.deepEqual(result, { ok: false, message: COULD_NOT_SEND_MESSAGE, offerForm: true }, "status " + status);
  }
});

test("sendFeedback edge: no network offers the Google Form and doesn't throw", async () => {
  const offline = async () => {
    throw new TypeError("Failed to fetch");
  };
  assert.deepEqual(await sendFeedback(FIELDS, offline), {
    ok: false,
    message: COULD_NOT_SEND_MESSAGE,
    offerForm: true,
  });
});

test("sendFeedback edge: a 400 without a readable message gets the general one", async () => {
  assert.equal((await sendFeedback(FIELDS, fakeFetch(400))).message, COULD_NOT_SEND_MESSAGE);
  assert.equal((await sendFeedback(FIELDS, fakeFetch(400, { error: 42 }))).message, COULD_NOT_SEND_MESSAGE);
});

// ---------------------------------------------------------------- page and API agree

test("edge: the optional questions' choices match the API's", () => {
  assert.deepEqual(FEEDBACK_REASONS.map((reason) => reason.value), api.REASONS);
  const ratings = EASE_OPTIONS.map((option) => option.value);
  assert.equal(ratings[0], api.EASE_MIN);
  assert.equal(ratings[ratings.length - 1], api.EASE_MAX);
  assert.equal(ratings.length, api.EASE_MAX - api.EASE_MIN + 1);
  assert.ok(ratings.every(Number.isInteger));
});

test("edge: the page's limits, topics and pages match the API's (server/feedback/validate.js)", () => {
  assert.equal(MESSAGE_MIN, api.MESSAGE_MIN);
  assert.equal(MESSAGE_MAX, api.MESSAGE_MAX);
  assert.equal(CONTACT_MAX, api.CONTACT_MAX);
  assert.deepEqual(FEEDBACK_PAGES, api.PAGES);
  assert.deepEqual(FEEDBACK_TOPICS.map((topic) => topic.value).sort(), [...api.TOPICS].sort());
});

test("edge: the form's first topic is the API's default", () => {
  assert.equal(FEEDBACK_TOPICS[0].value, api.DEFAULT_TOPIC);
});

// ---------------------------------------------------------------- email check
// [AI] 2026-12-07 · Claude Opus 5.5 · requested by David

test("correct: ordinary email addresses pass", () => {
  for (const email of ["sam@example.com", "first.last+tag@mail.ou.edu", "a@b.co"]) {
    assert.equal(isValidEmail(email), true, email);
  }
});

test("incorrect: text that isn't an email address fails", () => {
  for (const text of ["Sam", "sam@", "@example.com", "sam@example", "sam @example.com", "sam@@example.com", null, 42]) {
    assert.equal(isValidEmail(text), false, String(text));
  }
});

test("boundary: an empty domain part fails", () => {
  for (const text of ["sam@.com", "sam@example.", "sam@example..com", ""]) {
    assert.equal(isValidEmail(text), false, JSON.stringify(text));
  }
});

test("edge: the page and the API judge email addresses the same way", () => {
  const samples = ["sam@example.com", "a@b.co", "Sam", "sam@example", "sam@.com", "x y@z.com", "../evil@example.com", ""];
  for (const text of samples) assert.equal(isValidEmail(text), api.isValidEmail(text), JSON.stringify(text));
  assert.equal(EMAIL_ERROR, api.EMAIL_ERROR);
});
