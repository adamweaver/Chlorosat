"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import styles from "./Feedback.module.css";
import {
  FEEDBACK_TOPICS,
  FEEDBACK_FORM_URL,
  MESSAGE_MIN,
  MESSAGE_MAX,
  CONTACT_MAX,
  pageFromQuery,
  sendFeedback,
} from "@/lib/feedback";

/* [AI] Purpose: The feedback form: topic, message and optional contact.
 *      Does:    Keeps what the visitor typed, sends it with sendFeedback
 *               (lib/feedback.js) and shows one of four states:
 *                 "idle"     the empty or half-filled form
 *                 "sending"  the button reads "Sending..." and can't be
 *                            pressed twice
 *                 "sent"     the form is replaced by a thank-you
 *                 "error"    a message above the button; nothing typed is lost
 *      Context: The limits shown here are checked again by the API, which
 *               has the final say (CWE-20). "website" is a field people
 *               can't see; only automated spam fills it in, and the API then
 *               drops the post.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
export default function FeedbackForm() {
  const [topic, setTopic] = useState(FEEDBACK_TOPICS[0].value);
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState(null); // { message, offerForm } while status is "error"
  const sending = status === "sending";

  async function handleSubmit(event) {
    event.preventDefault();
    if (sending) return; // a second press while the first is still on its way
    setStatus("sending");
    setError(null);
    const page = pageFromQuery(window.location.search);
    const result = await sendFeedback({ topic, message, contact, page, website });
    if (result.ok) {
      setStatus("sent");
    } else {
      setError(result);
      setStatus("error");
    }
  }

  if (status === "sent") return <SentMessage />;

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <label className={styles.field}>
        What is it about?
        <select value={topic} onChange={(e) => setTopic(e.target.value)}>
          {FEEDBACK_TOPICS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </label>

      <label className={styles.field}>
        Your message (required)
        <textarea
          name="message"
          rows={7}
          required
          minLength={MESSAGE_MIN}
          maxLength={MESSAGE_MAX}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          aria-describedby="feedback-count"
        />
      </label>
      <p id="feedback-count" className={styles.count}>
        {message.length} of {MESSAGE_MAX} characters
      </p>

      <label className={styles.field}>
        Email or other contact (optional, only if you&apos;d like a reply)
        <input
          type="text"
          name="contact"
          autoComplete="email"
          maxLength={CONTACT_MAX}
          value={contact}
          onChange={(e) => setContact(e.target.value)}
        />
      </label>

      <HiddenSpamField value={website} onChange={setWebsite} />

      {error && <ErrorMessage error={error} />}

      {/* aria-disabled, not disabled: the button keeps keyboard focus while
          sending. handleSubmit ignores presses until the answer is back. */}
      <button type="submit" className={styles.submit} aria-disabled={sending}>
        {sending ? "Sending..." : "Send feedback"}
      </button>
    </form>
  );
}

/* [AI] Purpose: A trap for automated spam.
 *      Does:    A text box named "website" that is moved off the screen, is
 *               skipped by the Tab key and is hidden from screen readers. A
 *               person never fills it in; a spam script usually does.
 *      Context: Moved off-screen, not display:none, because some spam
 *               scripts skip fields that are set not to display.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function HiddenSpamField({ value, onChange }) {
  return (
    <div className={styles.offscreen} aria-hidden="true">
      <label>
        Website (leave this empty)
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    </div>
  );
}

/* [AI] Purpose: Say what went wrong, where a screen reader will announce it.
 *      Does:    Shows the message. When the problem is on our side and the
 *               Google Form's address is set, also links to the form, so
 *               there is still a way to reach the team.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function ErrorMessage({ error }) {
  return (
    <p className={styles.error} role="alert">
      {error.message}
      {error.offerForm && FEEDBACK_FORM_URL && (
        <>
          {" "}You can also use our{" "}
          <a href={FEEDBACK_FORM_URL} target="_blank" rel="noopener noreferrer">
            Google Form
          </a>{" "}
          (opens in a new tab).
        </>
      )}
    </p>
  );
}

/* [AI] Purpose: Confirm that the feedback was saved.
 *      Does:    Shows "Thanks, we got it." and a link back to the map, and
 *               moves keyboard focus to the message so a screen reader reads
 *               it. It only appears after the API has answered that the
 *               message was saved.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function SentMessage() {
  const headingRef = useRef(null);
  useEffect(() => {
    if (headingRef.current) headingRef.current.focus();
  }, []);
  return (
    <div className={styles.sent}>
      <h2 ref={headingRef} tabIndex={-1}>Thanks, we got it.</h2>
      <p>
        <Link href="/map/">Back to the map</Link>
      </p>
    </div>
  );
}
