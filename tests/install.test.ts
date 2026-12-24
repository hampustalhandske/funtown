import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { copyFromCheckout, realDir, refusedUrl } from "./helpers.ts";

const INSTALL = resolve(import.meta.dirname, "../hooks/install.ts");
const LETTER = resolve(import.meta.dirname, "../hooks/letter.md");
const EVENTS = [
  "SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse",
  "PermissionRequest", "Notification", "Stop", "SubagentStart", "SubagentStop", "StopFailure",
];

const mine = { matcher: "Bash", hooks: [{ type: "command", command: "echo mine-pre", timeout: 9 }] };
const mine2 = { hooks: [{ type: "command", command: "echo mine-stop" }] };
const original = {
  model: "demo-model",
  permissions: { allow: ["Read"] },
  hooks: {
    PreToolUse: [mine],
    Stop: [mine2],
    PreCompact: [{ hooks: [{ type: "command", command: "echo compact" }] }],
  },
};

function setup(start: unknown = original) {
  const dir = mkdtempSync(join(tmpdir(), "funtown-settings-"));
  const path = join(dir, "settings.json");
  const state = join(dir, "installed.json");
  writeFileSync(path, JSON.stringify(start, null, 2));
  let stderr = "";
  const run = (cmd: "install" | "uninstall") => {
    const r = spawnSync("node", [INSTALL, cmd, "--settings", path], {
      encoding: "utf8",
      env: { ...process.env, FUNTOWN_STATE: state },
    });
    expect(r.status, r.stderr).toBe(0);
    stderr = r.stderr;
    return JSON.parse(readFileSync(path, "utf8"));
  };
  const record = () => JSON.parse(readFileSync(state, "utf8"))[path];
  return { run, record, path, state, stderr: () => stderr };
}

const funtownEntries = (list: unknown[]) => list.filter((e) => JSON.stringify(e).includes("funtown-hook.ts"));

it("install_adds_one_2s_command_hook_per_event_and_keeps_every_other_entry_in_place", () => {
  const after = setup().run("install");
  expect(after.model).toBe(original.model);
  expect(after.permissions).toEqual(original.permissions);
  for (const name of EVENTS) {
    const ours = funtownEntries(after.hooks[name]) as { hooks: { type: string; timeout: number }[] }[];
    expect(ours, name).toHaveLength(1);
    expect(ours[0].hooks[0]).toMatchObject({ type: "command", timeout: 2 });
  }
  expect(after.hooks.PreToolUse[0]).toEqual(mine);
  expect(after.hooks.Stop[0]).toEqual(mine2);
  expect(after.hooks.PreCompact).toEqual(original.hooks.PreCompact);
});

it("install_marks_every_funtown_hook_async_so_it_never_holds_up_claude", () => {
  const after = setup().run("install");
  for (const name of EVENTS) {
    const ours = funtownEntries(after.hooks[name]) as { hooks: { async?: boolean }[] }[];
    expect(ours[0].hooks[0].async, name).toBe(true);
  }
});

it("install_twice_does_not_duplicate_entries", () => {
  const s = setup();
  s.run("install");
  const again = s.run("install");
  for (const name of EVENTS) expect(funtownEntries(again.hooks[name]), name).toHaveLength(1);
});

it("uninstall_after_install_restores_the_original_settings_exactly", () => {
  const s = setup();
  s.run("install");
  expect(s.run("uninstall")).toEqual(original);
});

it("install_twice_then_uninstall_still_restores_the_original_settings", () => {
  const s = setup();
  s.run("install");
  s.run("install");
  expect(s.run("uninstall")).toEqual(original);
});

it("uninstall_keeps_the_users_own_empty_event_list", () => {
  const start = { hooks: { Stop: [] as unknown[], PreCompact: [mine2] } };
  const s = setup(start);
  s.run("install");
  expect(s.run("uninstall")).toEqual(start);
});

it("uninstall_keeps_the_users_own_empty_hooks_object", () => {
  const start = { model: "demo-model", hooks: {} };
  const s = setup(start);
  s.run("install");
  expect(s.run("uninstall")).toEqual(start);
});

