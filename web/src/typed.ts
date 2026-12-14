/** `text` as a terminal gives a paste to Claude: between paste marks, with any marks of its own taken out so it can't end early. Its line breaks never submit. */
export function pasted(text: string): string {
  let clean = text;
  for (let before = ""; before !== clean; ) {
    before = clean;
    clean = clean.replaceAll("\x1b[200~", "").replaceAll("\x1b[201~", "");
  }
  return `\x1b[200~${clean}\x1b[201~`;
}

/**
 * The writes that type `keys` into Claude in one burst. Each key is what a terminal gives for it: a character, a special
 * key's code, or a paste. Characters in a row go as one paste and a special key alone: Claude takes an unmarked burst for
 * a paste, and an Enter in it for a line break.
 */
export function writesOf(keys: string[]): string[] {
  const writes: string[] = [];
  let text = "";
  const endText = () => {
    if (text) writes.push(pasted(text));
    text = "";
  };
  for (const key of keys) {
    if ([...key].every((c) => c >= " " && c !== "\x7f")) {
      text += key;
      continue;
    }
    endText();
    // Several characters with a control character among them that are no key's code: a paste xterm gave without marks.
    writes.push(key.length === 1 || key.startsWith("\x1b") ? key : pasted(key));
  }
  endText();
  return writes;
}
