import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { join, resolve } from "node:path";
import { afterEach, expect, it } from "vitest";
import { missingNodeLine, plistPath, plistText } from "../app/launch-agent.ts";
import { FakeLaunchctl } from "./fake-launchctl.ts";
import { commandsIn, crashArgs, mainEnv, realDir, startMain, until } from "./helpers.ts";

const CHECKOUT = resolve(import.meta.dirname, "..");
const TAKE_OVER = join(CHECKOUT, "app/take-over.ts");
/** Where the background server's plist says it lives: not this checkout. */
const MAIN_CHECKOUT = "/funtown-test-main-checkout";

const blockers: Server[] = [];
afterEach(() => {
  for (const b of blockers.splice(0)) b.close();
});

/**
 * Runs `node [--import ...] app/take-over.ts` as `npm start` does, with a temp HOME, a fake
 * `launchctl` and port 0. `plist` writes the background server's plist into that HOME, naming
 * `node`; `writePlist()` writes it later, as an install does while this runs; `loaded` says whether the fake has the job
 * loaded; `delay` is how long a bootout leaves it loaded; `nodeArgs` and `extra` go to Node and its env.
 */
function start({ plist = true, node = process.execPath, loaded = true, delay = 0, nodeArgs = [], extra = {} }: {
  plist?: boolean; node?: string; loaded?: boolean; delay?: number; nodeArgs?: string[]; extra?: NodeJS.ProcessEnv;
} = {}) {
  const m = mainEnv();
  const launchctl = FakeLaunchctl.create().loaded(loaded).delayBootout(delay);
  const file = plistPath(m.home);
  const writePlist = () => {
    mkdirSync(join(m.home, "Library", "LaunchAgents"), { recursive: true });
    writeFileSync(file, plistText({ node, checkout: MAIN_CHECKOUT, env: {}, log: join(m.dir, "server.log") }));
  };
  if (plist) writePlist();
  const env = { ...m.env, FUNTOWN_LAUNCHCTL: launchctl.path, CLAUDE_CONFIG_DIR: undefined, ...extra };
  return { ...m, launchctl, plist: file, writePlist, ...startMain(TAKE_OVER, env, { nodeArgs, cwd: realDir() }) };
}

/** The port of a listener this test started, to hold another server's port. */
async function takenPort(): Promise<number> {
  const blocker = createServer();
  blockers.push(blocker);
  await new Promise<void>((r) => blocker.listen(0, "127.0.0.1", r));
  return (blocker.address() as { port: number }).port;
}

it("with_the_job_loaded_it_boots_it_out_before_serving_names_the_command_and_checkout_and_hooks_this_checkout", async () => {
  const t = start();
  await t.running();
  // The job was already gone when the server said it was running.
  expect(t.launchctl.changes()).toEqual(["bootout"]);
  expect(t.launchctl.isLoaded()).toBe(false);
  const line = t.output().split("\n").find((l) => l.includes("npm run install-server"));
  expect(line).toContain(MAIN_CHECKOUT);
  const commands = commandsIn(join(t.home, ".claude", "settings.json"));
  expect(commands.filter((c) => c.includes(join(CHECKOUT, "hooks", "funtown-hook.ts"))).length).toBeGreaterThan(0);
  t.child.kill("SIGTERM");
  await t.exited;
}, 20_000);

it("it_waits_for_a_slow_bootout_before_it_serves", async () => {
  const t = start({ delay: 1500 });
  await t.running();
  expect(t.launchctl.isLoaded()).toBe(false);
  t.child.kill("SIGTERM");
  await t.exited;
}, 20_000);

it.each(["SIGINT", "SIGTERM", "SIGHUP"] as const)("after_%s_it_exits_0_and_bootstraps_once_after_the_server_closed", async (signal) => {
  const t = start();
  await t.running();
  expect(existsSync(t.run)).toBe(true);
  t.child.kill(signal);
  expect((await t.exited).code).toBe(0);
  expect(existsSync(t.run)).toBe(false);
  expect(t.launchctl.changes()).toEqual(["bootout", "bootstrap"]);
  expect(t.launchctl.isLoaded()).toBe(true);
}, 20_000);

it("after_a_crash_after_start_it_exits_1_and_bootstraps_once", async () => {
  const t = start({ nodeArgs: crashArgs(realDir()) });
  expect((await t.exited).code).toBe(1);
  expect(t.launchctl.changes()).toEqual(["bootout", "bootstrap"]);
}, 20_000);

