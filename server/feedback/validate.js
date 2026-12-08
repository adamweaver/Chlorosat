// Input checks for the feedback API (CWE-20: Improper Input Validation).
// Everything a visitor sends is checked here before anything is saved.
// Tests: tests/validate.test.js.

// The limits and lists below must match web/src/lib/feedback.js, which the
// feedback page uses to show the same choices and limits before sending.
// web/tests/feedback.test.mjs fails if the two files disagree.
export const MESSAGE_MIN = 5;
export const MESSAGE_MAX = 2000;
export const CONTACT_MAX = 200;

export const TOPICS = ["bug", "idea", "confusing", "other"];
export const DEFAULT_TOPIC = "other";

export const PAGES = ["/", "/map/", "/about/", "/feedback/"];
export const DEFAULT_PAGE = "/feedback/";

// The two optional questions at the end of the form.
// "Why are you using Chlorosat?" No answer is saved as "".
export const REASONS = ["school", "research", "informed", "interested"];
// "How easy do you find Chlorosat to use?" 1 (very difficult) to 5 (very
// easy). No answer is saved as null.
export const EASE_MIN = 1;
export const EASE_MAX = 5;

// Control characters are the invisible codes below the space character, plus
// "delete" and a second block (0x80 to 0x9f) that terminals also obey.
// CWE-150: the maintainer reads feedback in a terminal, where these codes
// could move the cursor, change colors or hide text. So they are removed.
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/g;
// The same list, but keeping tab (0x09) and new line (0x0a) for messages.
const CONTROL_CHARS_EXCEPT_TAB_AND_NEWLINE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;

/* [AI] Purpose: Decide whether one feedback submission may be saved.
 *      Does:    body (the parsed JSON a visitor sent) -> one of:
 *                 { ok: true, value: { topic, page, message, contact, reason, ease } }
 *                 { ok: true, spam: true }     (the hidden field was filled in)
 *                 { ok: false, message }       (a sentence the page can show)
 *               Never throws. Fields that aren't listed above are dropped.
 *      Context: CWE-20. Each field has its own small check below; the first
 *               one that fails decides the message. The rules: message 5 to
 *               2000 characters; topic, page and reason from fixed lists;
 *               contact optional and at most 200 characters; ease a whole
 *               number from 1 to 5.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
export function validateFeedback(body) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "Feedback must be a JSON object." };
  }
  if (isFilled(body.website)) return { ok: true, spam: true };

  const message = checkMessage(body.message);
  if (message.error) return { ok: false, message: message.error };
  const topic = checkChoice(body.topic, TOPICS, DEFAULT_TOPIC, "Choose a topic from the list.");
  if (topic.error) return { ok: false, message: topic.error };
  const contact = checkContact(body.contact);
  if (contact.error) return { ok: false, message: contact.error };
  const reason = checkChoice(body.reason, REASONS, "", "Choose a reason from the list.");
  if (reason.error) return { ok: false, message: reason.error };
  const ease = checkEase(body.ease);
  if (ease.error) return { ok: false, message: ease.error };

  // The page is only a label for the team, so a bad one is replaced instead
  // of rejecting the whole message.
  const page = PAGES.includes(body.page) ? body.page : DEFAULT_PAGE;

  return {
    ok: true,
    value: {
      topic: topic.value,
      page,
      message: message.value,
      contact: contact.value,
      reason: reason.value,
      ease: ease.value,
    },
  };
}

// Each check below returns { value } when the field is fine, or { error }
// with a sentence for the visitor when it isn't.

/* [AI] Purpose: Check the message, the one field that is required.
 *      Does:    value -> { value: cleaned text } when it is text of 5 to
 *               2000 characters after cleaning; otherwise { error }.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function checkMessage(value) {
  const message = cleanMessage(value);
  if (message === null || message.length === 0) return { error: "Please write a message." };
  if (message.length < MESSAGE_MIN) {
    return { error: `Please write at least ${MESSAGE_MIN} characters.` };
  }
  if (message.length > MESSAGE_MAX) {
    return { error: `Messages can be at most ${MESSAGE_MAX} characters.` };
  }
  return { value: message };
}

/* [AI] Purpose: Check a pick-one question (the topic, and why the visitor
 *               uses Chlorosat).
 *      Does:    (value, choices, fallback, error) -> { value } when it is
 *               one of the choices, { value: fallback } when nothing was
 *               sent, otherwise { error }.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function checkChoice(value, choices, fallback, error) {
  if (value === undefined || value === null || value === "") return { value: fallback };
  if (choices.includes(value)) return { value };
  return { error };
}

/* [AI] Purpose: Check the optional contact line.
 *      Does:    value -> { value: cleaned text } ("" when nothing was sent);
 *               { error } when it isn't text, is over 200 characters, or
 *               isn't an email address (isValidEmail).
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver
 *      Edited:  2026-12-07 · Claude Opus 5.5 · requested by David · must be an email address */
