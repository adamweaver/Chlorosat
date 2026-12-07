// Input checks for the feedback API (CWE-20: Improper Input Validation).
// Everything a visitor sends is checked here before anything is saved.
// Tests: tests/validate.test.js.

// These three limits must match web/src/lib/feedback.js, which the feedback
// page uses to show the same limits before sending.
export const MESSAGE_MIN = 5;
export const MESSAGE_MAX = 2000;
export const CONTACT_MAX = 200;

export const TOPICS = ["bug", "idea", "confusing", "other"];
export const DEFAULT_TOPIC = "other";

export const PAGES = ["/", "/map/", "/about/", "/feedback/"];
export const DEFAULT_PAGE = "/feedback/";

// Control characters are the invisible codes below the space character, plus
// "delete" and a second block (0x80 to 0x9f) that terminals also obey.
// CWE-150: the maintainer reads feedback in a terminal, where these codes
// could move the cursor, change colors or hide text. So they are removed.
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/g;
// The same list, but keeping tab (0x09) and new line (0x0a) for messages.
const CONTROL_CHARS_EXCEPT_TAB_AND_NEWLINE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;

/* [AI] Purpose: Decide whether one feedback submission may be saved.
 *      Does:    body (the parsed JSON a visitor sent) -> one of:
 *                 { ok: true, value: { topic, page, message, contact } }
 *                 { ok: true, spam: true }     (the hidden field was filled in)
 *                 { ok: false, message }       (a sentence the page can show)
 *               Never throws. Fields that aren't listed above are dropped.
 *      Context: CWE-20. The rules are the table in the feedback brief:
 *               message 5 to 2000 characters, topic and page from fixed
 *               lists, contact optional and at most 200 characters.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
export function validateFeedback(body) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "Feedback must be a JSON object." };
  }
  if (isFilled(body.website)) return { ok: true, spam: true };

  const message = cleanMessage(body.message);
  if (message === null || message.length === 0) {
    return { ok: false, message: "Please write a message." };
  }
  if (message.length < MESSAGE_MIN) {
    return { ok: false, message: `Please write at least ${MESSAGE_MIN} characters.` };
  }
  if (message.length > MESSAGE_MAX) {
    return { ok: false, message: `Messages can be at most ${MESSAGE_MAX} characters.` };
  }

  const topic = body.topic === undefined ? DEFAULT_TOPIC : body.topic;
  if (!TOPICS.includes(topic)) {
    return { ok: false, message: "Choose a topic from the list." };
  }

  const contact = cleanContact(body.contact);
  if (contact === null) {
    return { ok: false, message: "Contact details must be text." };
  }
  if (contact.length > CONTACT_MAX) {
    return { ok: false, message: `Contact details can be at most ${CONTACT_MAX} characters.` };
  }

  // The page is only a label for the team, so a bad one is replaced instead
  // of rejecting the whole message.
  const page = PAGES.includes(body.page) ? body.page : DEFAULT_PAGE;

  return { ok: true, value: { topic, page, message, contact } };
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
