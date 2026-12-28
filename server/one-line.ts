/**
 * `text` on one line, at most `max` characters: each run of spaces, control or format characters is one space and the
 * ends are trimmed; a longer line keeps its first `max - 1` characters and ends in "…". Cut between characters, never
 * inside one.
 */
export function oneLine(text: string, max: number): string {
  const chars = Array.from(text.replace(/[\s\p{Cc}\p{Cf}]+/gu, " ").trim());
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : chars.join("");
}
