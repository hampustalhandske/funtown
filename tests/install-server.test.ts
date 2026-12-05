import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { readPlist } from "../app/launch-agent.ts";
import { FakeLaunchctl } from "./fake-launchctl.ts";
import { fakeClaude, realDir, refusedUrl } from "./helpers.ts";

const APP = join(import.meta.dirname, "../app");
const LABEL = "local.funtown.server";
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd, stdio: "ignore" });

const listeners: Server[] = [];
afterEach(() => {
  for (const s of listeners.splice(0)) s.close();
});

/**
 * A temp home, a temp git repo holding a copy of `app/` (so the install runs from a main checkout
 * wherever this test runs), a fake `claude` and `gh` on PATH, and the fake `launchctl`.
 * `run` spawns the install command from the repo, or from a linked worktree of it.
 */
async function setup({ claude = true, gh = true } = {}) {
  const home = join(realDir(), "home");
  mkdirSync(home);
  const repo = realDir();
  cpSync(APP, join(repo, "app"), { recursive: true });
  git(repo, "init", "-q");
  git(repo, "add", "app");
  git(repo, "commit", "-q", "-m", "app");
  const bin = realDir();
  const links = { claude: join(bin, "claude"), gh: join(bin, "gh") };
  if (claude) symlinkSync(fakeClaude().path, links.claude);
  if (gh) symlinkSync(fakeClaude().path, links.gh);
  const launchctl = FakeLaunchctl.create();
  const port = Number(new URL(await refusedUrl()).port);
  const env: NodeJS.ProcessEnv = {
    ...process.env, HOME: home, PATH: `${bin}:/usr/bin:/bin`, FUNTOWN_LAUNCHCTL: launchctl.path, FUNTOWN_PORT: String(port),
    FUNTOWN_LOG: "/nowhere/log", FUNTOWN_CLAUDE: undefined, FUNTOWN_GH: undefined, CLAUDE_CONFIG_DIR: undefined, FUNTOWN_STATUSLINE: undefined,
  };
  const plist = join(home, "Library", "LaunchAgents", `${LABEL}.plist`);
  const run = (command: "install" | "uninstall", over: NodeJS.ProcessEnv = {}, from = repo) =>
    new Promise<{ status: number | null; out: string; err: string }>((done) => {
      const child = spawn(process.execPath, [join(from, "app", "install.ts"), command], { env: { ...env, ...over } });
      let out = "";
      let err = "";
      child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (err += d));
      child.on("close", (status) => done({ status, out, err }));
    });
  return { home, repo, links, launchctl, port, env, plist, run };
}

const uid = process.getuid!();

it("install_writes_the_plist_with_the_found_claude_and_gh_kept_as_symlinks_and_none_of_the_shells_port_or_log", async () => {
  const s = await setup();
  const r = await s.run("install");
  expect(r.status, r.err).toBe(0);
  const text = readFileSync(s.plist, "utf8");
  expect(readPlist(text)).toEqual({ node: process.execPath, checkout: s.repo });
  expect(text).toContain(`<key>FUNTOWN_CLAUDE</key>\n    <string>${s.links.claude}</string>`);
  expect(text).toContain(`<key>FUNTOWN_GH</key>\n    <string>${s.links.gh}</string>`);
  expect(text).not.toContain("FUNTOWN_PORT");
  expect(text).not.toContain("FUNTOWN_LOG");
  expect(text).toContain(`<key>StandardOutPath</key>\n  <string>${join(s.home, ".funtown", "server.log")}</string>`);
  expect(r.out).toContain(s.plist);
  expect(r.out).toContain(join(s.home, ".funtown", "server.log"));
  expect(s.launchctl.calls().map((c) => c.argv).filter((a) => a[0] !== "print")).toEqual([["bootstrap", `gui/${uid}`, s.plist]]);
}, 20_000);

it("a_set_funtown_claude_wins_over_the_one_on_path", async () => {
  const s = await setup();
  const mine = fakeClaude().path;
  expect((await s.run("install", { FUNTOWN_CLAUDE: mine })).status).toBe(0);
  expect(readFileSync(s.plist, "utf8")).toContain(`<key>FUNTOWN_CLAUDE</key>\n    <string>${mine}</string>`);
}, 20_000);

