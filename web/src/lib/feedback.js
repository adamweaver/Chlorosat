/* [AI] Purpose: Everything the site needs to know about feedback, in one
 *               place: where it goes, its limits, and how it is sent.
 *      Does:    Exports the settings below plus four small functions:
 *               feedbackHref (the Feedback link's address), pageFromPath and
 *               pageFromQuery (which page the visitor is on or came from)
 *               and sendFeedback (posts the form).
 *      Context: Used by components/Header.js, app/about/page.js and
 *               app/feedback/. The API that receives feedback is in
 *               server/feedback/ (see docs/ARCHITECTURE.md). Nothing here is
 *               a secret: anyone can see it on the site.
 *               Tests: tests/feedback.test.mjs.
 *      Written: 2026-12-06 · Claude Opus 5.5 · requested by David
 *      Edited:  2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver · the
 *               site's own /feedback/ page ("native" mode); the Google Form
 *               stays as the fallback and as "form" mode
 *      Edited:  2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver · the
 *               form also opens as a pop-up: shared wording, FEEDBACK_DIALOG_ID
 *               and pageFromPath
 *      Edited:  2026-12-07 · Claude Opus 5.5 · requested by David · the 1 to 5
 *               scale's numbers stand alone, with "Very difficult" and "Very
 *               easy" at its two ends (EASE_ENDS)
 *      Edited:  2026-12-07 · Claude Opus 5.5 · requested by David · isValidEmail and
 *               EMAIL_ERROR: the contact line must be an email address */

// "native": the Feedback link opens our own /feedback/ page, which posts to
//           the API in server/feedback/.
// "form":   the Feedback link opens the Google Form in a new tab, as before.
// Rollback: change this one word to "form" and merge.
export const FEEDBACK_MODE = "native";

// Where the feedback page posts to. On the live site nginx passes this
// address to the API. For local development, set NEXT_PUBLIC_FEEDBACK_API
// (see docs/DEPLOYMENT.md).
export const FEEDBACK_API = process.env.NEXT_PUBLIC_FEEDBACK_API || "/api/feedback";

// The team's Google Form. Used in "form" mode, and offered as a second way
// to reach us when the API can't be reached. While it's an empty string,
// links to it stay hidden, so the site never shows a broken link.
export const FEEDBACK_FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLSdGSJN4p3csyC7F2rqFOrKfWu1nMeA64WBFtt2ZoTdHzu-weA/viewform?usp=publish-editor";

// These limits and lists must match server/feedback/validate.js: the page
// shows them, the API enforces them. tests/feedback.test.mjs fails if the
// two files disagree.
export const MESSAGE_MIN = 5;
export const MESSAGE_MAX = 2000;
export const CONTACT_MAX = 200;
// Shown under the email box, and sent back by the API, when the contact line
// isn't an email address. Must match server/feedback/validate.js.
export const EMAIL_ERROR = "Enter an email address like name@example.com, or leave it blank.";
export const FEEDBACK_TOPICS = [
  { value: "other", label: "General comment" },
  { value: "bug", label: "Something is broken" },
  { value: "confusing", label: "Something is confusing" },
  { value: "idea", label: "An idea or request" },
];
// The two optional questions at the end of the form.
export const FEEDBACK_REASONS = [
  { value: "school", label: "School" },
  { value: "research", label: "Research" },
  { value: "informed", label: "Being informed" },
  { value: "interested", label: "Just interested" },
];
// Shown as "Very difficult  1 2 3 4 5  Very easy". ariaLabel is what a
// screen reader reads for the two end choices, since the words at the ends
// are only there to look at.
export const EASE_ENDS = ["Very difficult", "Very easy"];
export const EASE_OPTIONS = [
  { value: 1, label: "1", ariaLabel: "1, very difficult" },
  { value: 2, label: "2" },
  { value: 3, label: "3" },
  { value: 4, label: "4" },
  { value: 5, label: "5", ariaLabel: "5, very easy" },
];
export const FEEDBACK_PAGES = ["/", "/map/", "/about/", "/feedback/"];
export const FEEDBACK_PATH = "/feedback/";

// The form is shown in two places, the /feedback/ page and the pop-up
// (app/feedback/FeedbackDialog.js). Both show these two sentences.
export const FEEDBACK_INTRO =
  "Let us know about anything you find broken or confusing, or share any suggestions you have.";
export const FEEDBACK_PRIVACY_NOTE =
  "Your feedback will be read soon. Your IP address is not saved with it, and nothing that identifies you is saved unless you add your email.";