it("uninstall_strips_a_session_end_entry_an_earlier_install_left", () => {
  const old = { hooks: [{ type: "command", command: "node /x/hooks/funtown-hook.ts", timeout: 2 }] };
  const theirs = { hooks: [{ type: "command", command: "echo mine-end" }] };
  const s = setup({ hooks: { SessionEnd: [theirs, old] } });
  const after = s.run("uninstall");
  expect(after.hooks.SessionEnd).toEqual([theirs]);
});

it("a_misspelled_settings_flag_exits_non_zero_and_writes_no_file", () => {
  const root = mkdtempSync(join(tmpdir(), "funtown-args-"));
  const home = join(root, "home");
  const target = join(root, "settings.json");
  mkdirSync(home);
  const r = spawnSync("node", [INSTALL, "install", "--setings", target], {
    encoding: "utf8",
    env: { ...process.env, HOME: home, USERPROFILE: home, FUNTOWN_STATE: join(root, "installed.json") },
  });
  expect(r.status).not.toBe(0);
  expect(readdirSync(root).sort()).toEqual(["home"]);
  expect(readdirSync(home)).toEqual([]);
  rmSync(root, { recursive: true, force: true });
});

it("install_adds_the_one_hold_entry_without_async_with_a_24h_timeout_and_no_pretooluse_hold_and_uninstall_leaves_none", () => {
  // Breaks if the hold hook comes back to PreToolUse (it would block a dialog before it shows) or its cap stays at 2 h.
  const s = setup();
  const after = s.run("install");
  const holds = (name: string) =>
    (after.hooks[name] as { matcher?: string; hooks: { type: string; command: string; timeout: number; async?: boolean }[] }[]).filter(
      (e) => JSON.stringify(e).includes("funtown-hold.ts"),
    );
  const [perm, ...permMore] = holds("PermissionRequest");
  expect(permMore).toEqual([]);
  expect(perm.matcher).toBeUndefined();
  expect(perm.hooks).toHaveLength(1);
  expect(perm.hooks[0]).toMatchObject({ type: "command", timeout: 86400 });
  expect(perm.hooks[0].command).toMatch(/^node '.*\/hooks\/funtown-hold\.ts'$/);
  expect(perm.hooks[0].async).toBeUndefined();
  expect(holds("PreToolUse")).toEqual([]);

  s.run("install");
  expect(JSON.stringify(s.run("uninstall"))).not.toContain("funtown-hold");
});

it("reinstalling_over_an_old_install_strips_its_pretooluse_hold_group_and_keeps_the_users_own", () => {
  // The old install put the hold hook on PreToolUse for questions and plans, with a 2 h cap.
  const old = { type: "command", command: "node '/old/checkout/hooks/funtown-hold.ts'", timeout: 7200 };
  const s = setup({
    hooks: {
      PreToolUse: [mine, { matcher: "AskUserQuestion|ExitPlanMode", hooks: [old] }],
      PermissionRequest: [{ hooks: [old] }],
    },
  });
  const after = s.run("install");
  expect(after.hooks.PreToolUse[0]).toEqual(mine);
  expect(JSON.stringify(after.hooks.PreToolUse)).not.toContain("funtown-hold");
  expect(JSON.stringify(after.hooks.PermissionRequest).match(/funtown-hold/g)).toHaveLength(1);
  expect(JSON.stringify(after.hooks.PermissionRequest)).toContain("86400");
  expect(JSON.stringify(after.hooks.PermissionRequest)).not.toContain("/old/checkout");
});

it("install_without_settings_flag_writes_into_CLAUDE_CONFIG_DIR_when_it_is_set", () => {
  // Catches hooks landing in ~/.claude/settings.json, which a Claude Code using CLAUDE_CONFIG_DIR never reads.
  const dir = mkdtempSync(join(tmpdir(), "funtown-config-"));
  const r = spawnSync("node", [INSTALL, "install"], {
    encoding: "utf8",
    env: { ...process.env, CLAUDE_CONFIG_DIR: dir, FUNTOWN_STATE: join(dir, "installed.json") },
  });
  expect(r.status, r.stderr).toBe(0);
  const after = JSON.parse(readFileSync(join(dir, "settings.json"), "utf8"));
  for (const name of EVENTS) expect(funtownEntries(after.hooks[name]), name).toHaveLength(1);
  rmSync(dir, { recursive: true });
});

