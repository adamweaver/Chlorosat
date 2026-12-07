"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import styles from "./Feedback.module.css";
import {
  FEEDBACK_TOPICS,
  FEEDBACK_REASONS,
  EASE_OPTIONS,
  EASE_ENDS,
  FEEDBACK_FORM_URL,
  MESSAGE_MIN,
  MESSAGE_MAX,
  CONTACT_MAX,
  EMAIL_ERROR,
  isValidEmail,
  pageFromQuery,
  sendFeedback,
} from "@/lib/feedback";

/* [AI] Purpose: The feedback form: a topic, a message, an optional contact
 *               line and two optional questions about the visitor.
 *      Does:    Keeps what the visitor typed, sends it with sendFeedback
 *               (lib/feedback.js) and shows one of four states:
 *                 "idle"     the empty or half-filled form
 *                 "sending"  the button reads "Sending..." and can't be
 *                            pressed twice
 *                 "sent"     the form is replaced by a thank-you
 *                 "error"    a message above the button; nothing typed is lost
 *      Context: The limits and choices shown here are checked again by the
 *               API, which has the final say (CWE-20). "website" is a field
 *               people can't see; only automated spam fills it in, and the
 *               API then drops the post.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver
 *      Edited:  2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver · the
 *               topic is a list of radio buttons, not a dropdown; added the
 *               two optional questions (why you use Chlorosat, how easy it is)
 *      Edited:  2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver · each
 *               optional question has its own "Clear"; new email label
 *      Edited:  2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver · can
 *               also be shown in the pop-up (FeedbackDialog.js), which passes
 *               page (the page the visitor is on), onSent and onClose. The
 *               /feedback/ page passes nothing.
 *      Edited:  2026-12-07 · Claude Opus 5.5 · requested by David · the "how
 *               easy" scale is always shown, not only after the first
 *               optional question is answered; "Very difficult" and "Very
 *               easy" sit at its two ends
 *      Edited:  2026-12-07 · Claude Opus 5.5 · requested by David · the email box only
 *               takes an email address: a note appears under it once it
 *               loses focus with something else in it, and Send won't send
 *               until it's fixed or emptied (the API checks again) */