// The pop-up's id, so a Feedback link can find it on the page and open it.
export const FEEDBACK_DIALOG_ID = "feedback-dialog";

// What the visitor is told when sending fails.
export const TOO_MANY_MESSAGE = "Too many messages, try again in a few minutes.";
export const COULD_NOT_SEND_MESSAGE = "Couldn't send right now.";
// Give up on a request that hasn't been answered after this long.
const SEND_TIMEOUT_MS = 15000;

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

/* [AI] Purpose: Build the header's Feedback link so the feedback page knows
 *               which page the visitor was on.
 *      Does:    currentPath ("/about" or "/about/") -> "/feedback/?from=/about/".
 *               From the feedback page itself, or a path that isn't one of
 *               ours, it is just "/feedback/".
 *      Context: The browser's own "referrer" can't be used for this: moving
 *               between pages inside the site doesn't update it.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
export function feedbackHref(currentPath) {
  const page = pageFromPath(currentPath);
  if (page === FEEDBACK_PATH) return FEEDBACK_PATH;
  return FEEDBACK_PATH + "?from=" + page;
}

/* [AI] Purpose: Name the page the visitor is on, for the team.
 *      Does:    (path, fallback) -> one of FEEDBACK_PAGES. "/about" and
 *               "/about/" both give "/about/". A path that isn't one of ours
 *               gives the fallback, which is "/feedback/" unless the caller
 *               asks for something else.
 *      Context: Used by the pop-up, which knows the current page directly.
 *               CWE-20: only a value from our own list is passed on.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
export function pageFromPath(path, fallback = FEEDBACK_PATH) {
  const page = withTrailingSlash(path);
  return FEEDBACK_PAGES.includes(page) ? page : fallback;
}

/* [AI] Purpose: Read which page the visitor came from, for the team.
 *      Does:    search (the "?from=/about/" part of the address) -> one of
 *               FEEDBACK_PAGES. Anything else gives "/feedback/".
 *      Context: CWE-20: the address bar is input a visitor can type into, so
 *               only a value from our own list is passed on. The API checks
 *               it again.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
export function pageFromQuery(search) {
  const from = new URLSearchParams(search || "").get("from");
  return FEEDBACK_PAGES.includes(from) ? from : FEEDBACK_PATH;
}

/* [AI] Purpose: Send one feedback form to the API and say how it went.
 *      Does:    (fields, fetchFn) -> { ok: true } when it was saved, or
 *               { ok: false, message, offerForm } with a sentence to show.
 *               offerForm is true when the problem is on our side, so the
 *               page can also point to the Google Form. Never throws.
 *               fields: { topic, message, contact, reason, ease, page,
 *               website }.
 *      Context: fetchFn is the browser's fetch; tests pass a fake one, so
 *               they need no network. A 400 answer carries the API's own
 *               message (for example, "Please write at least 5 characters.").
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
export async function sendFeedback(fields, fetchFn = fetch) {
  let response;
  try {
    response = await fetchFn(FEEDBACK_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(fields),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch {
    // No connection, or no answer in time.
    return { ok: false, message: COULD_NOT_SEND_MESSAGE, offerForm: true };
  }

  // 201: saved. 204: the API quietly dropped a spam post; nothing to report.
  if (response.status === 201 || response.status === 204) return { ok: true };
  if (response.status === 400) {
    return { ok: false, message: await errorMessageFrom(response), offerForm: false };
  }
  if (response.status === 429) {
    return { ok: false, message: TOO_MANY_MESSAGE, offerForm: false };
  }
  // Anything else (404, 5xx): the API is missing or broken.
  return { ok: false, message: COULD_NOT_SEND_MESSAGE, offerForm: true };
}

/* [AI] Purpose: Get the sentence the API sent with a 400 answer.
 *      Does:    response -> its { "error": "..." } text, or the general
 *               "Couldn't send right now." if the answer isn't what we expect.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
async function errorMessageFrom(response) {
  try {
    const data = await response.json();
    if (typeof data.error === "string" && data.error !== "") return data.error.slice(0, 200);
  } catch {
    // Not JSON: fall through to the general message.
  }
  return COULD_NOT_SEND_MESSAGE;
}

/* [AI] Purpose: Treat "/about" and "/about/" as the same page.
 *      Does:    path -> the path ending in "/" ("" and "/" both give "/").
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function withTrailingSlash(path) {
  const text = String(path || "/");
  return text.endsWith("/") ? text : text + "/";
}