type Entry = { matcher?: string; hooks: { type: string; command: string; async?: boolean }[] };
/** The installed SessionStart entries whose command names `file` (`letter.md` or `ask.md`). */
const sessionStartEntries = (s: { hooks?: Record<string, Entry[]> }, file: string) =>
  (s.hooks?.SessionStart ?? []).filter((e) => e.hooks.some((h) => h.command.includes(file)));
const letterEntries = (s: { hooks?: Record<string, Entry[]> }) => sessionStartEntries(s, "letter.md");

/**
 * What the installed SessionStart command for `file` prints, run the way Claude runs it, in a fresh HOME that
 * holds `.funtown/<file>` with `override` when one is given.
 */
function printedBy(file: string, override?: string): string {
  const home = mkdtempSync(join(tmpdir(), "funtown-home-"));
  try {
    if (override !== undefined) {
      mkdirSync(join(home, ".funtown"));
      writeFileSync(join(home, ".funtown", file), override);
    }
    const [entry] = sessionStartEntries(setup({}).run("install"), file);
    const r = spawnSync("sh", ["-c", entry.hooks[0].command], { encoding: "utf8", env: { ...process.env, HOME: home }, cwd: home });
    expect(r.status, r.stderr).toBe(0);
    return r.stdout;
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

it("install_adds_one_sync_session_start_letter_entry_for_startup_resume_clear_compact_and_uninstall_removes_it", () => {
  const s = setup({});
  s.run("install");
  const ours = letterEntries(s.run("install"));
  expect(ours).toHaveLength(1);
  expect(ours[0].matcher).toBe("startup|resume|clear|compact");
  expect(ours[0].hooks).toHaveLength(1);
  expect(ours[0].hooks[0].type).toBe("command");
  expect(ours[0].hooks[0].async).toBeUndefined();
  expect(letterEntries(s.run("uninstall"))).toEqual([]);
});

const printed = (override?: string) => printedBy("letter.md", override);
const ASK = resolve(import.meta.dirname, "../hooks/ask.md");

it("install_adds_one_sync_session_start_ask_entry_for_startup_resume_clear_compact_and_uninstall_removes_it", () => {
  const s = setup({});
  const ours = sessionStartEntries(s.run("install"), "ask.md");
  expect(ours).toHaveLength(1);
  expect(ours[0].matcher).toBe("startup|resume|clear|compact");
  expect(ours[0].hooks).toHaveLength(1);
  expect(ours[0].hooks[0].type).toBe("command");
  expect(ours[0].hooks[0].async).toBeUndefined();
  expect(sessionStartEntries(s.run("uninstall"), "ask.md")).toEqual([]);
});

it("the_ask_command_prints_the_repo_ask_text_when_the_user_has_no_override", () => {
  expect(printedBy("ask.md")).toBe(readFileSync(ASK, "utf8"));
});

it("the_ask_command_prints_the_users_override_instead_of_the_repo_ask_text", () => {
  expect(printedBy("ask.md", "My own ask.\n")).toBe("My own ask.\n");
});

it("an_empty_ask_override_is_the_off_switch_and_prints_nothing", () => {
  expect(printedBy("ask.md", "")).toBe("");
});

it("an_empty_ask_override_leaves_the_letter_printing_as_before", () => {
  const home = mkdtempSync(join(tmpdir(), "funtown-home-"));
  try {
    mkdirSync(join(home, ".funtown"));
    writeFileSync(join(home, ".funtown", "ask.md"), "");
    const s = setup({});
    for (const file of ["letter.md", "ask.md"]) {
      expect(sessionStartEntries(s.run("install"), file), file).toHaveLength(1);
    }
    const [entry] = letterEntries(s.run("install"));
    const r = spawnSync("sh", ["-c", entry.hooks[0].command], { encoding: "utf8", env: { ...process.env, HOME: home }, cwd: home });
    expect(r.stdout).toBe(readFileSync(LETTER, "utf8"));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

it("the_ask_text_repo_file_is_not_empty_and_fits_session_start_contexts_10000_character_cap", () => {
  const text = readFileSync(ASK, "utf8");
  expect(text.trim().length).toBeGreaterThan(0);
  expect(text.length).toBeLessThan(10_000);
});

it("the_letter_command_prints_the_repo_file_when_the_user_has_no_override", () => {
  expect(printed()).toBe(readFileSync(LETTER, "utf8"));
});

it("the_letter_command_prints_the_users_override_instead_of_the_repo_file", () => {
  expect(printed("My own shape.\n")).toBe("My own shape.\n");
});

it("an_empty_override_is_the_off_switch_and_prints_nothing", () => {
  expect(printed("")).toBe("");
});

it("the_repo_letter_file_exists_is_not_empty_and_fits_session_start_contexts_10000_character_cap", () => {
  const text = readFileSync(LETTER, "utf8");
  expect(text.trim().length).toBeGreaterThan(0);
  expect(text.length).toBeLessThan(10_000);
});

it("hooks_installed_from_a_checkout_whose_path_holds_shell_characters_still_run", async () => {
  // `$`, `"`, a backtick and `'` in the path: each breaks a command that quotes the path wrongly.
  const repo = join(realDir(), `it's a $repo "with" \`ticks\``);
  for (const part of ["app", "hooks", "server", "package.json"]) copyFromCheckout(part, repo);
  const dir = realDir();
  const settings = join(dir, "settings.json");
  const env = { ...process.env, HOME: join(dir, "home"), FUNTOWN_STATE: join(dir, "installed.json"), FUNTOWN_LOG: join(dir, "errors.log") };
  mkdirSync(env.HOME);
  const r = spawnSync(process.execPath, [join(repo, "hooks", "install.ts"), "install", "--settings", settings], { encoding: "utf8", env });
  expect(r.status, r.stderr).toBe(0);
  const hooks = JSON.parse(readFileSync(settings, "utf8")).hooks as Record<string, Entry[]>;
  const command = (event: string, marker: string) =>
    hooks[event].flatMap((e) => e.hooks).find((h) => h.command.includes(marker))!.command;

  // Run the way Claude runs them: through a shell. Funtown isn't running, so each hook exits 0 and prints nothing.
  const url = await refusedUrl();
  const sh = (cmd: string, input = "") => spawnSync("sh", ["-c", cmd], { encoding: "utf8", env: { ...env, FUNTOWN_URL: url }, input, cwd: dir });
  const event = JSON.stringify({ hook_event_name: "Stop", session_id: "abc123", cwd: "/work/demo-app" });
  for (const [name, marker] of [["Stop", "funtown-hook.ts"], ["PermissionRequest", "funtown-hold.ts"]]) {
    const ran = sh(command(name, marker), event);
    expect({ status: ran.status, stdout: ran.stdout, stderr: ran.stderr }, marker).toEqual({ status: 0, stdout: "", stderr: "" });
  }
  const letter = sh(command("SessionStart", "letter.md"));
  expect(letter.status, letter.stderr).toBe(0);
  expect(letter.stdout).toBe(readFileSync(join(repo, "hooks", "letter.md"), "utf8"));
});

// The status line: install wraps the user's own in Funtown's script, uninstall puts it back.
const MARK = "# funtown-status-line";
const own = { type: "command", command: "echo mine", padding: 2, refreshInterval: 7, other: { a: [1] } };
const statusLineOf = (after: { statusLine?: { command: string } }) => after.statusLine as { command: string } & Record<string, unknown>;

it("install_records_the_whole_status_line_wraps_its_command_in_a_marked_sh_line_and_keeps_its_other_fields", () => {
  const s = setup({ ...original, statusLine: own });
  const wrapped = statusLineOf(s.run("install"));
  expect(s.record().statusLine).toEqual(own);
  expect(wrapped).toMatchObject({ type: "command", padding: 2, refreshInterval: 7, other: { a: [1] } });
  expect(wrapped.command).toMatch(/funtown-status-line\.ts' \/bin\/sh -c 'echo mine'/);
  expect(wrapped.command.trimEnd().endsWith(MARK)).toBe(true);
});

it("install_without_a_status_line_writes_one_that_runs_the_script_alone_and_uninstall_deletes_it", () => {
  const s = setup(original);
  const wrapped = statusLineOf(s.run("install"));
  expect(s.record().statusLine).toBeNull();
  expect(wrapped.type).toBe("command");
  expect(wrapped.command).toMatch(/funtown-status-line\.ts'/);
  expect(wrapped.command).not.toContain("/bin/sh -c");
  expect(wrapped.command.trimEnd().endsWith(MARK)).toBe(true);
  expect(wrapped.refreshInterval).toBe(30);
  expect(s.run("uninstall")).toEqual(original);
});

it.each([
  ["none", undefined, 30],
  ["a_longer_one", 60, 30],
  ["a_shorter_one", 7, 7],
  ["one_that_is_not_positive", -1, 30],
])("install_runs_the_wrapped_status_line_every_30_s_or_more_often_when_the_users_own_has_%s_and_uninstall_restores_theirs", (_name, theirs, wanted) => {
  // Breaks if the wrapper doesn't refresh on a timer (a lead waiting on its agents would post nothing for minutes), slows a user's faster timer, or leaves the timer behind on uninstall.
  const mine: Record<string, unknown> = { ...own, refreshInterval: theirs };
  if (theirs === undefined) delete mine.refreshInterval;
  const s = setup({ ...original, statusLine: mine });
  expect(statusLineOf(s.run("install")).refreshInterval).toBe(wanted);
  expect(s.record().statusLine).toEqual(mine);
  expect(s.run("uninstall")).toEqual({ ...original, statusLine: mine });
});

it("install_twice_wraps_the_status_line_once", () => {
  const s = setup({ ...original, statusLine: own });
  const first = s.run("install");
  const record = s.record();
  expect(s.run("install")).toEqual(first);
  expect(s.record()).toEqual(record);
  expect(record.statusLine).toEqual(own);
});

it("a_hand_edited_status_line_is_rewrapped_as_the_new_original_and_is_what_uninstall_restores", () => {
  const s = setup({ ...original, statusLine: own });
  const wrapped = statusLineOf(s.run("install"));
  const edited = { type: "command", command: "echo edited", padding: 0 };
  writeFileSync(s.path, JSON.stringify({ ...original, statusLine: edited }));
  const again = statusLineOf(s.run("install"));
  expect(again.command).toContain("/bin/sh -c 'echo edited'");
  expect(again.command).not.toContain("echo mine");
  expect(again.command).not.toContain(wrapped.command);
  expect(s.record().statusLine).toEqual(edited);
  expect(s.run("uninstall")).toEqual({ ...original, statusLine: edited });
});

it("uninstall_leaves_a_hand_edited_status_line_alone_and_drops_the_record", () => {
  const s = setup({ ...original, statusLine: own });
  s.run("install");
  const edited = { type: "command", command: "echo edited later" };
  writeFileSync(s.path, JSON.stringify({ ...original, statusLine: edited }));
  expect(s.run("uninstall")).toEqual({ ...original, statusLine: edited });
  expect(s.record()).toBeUndefined();
});

it("uninstall_restores_the_original_status_line_exactly", () => {
  const s = setup({ ...original, statusLine: own });
  s.run("install");
  expect(s.run("uninstall")).toEqual({ ...original, statusLine: own });
});

it.each(["install", "uninstall"] as const)("%s_with_a_wrapped_status_line_and_no_record_leaves_it_and_says_so_on_stderr", (action) => {
  const s = setup({ ...original, statusLine: own });
  const wrapped = s.run("install").statusLine;
  rmSync(s.state);
  const after = s.run(action);
  expect(after.statusLine).toEqual(wrapped);
  expect(s.stderr()).toMatch(/status line.*Funtown's wrapper.*no record.*not refreshed every 30 s.*set it by hand/s);
  expect(s.stderr().trim().split("\n")).toHaveLength(1);
});

it("a_wrapped_status_line_with_its_record_prints_nothing_on_stderr", () => {
  const s = setup({ ...original, statusLine: own });
  s.run("install");
  s.run("install");
  expect(s.stderr()).toBe("");
  s.run("uninstall");
  expect(s.stderr()).toBe("");
});

/** A copy of this checkout's hooks under a path with spaces, quotes and `$`, the settings it installed there and the env to run them in. */
async function wrappedIn(statusLine: unknown) {
  const repo = join(realDir(), `it's a $repo "with" \`ticks\``);
  for (const part of ["app", "hooks", "server", "package.json"]) copyFromCheckout(part, repo);
  const dir = realDir();
  const settings = join(dir, "settings.json");
  writeFileSync(settings, JSON.stringify(statusLine === undefined ? {} : { statusLine }));
  // Every file the script writes or posts to is in the temp folder, and the server it posts to isn't running.
  const env = {
    ...process.env, HOME: dir, FUNTOWN_STATE: join(dir, "installed.json"), FUNTOWN_LOG: join(dir, "errors.log"),
    FUNTOWN_POSTED: join(dir, "posted.json"), FUNTOWN_URL: await refusedUrl(),
  };
  const r = spawnSync(process.execPath, [join(repo, "hooks", "install.ts"), "install", "--settings", settings], { encoding: "utf8", env });
  expect(r.status, r.stderr).toBe(0);
  const command = JSON.parse(readFileSync(settings, "utf8")).statusLine.command as string;
  /** Runs the installed command the way Claude Code does, through `/bin/sh`, with the session's JSON on stdin. */
  const run = (extra: Record<string, string> = {}) =>
    spawnSync("/bin/sh", ["-c", command], { encoding: "utf8", env: { ...env, ...extra }, cwd: dir, input: JSON.stringify({ session_id: "s1", prompt_cache: { requests: 1 } }) });
  return { run, repo, posted: join(dir, "posted.json") };
}

it("the_installed_status_line_from_a_path_with_shell_characters_prints_the_users_output_and_exit_code_through_the_script", async () => {
  const w = await wrappedIn({ type: "command", command: "printf 'it'\\''s $HOME;'; exit 3" });
  const r = w.run();
  expect({ out: r.stdout, code: r.status, err: r.stderr }).toEqual({ out: "it's $HOME;", code: 3, err: "" });
  expect(existsSync(w.posted)).toBe(true); // the script ran: it kept this session's count
});

it("the_installed_status_line_prints_the_users_output_alone_when_node_is_off_the_path", async () => {
  const w = await wrappedIn({ type: "command", command: "echo mine; exit 4" });
  const r = w.run({ PATH: mkdtempSync(join(tmpdir(), "funtown-nopath-")) });
  expect({ out: r.stdout, code: r.status }).toEqual({ out: "mine\n", code: 4 });
  expect(existsSync(w.posted)).toBe(false);
});

it("the_installed_status_line_prints_the_users_output_alone_when_the_script_is_gone", async () => {
  const w = await wrappedIn({ type: "command", command: "echo mine; exit 4" });
  rmSync(join(w.repo, "hooks", "funtown-status-line.ts"));
  const r = w.run();
  expect({ out: r.stdout, code: r.status }).toEqual({ out: "mine\n", code: 4 });
  expect(existsSync(w.posted)).toBe(false);
});

it("with_no_user_command_the_installed_status_line_prints_nothing_and_exits_0_with_the_script_there_or_not", async () => {
  const w = await wrappedIn(undefined);
  const r = w.run();
  expect({ out: r.stdout, code: r.status, err: r.stderr }).toEqual({ out: "", code: 0, err: "" });
  expect(existsSync(w.posted)).toBe(true);
  expect(w.run({ PATH: mkdtempSync(join(tmpdir(), "funtown-nopath-")) })).toMatchObject({ stdout: "", status: 0 });
  rmSync(join(w.repo, "hooks", "funtown-status-line.ts"));
  expect(w.run()).toMatchObject({ stdout: "", status: 0 });
});
