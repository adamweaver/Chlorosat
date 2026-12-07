"use client"; 
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation"; 
import styles from "./Header.module.css";
import { FEEDBACK_MODE, FEEDBACK_FORM_URL, feedbackHref } from "@/lib/feedback";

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
 *               (FeedbackLink below); the Google Form link is kept for "form" mode */
export default function Header() {
  const path = (usePathname() || "/").replace(/\/$/, "") || "/"; // "/about/" and "/about" are the same page.
  const onMap = path === "/map";
  const onAbout = path === "/about";

  return (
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
          <FeedbackLink path={path} />
        </nav>
      </div>
    </header>
  );
}

/* [AI] Purpose: The header's "Feedback" link, in either feedback mode
 *               (FEEDBACK_MODE in lib/feedback.js).
 *      Does:    "native": a normal page link to /feedback/, marked as the
 *               current page there. Its address carries the page it was
 *               clicked on (/feedback/?from=/about/), so the team can see
 *               where the visitor was. The map stays loaded in the
 *               background (PersistentMap), so no new tab is needed.
 *               "form": the Google Form in a new tab, hidden while the
 *               form's address is empty.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
function FeedbackLink({ path }) {
  if (FEEDBACK_MODE === "native") {
    return (
      <Link href={feedbackHref(path)} aria-current={path === "/feedback" ? "page" : undefined}>
        Feedback
      </Link>
    );
  }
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
