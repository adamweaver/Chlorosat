import styles from "./Feedback.module.css";
import FeedbackForm from "./FeedbackForm";
import { FEEDBACK_MODE, FEEDBACK_FORM_URL } from "@/lib/feedback";

export const metadata = { title: "Feedback · Chlorosat" };

/* [AI] Purpose: The site's own feedback page (/feedback/), so visitors can
 *               write to the team without leaving Chlorosat.
 *      Does:    A heading, one sentence on what to send, the form
 *               (FeedbackForm.js) and a short privacy note. In "form" mode
 *               (lib/feedback.js) it shows a link to the Google Form instead,
 *               so this address still works after a rollback.
 *      Context: The page is plain HTML built ahead of time like every other
 *               page; only the form inside it runs in the browser. Scrolls
 *               inside <main> under the fixed header, the same way as the
 *               About page.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
export default function Feedback() {
  return (
    <main className={`${styles.feedbackPage} dark-scrollbar`}>
      <div className={styles.feedbackCard}>
        <h1>Send feedback</h1>
        <p>
          Let us know about anything you find broken or confusing, or share
          any suggestions you have.
        </p>
        {FEEDBACK_MODE === "native" ? (
          <>
            <FeedbackForm />
            <p className={styles.privacyNote}>
              Your feedback will be read soon. Your IP address is not saved
              with it, and nothing that identifies you is saved unless you add
              contact details.
            </p>
          </>
        ) : (
          <p>
            <a href={FEEDBACK_FORM_URL} target="_blank" rel="noopener noreferrer">
              Open our feedback form
            </a>{" "}
            (a Google Form, in a new tab).
          </p>
        )}
      </div>
    </main>
  );
}
