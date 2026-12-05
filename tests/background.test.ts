import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, expect, it } from "vitest";
import { errorLines, mainEnv, realDir, until } from "./helpers.ts";

const CHECKOUT = resolve(import.meta.dirname, "..");
const ENTRY = join(CHECKOUT, "app/background.ts");

const children: ChildProcess[] = [];
afterEach(() => {
  for (const c of children.splice(0)) if (c.exitCode === null && c.signalCode === null) c.kill("SIGKILL");
});

/**
 * Starts `node app/background.ts` as launchd does: from a folder that is not the checkout, with a
 * temp HOME and no CLAUDE_CONFIG_DIR unless `extra` sets one.
 */
function startEntry(extra: NodeJS.ProcessEnv = {}) {
  const m = mainEnv();
  delete m.env.CLAUDE_CONFIG_DIR;
  const child = spawn(process.execPath, [ENTRY], { env: { ...m.env, ...extra }, cwd: realDir() });
  children.push(child);
  let output = "";
  child.stdout.on("data", (d) => (output += d));
  child.stderr.on("data", (d) => (output += d));
  const running = () => until(() => output.includes("running at"), 10_000);
  return { ...m, child, running };
}

/** The hook commands of the `settings.json` at `path`. */
const commandsIn = (path: string) =>
  Object.values((JSON.parse(readFileSync(path, "utf8")) as { hooks: Record<string, { hooks: { command: string }[] }[]> }).hooks)
    .flatMap((groups) => groups.flatMap((g) => g.hooks.map((h) => h.command)));

it("started_with_a_temp_HOME_it_writes_the_hooks_of_its_checkout_into_HOME_claude_settings_then_serves", async () => {
  const e = startEntry();
  await e.running();
  const commands = commandsIn(join(e.home, ".claude", "settings.json"));
  expect(commands.filter((c) => c.includes(join(CHECKOUT, "hooks", "funtown-hook.ts"))).length).toBeGreaterThan(0);
  expect(commands.filter((c) => c.includes(join(CHECKOUT, "hooks", "funtown-hold.ts")))).toHaveLength(2);
  expect(errorLines(e.log)).toEqual([]);
}, 20_000);

it("with_CLAUDE_CONFIG_DIR_set_the_hooks_go_to_that_folders_settings_json", async () => {
  const config = join(realDir(), "config");
  const e = startEntry({ CLAUDE_CONFIG_DIR: config });
  await e.running();
  expect(commandsIn(join(config, "settings.json")).length).toBeGreaterThan(0);
  expect(existsSync(join(e.home, ".claude", "settings.json"))).toBe(false);
}, 20_000);

it("an_unreadable_settings_json_logs_one_server_hooks_line_and_the_server_still_serves", async () => {
  const config = join(realDir(), "config");
  mkdirSync(config, { recursive: true });
  writeFileSync(join(config, "settings.json"), "{ not json");
  const e = startEntry({ CLAUDE_CONFIG_DIR: config });
  await e.running();
  const lines = errorLines(e.log).filter((l) => l.step === "hooks");
  expect(lines).toEqual([expect.objectContaining({ source: "server" })]);
  expect(lines[0].message).toContain("SyntaxError");
  expect(readFileSync(join(config, "settings.json"), "utf8")).toBe("{ not json");
}, 20_000);