function checkContact(value) {
  const contact = cleanContact(value);
  if (contact === null) return { error: "Contact details must be text." };
  if (contact.length > CONTACT_MAX) {
    return { error: `Contact details can be at most ${CONTACT_MAX} characters.` };
  }
  if (contact !== "" && !isValidEmail(contact)) return { error: EMAIL_ERROR };
  return { value: contact };
}

// Also shown by the feedback page (web/src/lib/feedback.js EMAIL_ERROR).
export const EMAIL_ERROR = "Enter an email address like name@example.com, or leave it blank.";

/* [AI] Purpose: Check that the optional contact line is an email address.
 *      Does:    text -> true for something shaped like name@example.com:
 *               no spaces, exactly one "@", something before it, and a
 *               domain after it with at least one dot and no empty parts
 *               ("a@b..com" and "a@.com" fail). Empty text is false; the
 *               caller decides that an empty contact line is fine.
 *      Context: This checks the shape only, not that the address exists.
 *               The same function is in web/src/lib/feedback.js and
 *               server/feedback/validate.js (the API can't import the web
 *               code); web/tests/feedback.test.mjs fails if the two disagree.
 *      Written: 2026-12-07 · Claude Opus 5.5 · requested by David */
export function isValidEmail(text) {
  if (typeof text !== "string") return false;
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(text);
}


/* [AI] Purpose: Check the optional "how easy to use" rating.
 *      Does:    value -> { value: null } when nothing was sent, { value } for
 *               a whole number from 1 to 5, otherwise { error }. The text
 *               "3" is not accepted: the page sends a number.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function checkEase(value) {
  if (value === undefined || value === null) return { value: null };
  if (Number.isInteger(value) && value >= EASE_MIN && value <= EASE_MAX) return { value };
  return { error: `Choose a number from ${EASE_MIN} to ${EASE_MAX}.` };
}

/* [AI] Purpose: Spot a filled-in honeypot. "website" is a form field people
 *               can't see, so only automated spam fills it in.
 *      Does:    value -> true unless it is missing, null or an empty string.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function isFilled(value) {
  return value !== undefined && value !== null && value !== "";
}

/* [AI] Purpose: Make a message safe to store and to read in a terminal.
 *      Does:    value -> the text without control characters (tab and new
 *               line are kept) and without spaces at either end; null if the
 *               value isn't text at all.
 *      Context: CWE-150. Length is checked by the caller, after cleaning.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function cleanMessage(value) {
  if (typeof value !== "string") return null;
  return value.replace(CONTROL_CHARS_EXCEPT_TAB_AND_NEWLINE, "").trim();
}

/* [AI] Purpose: The same cleaning for the optional contact line, which is a
 *               single line, so every control character is removed.
 *      Does:    value -> cleaned text; "" when nothing was sent; null if the
 *               value is something other than text.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function cleanContact(value) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  return value.replace(CONTROL_CHARS, "").trim();
}
