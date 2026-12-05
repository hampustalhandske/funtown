import { describe, expect, test } from "vitest";
import { serverUrlOf } from "../app/window-rules.ts";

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
