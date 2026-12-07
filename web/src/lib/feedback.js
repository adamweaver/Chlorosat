/* [AI] Purpose: One place for the address of the team's feedback form.
 *      Does:    Exports FEEDBACK_FORM_URL, used by the header's "Feedback"
 *               link (components/Header.js) and the "Tell us what you think"
 *               section of the About page (app/about/page.js). While it's an
 *               empty string, both stay hidden, so the site never shows a
 *               broken link.
 *      Context: Chlorosat is a static site with no server code, so feedback
 *               goes to an outside form (a Google Form owned by the team;
 *               answers collect in a Google Sheet). Paste the form's public
 *               "Send" link here, e.g. https://forms.gle/... It is not a
 *               secret: anyone can see it on the site.
 *      Written: 2026-12-06 · Claude Opus 5.5 · requested by David */
export const FEEDBACK_FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLSdGSJN4p3csyC7F2rqFOrKfWu1nMeA64WBFtt2ZoTdHzu-weA/viewform?usp=publish-editor";