it("after_sigkill_nothing_hands_back_and_the_job_stays_unloaded", async () => {
  const t = start();
  await t.running();
  t.child.kill("SIGKILL");
  await t.exited;
  expect(t.launchctl.changes()).toEqual(["bootout"]);
  expect(t.launchctl.isLoaded()).toBe(false);
}, 20_000);

it("a_failed_bootstrap_prints_launchctls_message_and_keeps_the_exit_code", async () => {
  const t = start();
  await t.running();
  t.launchctl.failBootstrap();
  t.child.kill("SIGTERM");
  expect((await t.exited).code).toBe(0);
  expect(t.output()).toContain("launchctl bootstrap failed: Bootstrap failed: 5");
}, 20_000);

it("with_no_plist_it_never_calls_launchctl_and_serves_and_stops_as_before", async () => {
  const t = start({ plist: false, loaded: false });
  await t.running();
  expect(commandsIn(join(t.home, ".claude", "settings.json")).length).toBeGreaterThan(0);
  t.child.kill("SIGTERM");
  expect((await t.exited).code).toBe(0);
  expect(t.launchctl.calls()).toEqual([]);
}, 20_000);

it("with_the_job_not_loaded_and_the_port_taken_the_start_fails_and_nothing_hands_back", async () => {
  const t = start({ loaded: false, extra: { FUNTOWN_PORT: String(await takenPort()) } });
  expect((await t.exited).code).toBe(1);
  expect(t.launchctl.changes()).toEqual([]);
}, 20_000);

it("with_the_job_loaded_and_the_port_taken_the_start_fails_and_the_job_it_stopped_is_handed_back", async () => {
  const t = start({ extra: { FUNTOWN_PORT: String(await takenPort()) } });
  expect((await t.exited).code).toBe(1);
  expect(t.launchctl.changes()).toEqual(["bootout", "bootstrap"]);
}, 20_000);

it("when_the_plists_node_is_gone_it_prints_the_fix_line_instead_of_bootstrapping", async () => {
  const node = join(realDir(), "gone", "node");
  const t = start({ node });
  await t.running();
  t.child.kill("SIGTERM");
  expect((await t.exited).code).toBe(0);
  expect(t.launchctl.changes()).toEqual(["bootout"]);
  expect(t.output()).toContain(missingNodeLine(node, MAIN_CHECKOUT));
}, 20_000);

it("a_plist_installed_while_it_runs_is_bootstrapped_when_it_exits", async () => {
  const t = start({ plist: false, loaded: false });
  await t.running();
  t.writePlist();
  t.child.kill("SIGTERM");
  expect((await t.exited).code).toBe(0);
  expect(t.launchctl.changes()).toEqual(["bootstrap"]);
  expect(t.launchctl.isLoaded()).toBe(true);
}, 20_000);

it("a_plist_installed_while_it_runs_with_its_node_gone_prints_the_fix_line_instead", async () => {
  const node = join(realDir(), "gone", "node");
  const t = start({ plist: false, loaded: false, node });
  await t.running();
  t.writePlist();
  t.child.kill("SIGTERM");
  await t.exited;
  expect(t.launchctl.changes()).toEqual([]);
  expect(t.output()).toContain(missingNodeLine(node, MAIN_CHECKOUT));
}, 20_000);

it.each([["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]] as const)(
  "%s_during_a_slow_bootout_still_ends_in_one_bootstrap_once_the_job_is_gone",
  async (signal, code) => {
    const t = start({ delay: 1500 });
    // The recovery line comes before the stop starts.
    await until(() => t.output().includes("npm run install-server"), 10_000);
    t.child.kill(signal);
    expect((await t.exited).code).toBe(code);
    expect(t.launchctl.changes()).toEqual(["bootout", "bootstrap"]);
    expect(t.launchctl.isLoaded()).toBe(true);
  },
  20_000,
);

it("the_recovery_line_is_printed_when_a_plist_exists_even_with_the_job_not_loaded", async () => {
  const t = start({ loaded: false });
  await t.running();
  expect(t.output()).toContain(`npm run install-server in ${MAIN_CHECKOUT}`);
  t.child.kill("SIGTERM");
  await t.exited;
}, 20_000);

it("an_unreadable_plist_is_named_and_npm_start_still_serves_and_stops_cleanly", async () => {
  const t = start({ plist: false });
  // A folder where the plist should be: reading it fails with EISDIR, at start and at exit.
  mkdirSync(t.plist, { recursive: true });
  await t.running();
  t.child.kill("SIGTERM");
  expect((await t.exited).code).toBe(0);
  expect(t.output()).toContain("EISDIR");
  expect(t.output()).not.toContain("crash");
  expect(t.launchctl.changes()).toEqual([]);
}, 20_000);
