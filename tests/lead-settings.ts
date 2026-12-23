import { execFile } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect } from "vitest";

/** The status line script, where the repo has it. */
export const STATUS_LINE_SCRIPT = resolve(import.meta.dirname, "../hooks/funtown-status-line.ts");

/**
 * The words a shell reads in `command`, as a program named `node` would get them: the command
 * is run by `sh -c` with a `node` on the PATH that prints its arguments, one per NUL.
 */
export async function wordsOf(command: string): Promise<string[]> {
  const bin = mkdtempSync(join(tmpdir(), "funtown-fake-node-"));
  writeFileSync(join(bin, "node"), '#!/bin/sh\nfor a in "$@"; do printf \'%s\\0\' "$a"; done\n');
  chmodSync(join(bin, "node"), 0o755);
  const out = await new Promise<string>((done, fail) =>
    execFile("sh", ["-c", command], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } }, (err, stdout) => (err ? fail(err) : done(stdout))),
  );
  return out.split("\0").slice(0, -1);
}

/**
 * Checks the `--settings` argument of a lead's `claude --bg` call: no worktree, and a status
 * line command that a shell reads as `node`, the script's path and the `words` of the user's command.
 */
export async function expectLeadSettings(arg: string, words: string[] = []): Promise<void> {
  const settings = JSON.parse(arg);
  expect(settings).toEqual({
    worktree: { bgIsolation: "none" },
    statusLine: { type: "command", command: expect.any(String), refreshInterval: 30 },
  });
  expect(await wordsOf(settings.statusLine.command)).toEqual([STATUS_LINE_SCRIPT, ...words]);
}
