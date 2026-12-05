import { describe, expect, test } from "vitest";
import { navigationOf, serverUrlOf } from "../app/window-rules.ts";

describe("serverUrlOf", () => {
  test("gives the default address when FUNTOWN_URL is not set", () => {
    expect(serverUrlOf({})).toBe("http://127.0.0.1:4777");
  });

  test("accepts http on 127.0.0.1 with a port", () => {
    expect(serverUrlOf({ FUNTOWN_URL: "http://127.0.0.1:4801" })).toBe("http://127.0.0.1:4801");
  });

  test.each([
    "http://localhost:4777",
    "http://example.com:4777",
    "https://127.0.0.1:4777",
    "file:///x",
    "http://127.0.0.1",
    "not a url",
  ])("throws a plain error naming %s", (value) => {
    expect(() => serverUrlOf({ FUNTOWN_URL: value })).toThrow(value);
  });
});

describe("navigationOf", () => {
  const server = "http://127.0.0.1:4801";

  test.each([
    "http://127.0.0.1:4801/",
    "http://127.0.0.1:4801/work.html#in=/tmp/x",
    "http://127.0.0.1:4801/work.html?lead=1",
    "http://127.0.0.1:4801",
  ])("stays for the server's own address %s", (url) => {
    expect(navigationOf(url, server)).toBe("stay");
  });

  test.each([
    "https://github.com/hampustalhandske/funtown/pull/1",
    "http://example.com/",
    "http://127.0.0.1:4802/",
    "http://localhost:4801/",
    "https://127.0.0.1:4801/",
  ])("sends %s to the browser", (url) => {
    expect(navigationOf(url, server)).toBe("browser");
  });

  test.each([
    "file:///etc/hosts",
    "javascript:alert(1)",
    "data:text/html,<p>x</p>",
    "about:blank",
    "mailto:a@b.c",
    "not a url",
    "",
  ])("refuses %s", (url) => {
    expect(navigationOf(url, server)).toBe("refuse");
  });
});
