"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FEEDBACK_DIALOG_ID, FEEDBACK_PATH, feedbackHref, pageFromPath } from "@/lib/feedback";

/* [AI] Purpose: A link that opens the feedback pop-up (FeedbackDialog.js).
 *               Used for "Feedback" in the header and "Send feedback" on the
 *               About page.
 *      Does:    (className, children) -> a link to the /feedback/ page. A
 *               normal click opens the pop-up instead of following the link.
 *               The link is followed as usual when:
 *                 - the visitor is already on the /feedback/ page,
 *                 - a key is held that asks for a new tab or window,
 *                 - the pop-up isn't on the page for any reason.
 *               So there is always a working way to the form.
 *      Context: The pop-up is a <dialog> element; showModal() is the
 *               browser's own function for opening one.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
export default function FeedbackPopupLink({ className, children }) {
  const pathname = usePathname() || "/";
  const onFeedbackPage = pageFromPath(pathname, null) === FEEDBACK_PATH;

  function handleClick(event) {
    if (onFeedbackPage) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const dialog = document.getElementById(FEEDBACK_DIALOG_ID);
    if (!dialog) return;
    event.preventDefault(); // don't follow the link
    if (!dialog.open) dialog.showModal();
  }

  return (
    <Link
      href={feedbackHref(pathname)}
      className={className}
      onClick={handleClick}
      aria-current={onFeedbackPage ? "page" : undefined}
      aria-haspopup={onFeedbackPage ? undefined : "dialog"}
    >
      {children}
    </Link>
  );
}
