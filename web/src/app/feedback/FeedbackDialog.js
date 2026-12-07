"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import styles from "./Feedback.module.css";
import FeedbackForm from "./FeedbackForm";
import { FEEDBACK_DIALOG_ID, FEEDBACK_INTRO, FEEDBACK_PRIVACY_NOTE, pageFromPath } from "@/lib/feedback";

/* [AI] Purpose: The feedback form as a pop-up over whatever page the visitor
 *               is on, so sending feedback doesn't take them away from it.
 *      Does:    Renders one <dialog> holding the same form as the /feedback/
 *               page. It starts closed. FeedbackPopupLink opens it. It closes
 *               with its "Close" button or the Esc key. What was typed stays
 *               in the form while it is closed; after a message has been
 *               sent, the next opening starts with an empty form.
 *      Context: <dialog> is the browser's own pop-up: opened with
 *               showModal(), it sits above the page, keeps the Tab key
 *               inside itself, closes on Esc and puts keyboard focus back on
 *               the link afterwards, so none of that is written here.
 *               Rendered once, next to the header (components/Header.js), so
 *               it exists on every page. The /feedback/ page is still there
 *               for direct links.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
export default function FeedbackDialog() {
  const dialogRef = useRef(null);
  const pathname = usePathname();
  const [sent, setSent] = useState(false);
  // Changing a component's "key" makes React throw it away and build a new
  // one. Counting up here is how the form is emptied after a sent message.
  const [formNumber, setFormNumber] = useState(0);

  // If the page changes underneath (the browser's Back button), close.
  useEffect(() => {
    dialogRef.current.close();
  }, [pathname]);

  function close() {
    dialogRef.current.close();
  }

  // Runs after the pop-up has closed, whichever way it was closed.
  function handleClosed() {
    if (sent) {
      setSent(false);
      setFormNumber((number) => number + 1);
    }
  }

  return (
    <dialog
      id={FEEDBACK_DIALOG_ID}
      ref={dialogRef}
      className={`${styles.dialog} dark-scrollbar`}
      aria-labelledby="feedback-dialog-title"
      onClose={handleClosed}
    >
      <div className={styles.dialogTop}>
        <h2 id="feedback-dialog-title">Send feedback</h2>
        <button type="button" className={styles.dialogClose} onClick={close}>
          Close
        </button>
      </div>
      <p>{FEEDBACK_INTRO}</p>
      <FeedbackForm
        key={formNumber}
        page={pageFromPath(pathname)}
        onSent={() => setSent(true)}
        onClose={close}
      />
      <p className={styles.privacyNote}>{FEEDBACK_PRIVACY_NOTE}</p>
    </dialog>
  );
}
