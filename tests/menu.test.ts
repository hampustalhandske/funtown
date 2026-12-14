import { describe, expect, test } from "vitest";
import { menuOf, type MenuLine } from "../app/menu.ts";
import { house, lead, needs, parcel, town } from "./town/fixtures.ts";

const NOW = 1_000_000;

/** The label of each line, a separator as "-". */
const labels = (lines: MenuLine[]) => lines.map((l) => (l.kind === "separator" ? "-" : l.label));

/** The menu of `t` under a server that is there, at `NOW`, with no login line and a free summon key unless `over` says otherwise. */
const menu = (t = town([]), over: Partial<Parameters<typeof menuOf>[0]> = {}) =>
  menuOf({ town: t, lostAt: null, now: NOW, login: null, summonTaken: false, ...over });

const TAIL = ["-", "Open the work view", "-", "Quit Funtown (the server keeps running)"];

describe("menuOf", () => {
  test("a_calm_town_gives_open_funtown_then_nothing_needs_you_then_the_work_view_and_quit_between_separators", () => {
    const lines = menu();
    expect(labels(lines)).toEqual(["Open Funtown", "-", "Nothing needs you", ...TAIL]);
    expect(lines.map((l) => [l.kind, l.enabled])).toEqual([
      ["open", true], ["separator", false], ["text", false], ["separator", false], ["work", true], ["separator", false], ["quit", true],
    ]);
    expect(lines[0].accelerator).toBe("Control+Alt+F");
    expect(lines.at(-1)?.accelerator).toBe("Command+Q");
  });

  test("loud_entries_come_head_first_in_words_for_an_ask_a_stuck_character_and_a_burning_house", () => {
    const t = town([
      house("harbour", [lead("a", needs("permission", 50, { name: "fix-keys" }))]),
      house("ledger", [lead("b", needs("stuck", 20, { name: "builder", reason: "loop: Bash" }))]),
      house("atlas", [], { parcels: [parcel(48, { checks: "red", redAt: 1 })], parcelsAt: NOW }),
    ]);
    const lines = menu(t);
    expect(labels(lines)).toEqual(["Open Funtown", "-", "fix-keys asks in harbour", "builder is stuck in ledger", "atlas is burning: #48 checks failed", ...TAIL]);
    expect(lines.slice(2, 5).map((l) => [l.kind, l.enabled, l.kind === "entry" && l.key])).toEqual([
      ["entry", true, "a/a"], ["entry", true, "b/b"], ["entry", true, "/work/atlas#48"],
    ]);
  });

  test("quiet_entries_are_not_listed_and_the_menu_says_nothing_needs_you", () => {
    const t = town([house("alpha", [lead("r", needs("turn ended", 1))], { parcels: [parcel(3)], parcelsAt: NOW })]);
    expect(labels(menu(t))).toEqual(["Open Funtown", "-", "Nothing needs you", ...TAIL]);
  });

  test("a_terminal_only_ask_has_no_line_and_a_terminal_only_stuck_one_has_its_stuck_line", () => {
    // Catches a marked ask listed as loud, and a marked stuck one that went quiet with it.
    const asking = house("harbour", [lead("a", { ...needs("permission", 50, { name: "fix-keys" }), terminalOnly: true }, [])]);
    expect(labels(menu(town([asking])))).toEqual(["Open Funtown", "-", "Nothing needs you", ...TAIL]);
    const stuck = house("ledger", [lead("b", { ...needs("stuck", 20, { name: "builder", reason: "loop: Bash" }), terminalOnly: true })]);
    expect(labels(menu(town([asking, stuck])))).toEqual(["Open Funtown", "-", "builder is stuck in ledger", ...TAIL]);
  });

  test("eleven_loud_entries_give_ten_lines_and_a_disabled_and_1_more", () => {
    const leads = Array.from({ length: 11 }, (_, i) => lead(`l${i}`, needs("permission", i + 1, { name: `n${i}` })));
    const lines = menu(town([house("alpha", leads)]));
    const loud = lines.filter((l) => l.kind === "entry");
    expect(loud.map((l) => l.label)).toEqual(Array.from({ length: 10 }, (_, i) => `n${i} asks in alpha`));
    const more = lines.find((l) => l.label === "and 1 more");
    expect(more).toMatchObject({ kind: "text", enabled: false });
    expect(lines.indexOf(more!)).toBe(lines.indexOf(loud[9]) + 1);
  });

  test("ten_loud_entries_have_no_and_more_line", () => {
    const leads = Array.from({ length: 10 }, (_, i) => lead(`l${i}`, needs("permission", i + 1)));
    expect(menu(town([house("alpha", leads)])).some((l) => /^and \d+ more$/.test(l.label))).toBe(false);
  });

  test("a_lost_server_gives_one_disabled_line_with_the_local_time_and_no_entries", () => {
    const at = new Date(2026, 0, 5, 14, 2).getTime();
    const t = town([house("alpha", [lead("a", needs("permission", 5))])]);
    const lines = menu(t, { lostAt: at });
    expect(labels(lines)).toEqual(["Open Funtown", "-", "Can't see: lost the server at 14:02", ...TAIL]);
    expect(lines[2]).toMatchObject({ kind: "text", enabled: false });
  });

  test("the_summon_keys_taken_line_follows_the_entries_disabled", () => {
    const lines = menu(town([]), { summonTaken: true });
    expect(labels(lines)).toEqual(["Open Funtown", "-", "Nothing needs you", "Ctrl+Option+F is taken: the summon key is off", ...TAIL]);
    expect(lines[3]).toMatchObject({ kind: "text", enabled: false });
  });

  test("start_at_login_is_only_there_when_given_and_is_checked_as_given", () => {
    expect(menu().some((l) => l.kind === "login")).toBe(false);
    for (const on of [true, false]) {
      const lines = menu(town([]), { login: on });
      expect(labels(lines)).toEqual(["Open Funtown", "-", "Nothing needs you", "-", "Open the work view", "Start at login", "-", "Quit Funtown (the server keeps running)"]);
      expect(lines.find((l) => l.kind === "login")).toMatchObject({ enabled: true, checked: on });
    }
  });
});
