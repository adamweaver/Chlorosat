// Saving and counting feedback files. One response = one small JSON file.
// There is no database. This file only ever adds files: it never reads the
// contents of, changes or deletes one that is already there.
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";

/* [AI] Purpose: Save one checked feedback response as its own file.
 *      Does:    (dir, value, now) -> writes
 *               dir/2026-12-07T15-04-05Z-1a2b3c4d.json and returns that file
 *               name. value is what validateFeedback returned:
 *               { topic, page, message, contact, reason, ease }.
 *      Context: CWE-22 (path traversal): the name is made only from the
 *               clock and 4 random bytes, never from anything the visitor
 *               sent, so a message can't choose where it is written.
 *               "wx" refuses to overwrite an existing file, and mode 0o600
 *               lets only the service's own user read it. The visitor's IP
 *               address is never stored.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
export async function saveFeedback(dir, value, now = new Date()) {
  const id = crypto.randomBytes(4).toString("hex");
  // "2026-12-07T15:04:05.123Z" -> "2026-12-07T15:04:05Z" (UTC, no milliseconds).
  const receivedAt = now.toISOString().slice(0, 19) + "Z";
  // Colons aren't safe in file names everywhere, so the name uses dashes.
  const name = receivedAt.replaceAll(":", "-") + "-" + id + ".json";

  const record = {
    id,
    receivedAt,
    topic: value.topic,
    page: value.page,
    message: value.message,
    contact: value.contact,
    reason: value.reason,
    ease: value.ease,
  };
  const text = JSON.stringify(record, null, 2) + "\n";
  await fs.promises.writeFile(path.join(dir, name), text, { flag: "wx", mode: 0o600 });
  return name;
}

/* [AI] Purpose: Tell the maintainer's monitor how many responses are unread.
 *      Does:    dir -> the number of .json files directly in it.
 *      Context: Files in subfolders don't count: the maintainer's read tool
 *               moves a response into read/ once it has been read. Only
 *               names are looked at; no file is opened.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
export async function countNew(dir) {
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  return entries.filter((entry) => entry.isFile() && entry.name.endsWith(".json")).length;
}
