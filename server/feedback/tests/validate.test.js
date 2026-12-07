/* [AI] Purpose: Unit tests for validateFeedback (../validate.js), the CWE-20
 *      input check every feedback submission passes through.
 *        Correct:   a valid body is accepted and cleaned.
 *        Incorrect: missing, blank or wrong-type fields are rejected with a
 *                   message.
 *        Boundary:  message lengths 4, 5, 2000 and 2001; contact 200 and 201;
 *                   ease ratings 0, 1, 5 and 6.
 *        Edge:      extra fields, the hidden spam field, terminal escape
 *                   codes (CWE-150), a body that isn't an object.
 *      Context: Run from server/feedback/:  npm test
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateFeedback, MESSAGE_MIN, MESSAGE_MAX, CONTACT_MAX, EMAIL_ERROR } from "../validate.js";

const ESCAPE = "\u001b"; // the character that starts a terminal color code
const letters = (count) => "a".repeat(count);

// ---------------------------------------------------------------- correct

test("correct: a valid body is accepted", () => {
  const result = validateFeedback({
    message: "The legend is hard to read.",
    topic: "confusing",
    page: "/map/",
    contact: "me@example.com",
    reason: "school",
    ease: 4,
  });
  assert.deepEqual(result, {
    ok: true,
    value: {
      topic: "confusing",
      page: "/map/",
      message: "The legend is hard to read.",
      contact: "me@example.com",
      reason: "school",
      ease: 4,
    },
  });
});

test("correct: only a message is needed; the rest get defaults", () => {
  const result = validateFeedback({ message: "Great map!" });
  assert.deepEqual(result.value, {
    topic: "other",
    page: "/feedback/",
    message: "Great map!",
    contact: "",
    reason: "", // the two optional questions were left unanswered
    ease: null,
  });
});

test("correct: spaces around the message and contact are trimmed", () => {
  const result = validateFeedback({ message: "  Great map!  ", contact: "  sam@example.com  " });
  assert.equal(result.value.message, "Great map!");
  assert.equal(result.value.contact, "sam@example.com");
});

// [AI] 2026-12-07 · Claude Opus 5.5 · requested by David: the contact line must be an email address.
test("incorrect: a contact line that isn't an email address is rejected", () => {
  for (const contact of ["Sam", "sam@", "@example.com", "sam@example", "sam @example.com", "sam@@example.com", "sam@example..com"]) {
    const result = validateFeedback({ message: "Great map!", contact });
    assert.equal(result.ok, false, contact);
    assert.equal(result.message, EMAIL_ERROR);
  }
});

// ---------------------------------------------------------------- incorrect

test("incorrect: a missing or blank message is rejected", () => {
  assert.deepEqual(validateFeedback({}), { ok: false, message: "Please write a message." });
  assert.equal(validateFeedback({ message: "" }).ok, false);
  assert.equal(validateFeedback({ message: "     " }).ok, false);
});

test("incorrect: a message that isn't text is rejected", () => {
  assert.equal(validateFeedback({ message: 12345 }).ok, false);
  assert.equal(validateFeedback({ message: ["hello there"] }).ok, false);
  assert.equal(validateFeedback({ message: null }).ok, false);
});

test("incorrect: a topic that isn't on the list is rejected", () => {
  assert.deepEqual(validateFeedback({ message: "Great map!", topic: "spam" }), {
    ok: false,
    message: "Choose a topic from the list.",
  });
  assert.equal(validateFeedback({ message: "Great map!", topic: 7 }).ok, false);
});

test("incorrect: a reason that isn't on the list is rejected", () => {
  assert.deepEqual(validateFeedback({ message: "Great map!", reason: "work" }), {
    ok: false,
    message: "Choose a reason from the list.",
  });
  assert.equal(validateFeedback({ message: "Great map!", reason: ["school"] }).ok, false);
});

test("incorrect: an ease rating that isn't a whole number is rejected", () => {
  assert.equal(validateFeedback({ message: "Great map!", ease: 2.5 }).ok, false);
  assert.equal(validateFeedback({ message: "Great map!", ease: "3" }).ok, false);
  assert.equal(validateFeedback({ message: "Great map!", ease: true }).ok, false);
});

test("incorrect: contact that isn't text is rejected", () => {
  assert.equal(validateFeedback({ message: "Great map!", contact: { email: "x" } }).ok, false);
});

test("incorrect: a body that isn't an object is rejected", () => {
  assert.equal(validateFeedback(null).ok, false);
  assert.equal(validateFeedback("Great map!").ok, false);
  assert.equal(validateFeedback(["Great map!"]).ok, false);
  assert.equal(validateFeedback(undefined).ok, false);
});

// ---------------------------------------------------------------- boundary

test("boundary: message of 4 characters is too short, 5 is accepted", () => {
  assert.equal(validateFeedback({ message: letters(MESSAGE_MIN - 1) }).ok, false);
  assert.equal(validateFeedback({ message: letters(MESSAGE_MIN) }).ok, true);
});

test("boundary: message of 2000 characters is accepted, 2001 is too long", () => {
  assert.equal(validateFeedback({ message: letters(MESSAGE_MAX) }).ok, true);
  assert.equal(validateFeedback({ message: letters(MESSAGE_MAX + 1) }).ok, false);
});

test("boundary: contact of 200 characters is accepted, 201 is too long", () => {
  // An email address padded to exactly the limit ("@example.com" is 12 characters).
  const email = (length) => letters(length - 12) + "@example.com";
  assert.equal(validateFeedback({ message: "Great map!", contact: email(CONTACT_MAX) }).ok, true);
  assert.equal(validateFeedback({ message: "Great map!", contact: email(CONTACT_MAX + 1) }).ok, false);
});

test("boundary: ease ratings 1 and 5 are accepted, 0 and 6 are not", () => {
  assert.equal(validateFeedback({ message: "Great map!", ease: 1 }).value.ease, 1);
  assert.equal(validateFeedback({ message: "Great map!", ease: 5 }).value.ease, 5);
  assert.deepEqual(validateFeedback({ message: "Great map!", ease: 0 }), {
    ok: false,
    message: "Choose a number from 1 to 5.",
  });
  assert.equal(validateFeedback({ message: "Great map!", ease: 6 }).ok, false);
});

test("boundary: length is counted after trimming", () => {
  // 4 letters padded with spaces is still only 4 characters.
  assert.equal(validateFeedback({ message: "   abcd   " }).ok, false);
});

// ---------------------------------------------------------------- edge

test("edge: a page that isn't ours falls back to the default", () => {
  const result = validateFeedback({ message: "Great map!", page: "https://evil.example/" });
  assert.equal(result.ok, true);
  assert.equal(result.value.page, "/feedback/");
});

test("edge: extra fields are dropped", () => {
  const result = validateFeedback({ message: "Great map!", admin: true, id: "../../etc/passwd" });
  assert.deepEqual(Object.keys(result.value).sort(), ["contact", "ease", "message", "page", "reason", "topic"]);
});

test("edge: every reason on the list is accepted, and an empty answer means none", () => {
  for (const reason of ["school", "research", "informed", "interested"]) {
    assert.equal(validateFeedback({ message: "Great map!", reason }).value.reason, reason);
  }
  assert.equal(validateFeedback({ message: "Great map!", reason: "" }).value.reason, "");
  assert.equal(validateFeedback({ message: "Great map!", reason: null, ease: null }).value.ease, null);
});

test("edge: a filled-in hidden field is flagged as spam", () => {
  assert.deepEqual(validateFeedback({ message: "Buy now!", website: "http://spam.example" }), {
    ok: true,
    spam: true,
  });
  // An empty hidden field is what a real visitor sends.
  assert.equal(validateFeedback({ message: "Great map!", website: "" }).spam, undefined);
});

test("edge: terminal escape codes are stripped from the message (CWE-150)", () => {
  const result = validateFeedback({ message: `${ESCAPE}[31mred text${ESCAPE}[0m` });
  assert.equal(result.ok, true);
  assert.equal(result.value.message.includes(ESCAPE), false);
  assert.equal(result.value.message, "[31mred text[0m");
});

test("edge: new lines and tabs stay in a message, other control characters go", () => {
  const result = validateFeedback({ message: "line one\r\nline two\tend\u0007\u009b" });
  assert.equal(result.value.message, "line one\nline two\tend");
});

test("edge: every control character is stripped from contact, new lines too", () => {
  const result = validateFeedback({ message: "Great map!", contact: `Sam\n${ESCAPE}[2Jsam@example.com` });
  assert.equal(result.value.contact, "Sam[2Jsam@example.com");
});

test("edge: a message made only of control characters is blank", () => {
  assert.deepEqual(validateFeedback({ message: `${ESCAPE}${ESCAPE}\u0000\u0007\u0008` }), {
    ok: false,
    message: "Please write a message.",
  });
});