export default function FeedbackForm({ page = null, onSent = null, onClose = null }) {
  // The form can be on a page twice (the /feedback/ page and the pop-up), so
  // the ids inside it start with a text React makes unique for each copy.
  const formId = useId();
  const [topic, setTopic] = useState(FEEDBACK_TOPICS[0].value);
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState("");
  // Whether to show the email note yet: not while someone is still typing
  // the address for the first time, only once they've left the box (or
  // pressed Send).
  const [contactChecked, setContactChecked] = useState(false);
  const contactRef = useRef(null);
  const contactBad = contact.trim() !== "" && !isValidEmail(contact.trim());
  const [reason, setReason] = useState(""); // "" = not answered
  const [ease, setEase] = useState(null); // null = not answered
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState(null); // { message, offerForm } while status is "error"
  const sending = status === "sending";

  async function handleSubmit(event) {
    event.preventDefault();
    if (sending) return; // a second press while the first is still on its way
    if (contactBad) {
      setContactChecked(true);
      contactRef.current.focus();
      return;
    }
    setStatus("sending");
    setError(null);
    // The pop-up says which page it is on. The /feedback/ page reads it from
    // its own address (/feedback/?from=/about/).
    const fromPage = page || pageFromQuery(window.location.search);
    const result = await sendFeedback({ topic, message, contact, reason, ease, page: fromPage, website });
    if (result.ok) {
      setStatus("sent");
      if (onSent) onSent();
    } else {
      setError(result);
      setStatus("error");
    }
  }

  if (status === "sent") return <SentMessage onClose={onClose} />;

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <ChoiceList
        id={`${formId}-topic`}
        legend="What is it about?"
        name="topic"
        options={FEEDBACK_TOPICS}
        value={topic}
        onChange={setTopic}
      />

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
          aria-describedby={`${formId}-count`}
        />
      </label>
      <p id={`${formId}-count`} className={styles.count}>
        {message.length} of {MESSAGE_MAX} characters
      </p>

      <label className={styles.field}>
        Email (optional, for potential feedback responses)
        <input
          ref={contactRef}
          // type="text" with inputMode="email" (the email keyboard on phones):
          // type="email" would add the browser's own pop-up check, worded
          // differently from the note below and laxer ("a@b" passes it).
          type="text"
          name="contact"
          autoComplete="email"
          inputMode="email"
          maxLength={CONTACT_MAX}
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          onBlur={() => setContactChecked(true)}
          aria-invalid={contactChecked && contactBad ? true : undefined}
          aria-describedby={contactChecked && contactBad ? `${formId}-contact-error` : undefined}
        />
      </label>
      {contactChecked && contactBad && (
        <p id={`${formId}-contact-error`} className={styles.fieldError}>{EMAIL_ERROR}</p>
      )}

      <ChoiceList
        id={`${formId}-reason`}
        legend="Why are you using Chlorosat? (optional)"
        name="reason"
        options={FEEDBACK_REASONS}
        value={reason}
        onChange={setReason}
        onClear={reason !== "" ? () => setReason("") : null}
      />
      <ChoiceList
        id={`${formId}-ease`}
        legend="How easy do you find Chlorosat to use? (optional)"
        name="ease"
        options={EASE_OPTIONS}
        value={ease}
        onChange={setEase}
        onClear={ease !== null ? () => setEase(null) : null}
        ends={EASE_ENDS}
      />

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

/* [AI] Purpose: One pick-one question, shown as a plain list of radio
 *               buttons so every choice is visible without opening anything.
 *      Does:    (id, legend, name, options, value, onChange, onClear, inRow)
 *               -> a group with the question as its heading and one radio button
 *               per option ({ value, label }). Picking one calls onChange
 *               with that option's value. inRow lays short options side by
 *               side. When onClear is given, a "Clear" button sits next to
 *               the question; radio buttons can't be un-picked, so this is
 *               how an optional answer is taken back.
 *      Context: <fieldset> and <legend> are how a browser ties a question to
 *               its radio buttons, so a screen reader reads the question
 *               with each choice. The arrow keys move between the choices.
 *               aria-labelledby points at the question text alone, so the
 *               word "Clear" isn't read out as part of the question.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver
 *      Edited:  2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver ·
 *               added the "Clear" button (onClear); id comes from the form
 *      Edited:  2026-12-07 · Claude Opus 5.5 · requested by David · ends: two
 *               words for the left and right ends of a scale ("Very
 *               difficult", "Very easy"), shown beside the first and last
 *               choice (under them on a narrow phone). An option's ariaLabel,
 *               if it has one, is what a screen reader reads for it. */
function ChoiceList({ id, legend, name, options, value, onChange, onClear = null, inRow = false, ends = null }) {
  const groupRef = useRef(null);

  // The "Clear" button disappears once the answer is gone. Keyboard focus
  // would be lost with it, so it is moved to the question's first choice.
  // (Focusing a radio button from code does not pick it.)
  function handleClear() {
    onClear();
    groupRef.current.querySelector("input").focus();
  }

  function renderChoice(option) {
    return (
      <label key={option.value} className={styles.choice}>
        <input
          type="radio"
          name={name}
          checked={value === option.value}
          onChange={() => onChange(option.value)}
          aria-label={option.ariaLabel}
        />
        {option.label}
      </label>
    );
  }

  return (
    <fieldset ref={groupRef} className={styles.choices} aria-labelledby={id}>
      <legend>
        <span id={id}>{legend}</span>
        {onClear && (
          <button type="button" className={styles.clear} onClick={handleClear} aria-label={`Clear: ${legend}`}>
            Clear
          </button>
        )}
      </legend>
      {ends ? (
        <div className={styles.scale}>
          <span className={styles.scaleLow} aria-hidden="true">{ends[0]}</span>
          <div className={styles.scaleChoices}>{options.map(renderChoice)}</div>
          <span className={styles.scaleHigh} aria-hidden="true">{ends[1]}</span>
        </div>
      ) : (
        <div className={inRow ? styles.choiceRow : styles.choiceColumn}>{options.map(renderChoice)}</div>
      )}
    </fieldset>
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
 *      Does:    Shows "Thanks, we got it." and moves keyboard focus to it so
 *               a screen reader reads it. Under it: a link back to the map
 *               on the /feedback/ page, or a "Close" button in the pop-up
 *               (when onClose is given). It only appears after the API has
 *               answered that the message was saved.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver
 *      Edited:  2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver ·
 *               "Close" button for the pop-up */
function SentMessage({ onClose }) {
  const headingRef = useRef(null);
  useEffect(() => {
    if (headingRef.current) headingRef.current.focus();
  }, []);
  return (
    <div className={styles.sent}>
      <h2 ref={headingRef} tabIndex={-1}>Thanks, we got it.</h2>
      {onClose ? (
        <button type="button" className={styles.submit} onClick={onClose}>
          Close
        </button>
      ) : (
        <p>
          <Link href="/map/">Back to the map</Link>
        </p>
      )}
    </div>
  );
}
