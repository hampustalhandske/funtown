import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { attributeText } from "../server/attach-name.ts";
import { errorLines, realDir, start } from "./helpers.ts";

/** The word the served page's `funtown-attach-name` meta tag holds, read from a fresh load of the page. */
async function served(url: string): Promise<string> {
  const html = await (await fetch(`${url}/`)).text();
  const found = /<meta name="funtown-attach-name" content="([^"]*)">/.exec(html);
  if (!found) throw new Error("the served page has no funtown-attach-name meta tag");
  return found[1];
}

/** A server whose attach-name file is `path` and whose error log is a new file; `lines` reads the attach-name lines in it. */
async function withName(path: string | undefined) {
  const log = join(realDir(), "errors.log");
  const s = await start({ attachName: path, errorLog: log });
  return { ...s, lines: () => errorLines(log).filter((l) => l.source === "server" && l.step === "attach-name") };
}

/** A file in a new folder holding `text`. */
const fileWith = (text: string) => {
  const path = join(realDir(), "attach-name.txt");
  writeFileSync(path, text);
  return path;
};

it("the_page_carries_the_word_in_the_attach_name_file_and_none_is_logged", async () => {
  const s = await withName(fileWith("claude-mine\n"));
  expect(await served(s.url)).toBe("claude-mine");
  expect(s.lines()).toEqual([]);
});

it("spaces_and_line_ends_around_the_word_are_dropped", async () => {
  const s = await withName(fileWith("  \n\t my_claude.2  \r\n\n"));
  expect(await served(s.url)).toBe("my_claude.2");
  expect(s.lines()).toEqual([]);
});

it("a_word_of_64_characters_is_taken_and_one_of_65_is_not", async () => {
  const word = `a${"b".repeat(63)}`;
  const s = await withName(fileWith(word));
  expect(await served(s.url)).toBe(word);
  const long = await withName(fileWith(`${word}b`));
  expect(await served(long.url)).toBe("claude");
  expect(long.lines()).toHaveLength(1);
});

it("the_file_is_read_again_at_each_load_of_the_page", async () => {
  const path = fileWith("first");
  const s = await withName(path);
  expect(await served(s.url)).toBe("first");
  writeFileSync(path, "second");
  expect(await served(s.url)).toBe("second");
  writeFileSync(path, "two words");
  expect(await served(s.url)).toBe("claude");
  expect(s.lines()).toHaveLength(1);
  writeFileSync(path, "third");
  expect(await served(s.url)).toBe("third");
});

it("with_no_file_or_no_path_the_word_is_claude_and_nothing_is_logged", async () => {
  const missing = await withName(join(realDir(), "attach-name.txt"));
  expect(await served(missing.url)).toBe("claude");
  expect(missing.lines()).toEqual([]);
  const none = await withName(undefined);
  expect(await served(none.url)).toBe("claude");
  expect(none.lines()).toEqual([]);
});

it.each([
  ["an empty file", ""],
  ["only spaces and line ends", "  \n \n"],
  ["two words", "claude --bg"],
  ["two lines", "one\ntwo"],
  ["a semicolon", "claude;rm"],
  ["a quote", 'a"b'],
  ["a dollar sign", "$HOME"],
  ["a leading dash", "-claude"],
  ["a slash", "/usr/bin/claude"],
])("%s_gives_claude_and_one_log_line", async (_name, text) => {
  const s = await withName(fileWith(text));
  expect(await served(s.url)).toBe("claude");
  expect(s.lines()).toHaveLength(1);
});

it("a_file_that_cannot_be_read_gives_claude_and_one_log_line", async () => {
  const folder = join(realDir(), "attach-name.txt");
  mkdirSync(folder);
  const s = await withName(folder);
  expect(await served(s.url)).toBe("claude");
  expect(s.lines()).toHaveLength(1);
});

it("a_file_with_no_read_permission_gives_claude_and_one_log_line", async () => {
  const path = fileWith("claude-mine");
  chmodSync(path, 0o000);
  try {
    const s = await withName(path);
    expect(await served(s.url)).toBe("claude");
    expect(s.lines()).toHaveLength(1);
  } finally {
    chmodSync(path, 0o644);
  }
});

it("attributeText_escapes_what_would_end_or_open_a_tag_inside_an_attribute", () => {
  expect(attributeText(`a"b<c>&'d`)).toBe("a&quot;b&lt;c&gt;&amp;&#39;d");
  expect(attributeText("claude-mine")).toBe("claude-mine");
});
