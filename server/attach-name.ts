import { readIfExists } from "./files.ts";

/** The command name the attach line uses when the file gives none. */
export const DEFAULT_ATTACH_NAME = "claude";

/** One word of letters, digits, `_`, `.` and `-`, not starting with `-`, at most 64: safe to paste in a shell. */
const ATTACH_NAME = /^[A-Za-z0-9_.][A-Za-z0-9_.-]{0,63}$/;

/**
 * The name the attach line gives `claude attach <id>`, from the file at `path` (the word in it, spaces and line ends
 * around it dropped), read fresh. No path or no file gives "claude" with no `problem`; a file that can't be read, or
 * holds anything but one such word (empty too), gives "claude" and a `problem` naming why, for the log.
 */
export function readAttachName(path?: string): { name: string; problem?: string } {
  if (!path) return { name: DEFAULT_ATTACH_NAME };
  let text: string | undefined;
  try {
    text = readIfExists(path);
  } catch (err) {
    return { name: DEFAULT_ATTACH_NAME, problem: `can't read it: ${(err as Error).message}` };
  }
  if (text === undefined) return { name: DEFAULT_ATTACH_NAME };
  const word = text.trim();
  if (!ATTACH_NAME.test(word)) {
    return { name: DEFAULT_ATTACH_NAME, problem: "it isn't one word of letters, digits, _ . and -, not starting with -, up to 64 characters" };
  }
  return { name: word };
}

/** `text` as the value of a double- or single-quoted HTML attribute. */
export const attributeText = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("'", "&#39;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
