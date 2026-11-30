import { expect, it } from "vitest";
import { leadSettings } from "../server/agents.ts";
import { wordsOf } from "./lead-settings.ts";

it("the_status_line_command_keeps_a_script_path_with_a_space_a_quote_or_shell_code_as_one_word", async () => {
  // Breaks if the path is put into the command unquoted or quoted for one case only: a shell would split it or run part of it.
  for (const path of ["/my repo/hooks/funtown-status-line.ts", "/it's/hooks/x.ts", "/a$(touch pwned);b/x.ts", '/q"d/`x`/x.ts']) {
    const { statusLine } = leadSettings([], path);
    expect(statusLine.type).toBe("command");
    expect(await wordsOf(statusLine.command)).toEqual([path]);
  }
});

it("the_lead_settings_keep_the_worktree_off_beside_the_status_line", () => {
  // Breaks if adding the status line drops `bgIsolation: "none"`, which would put every lead in its own worktree.
  expect(leadSettings([], "/x/s.ts").worktree).toEqual({ bgIsolation: "none" });
});