it("install_over_a_loaded_job_boots_it_out_and_bootstraps_only_after_it_is_gone", async () => {
  const s = await setup();
  s.launchctl.loaded(true).delayBootout(1500);
  const r = await s.run("install");
  expect(r.status, r.err).toBe(0);
  expect(s.launchctl.changes()).toEqual(["bootout", "bootstrap"]);
  const bootstrap = s.launchctl.calls().find((c) => c.argv[0] === "bootstrap")!;
  expect(bootstrap.loaded).toBe(false);
  expect(s.launchctl.calls().find((c) => c.argv[0] === "bootout")!.argv[1]).toBe(`gui/${uid}/${LABEL}`);
  expect(s.launchctl.isLoaded()).toBe(true);
}, 20_000);

it("install_while_another_server_holds_the_port_writes_the_plist_and_does_not_start_it", async () => {
  const s = await setup();
  const holder = createServer();
  listeners.push(holder);
  await new Promise<void>((r) => holder.listen(s.port, "127.0.0.1", r));
  const r = await s.run("install");
  expect(r.status, r.err).toBe(0);
  expect(existsSync(s.plist)).toBe(true);
  expect(s.launchctl.changes()).toEqual([]);
  expect(r.out).toContain("starts when that server stops");
}, 20_000);

it("install_without_claude_stops_with_a_message_and_writes_nothing", async () => {
  const s = await setup({ claude: false });
  const r = await s.run("install");
  expect(r.status).toBe(1);
  expect(r.err).toContain("claude");
  expect(existsSync(s.plist)).toBe(false);
  expect(s.launchctl.calls()).toEqual([]);
}, 20_000);

it("install_without_gh_installs_and_warns_that_pull_requests_wont_show", async () => {
  const s = await setup({ gh: false });
  const r = await s.run("install");
  expect(r.status, r.err).toBe(0);
  expect(r.err).toContain("gh");
  expect(readFileSync(s.plist, "utf8")).not.toContain("FUNTOWN_GH");
  expect(s.launchctl.changes()).toEqual(["bootstrap"]);
}, 20_000);

it("install_in_a_linked_worktree_names_the_main_checkout_and_writes_and_calls_nothing", async () => {
  const s = await setup();
  const worktree = join(realDir(), "wt");
  git(s.repo, "worktree", "add", "-q", worktree);
  const r = await s.run("install", {}, worktree);
  expect(r.status).toBe(1);
  expect(r.err).toContain(s.repo);
  expect(existsSync(s.plist)).toBe(false);
  expect(s.launchctl.calls()).toEqual([]);
}, 20_000);

it("install_where_git_cant_tell_warns_with_git_s_reason_and_installs_anyway", async () => {
  const s = await setup();
  // A copy of app/ in a folder that is no git repo.
  const loose = realDir();
  cpSync(APP, join(loose, "app"), { recursive: true });
  const r = await s.run("install", {}, loose);
  expect(r.status, r.err).toBe(0);
  expect(r.err).toContain("can't tell whether this is a linked git worktree");
  expect(r.err).toContain("not a git repository");
  expect(existsSync(s.plist)).toBe(true);
}, 20_000);

it("install_never_reaches_the_real_launchctl_under_vitest", async () => {
  const s = await setup();
  const r = await s.run("install", { FUNTOWN_LAUNCHCTL: undefined });
  expect(r.status).toBe(1);
  expect(r.err).toContain("FUNTOWN_LAUNCHCTL");
}, 20_000);

it("uninstall_boots_out_a_loaded_job_removes_the_plist_and_leaves_settings_and_funtown_alone", async () => {
  const s = await setup();
  expect((await s.run("install")).status).toBe(0);
  const settings = join(s.home, ".claude", "settings.json");
  mkdirSync(join(s.home, ".claude"), { recursive: true });
  writeFileSync(settings, '{"hooks":{}}');
  writeFileSync(join(s.home, ".funtown", "errors.log"), "a line\n");
  s.launchctl.delayBootout(500);
  const r = await s.run("uninstall");
  expect(r.status, r.err).toBe(0);
  expect(s.launchctl.changes()).toEqual(["bootstrap", "bootout"]);
  expect(s.launchctl.isLoaded()).toBe(false);
  expect(existsSync(s.plist)).toBe(false);
  expect(readFileSync(settings, "utf8")).toBe('{"hooks":{}}');
  expect(readFileSync(join(s.home, ".funtown", "errors.log"), "utf8")).toBe("a line\n");
}, 20_000);

it("uninstall_with_nothing_installed_says_so_exits_0_and_changes_nothing", async () => {
  const s = await setup();
  const r = await s.run("uninstall");
  expect(r.status, r.err).toBe(0);
  expect(r.out).toContain("No background server is installed");
  expect(s.launchctl.changes()).toEqual([]);
}, 20_000);
