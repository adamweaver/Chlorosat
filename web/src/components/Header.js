"use client"; 
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation"; 
import styles from "./Header.module.css";
import FeedbackDialog from "@/app/feedback/FeedbackDialog";
import FeedbackPopupLink from "@/app/feedback/FeedbackPopupLink";
import { FEEDBACK_MODE, FEEDBACK_FORM_URL } from "@/lib/feedback";

/* [AI] Purpose: Site header shown on every page (branding + navigation).
 *      Does:    Full-width black bar in normal flow: logo + name (home) on the left,
 *               Map and About on the right, with the current page marked.
 *      Context: Styles are colocated in Header.module.css. Brand green is only an accent.
 *      Written: 2026-09-22 · Claude Opus 5.5 · requested by Adam Weaver
 *      Edited:  2026-09-23 · Claude Opus 5.5 (for Lucas) · glass pill with logo
 *      Edited:  2026-09-23 · Grok 4.7 · full-width black bar; dropped the floating pill
 *      Edited:  2026-09-23 · Claude Opus 5.5 (for Lucas) · CSS module
 *      Edited:  2026-09-24 · Claude Opus 5.5 (for Adam) · Map link -> /map/; home (/) marks no link (CS-038)
 *      Edited:  2026-12-06 · Claude Opus 5.5 (for David) · "Feedback" link to the team's form (lib/feedback.js),
 *               opens in a new tab so the map stays open; hidden until the form address is set
 *      Edited:  2026-12-07 · Claude Fable 5.2 (for Adam) · "Feedback" is now a normal page link to /feedback/
 *               (FeedbackLink below); the Google Form link is kept for "form" mode
 *      Edited:  2026-12-07 · Claude Fable 5.2 (for Adam) · "Feedback" opens the form as a pop-up
 *               (FeedbackDialog), which is rendered here once so every page has it */
export default function Header() {
  const path = (usePathname() || "/").replace(/\/$/, "") || "/"; // "/about/" and "/about" are the same page.
  const onMap = path === "/map";
  const onAbout = path === "/about";

  return (
    <>
      <header className={styles.header}>
        <div className={styles.bar}>
          <Link href="/" className={styles.brand}>
            <Image src="/icon.svg" alt="" width={26} height={26} priority />
            <span>Chlorosat</span>
          </Link>
          <nav aria-label="Main">
            <Link href="/map/" aria-current={onMap ? "page" : undefined}>
              Map
            </Link>
            <Link href="/about/" aria-current={onAbout ? "page" : undefined}>
              About
            </Link>
            <FeedbackLink />
          </nav>
        </div>
      </header>
      {/* Outside <header>, so the header's link styles don't reach into it. */}
      {FEEDBACK_MODE === "native" && <FeedbackDialog />}
    </>
  );
}

/* [AI] Purpose: The header's "Feedback" link, in either feedback mode
 *               (FEEDBACK_MODE in lib/feedback.js).
 *      Does:    "native": opens the feedback form as a pop-up over the
 *               current page (FeedbackPopupLink.js). On the /feedback/ page
 *               itself it is a normal link, marked as the current page.
 *               "form": the Google Form in a new tab, hidden while the
 *               form's address is empty.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver
 *      Edited:  2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver ·
 *               pop-up in place of a page link */
function FeedbackLink() {
  if (FEEDBACK_MODE === "native") return <FeedbackPopupLink>Feedback</FeedbackPopupLink>;
  if (!FEEDBACK_FORM_URL) return null;
  return (
    <a
      href={FEEDBACK_FORM_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Feedback (opens a form in a new tab)"
    >
      Feedback
    </a>
  );
}
