import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { FakeClaude } from "./fake-claude.ts";
import { until } from "./helpers.ts";

// macOS checks each new executable file the first time it runs (about a second, more under load),
// so a fake copied afresh per test can blow a test's time limit; links to one copy are checked once.
it("every_fake_claude_and_fake_shell_is_a_link_to_one_checked_copy_not_a_new_file", () => {
  const [a, b] = [FakeClaude.create(), FakeClaude.create()];
  expect(statSync(a.path).ino).toBe(statSync(b.path).ino);
  expect(statSync(a.shell).ino).toBe(statSync(b.shell).ino);
});

it("dispose_removes_a_folder_a_process_goes_on_writing_files_to_while_it_is_removed", async () => {
  // Breaks if a file that lands after the folder was listed is never removed, so the removal ends in ENOTEMPTY.
  const fake = FakeClaude.create();
  const dir = dirname(fake.path);
  const writes = `const { writeFileSync } = require("node:fs");
    for (let i = 0, end = Date.now() + 500; Date.now() < end; i++) writeFileSync(process.argv[1] + "/late-" + i, "");`;
  const writer = spawn(process.execPath, ["-e", writes, dir], { stdio: "ignore" });
  const ended = new Promise((done) => writer.once("exit", done));
  await until(() => existsSync(join(dir, "late-0")));
  fake.dispose();
  expect(existsSync(dir)).toBe(false);
  await ended;
}, 15_000);
