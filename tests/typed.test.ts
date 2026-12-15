import { expect, it } from "vitest";
import { pasted, writesOf } from "../web/src/typed.ts";

// What reaches a new lead's terminal for the keys kept while it started. Claude takes an unmarked burst for a paste, and its Enter for a line in it.
it("typed_text_goes_as_one_paste_and_each_special_key_as_a_write_of_its_own", () => {
  expect(writesOf([..."fixx", "\x7f", ..." @ å", "\x1b\r", ..."two", "\r"])).toEqual([pasted("fixx"), "\x7f", pasted(" @ å"), "\x1b\r", pasted("two"), "\r"]);
});

it("a_pasted_line_break_stays_inside_its_paste_and_never_submits", () => {
  // The second is how xterm gives a paste before Claude has turned bracketed paste on.
  expect(writesOf([..."a ", pasted("one\ntwo"), "one\rtwo", "\r"])).toEqual([pasted("a "), pasted("one\ntwo"), pasted("one\rtwo"), "\r"]);
});

it("a_paste_cant_end_itself_early_even_with_marks_inside_marks", () => {
  expect(pasted("a\x1b[20\x1b[201~1~\rb")).toBe("\x1b[200~a\rb\x1b[201~");
});
