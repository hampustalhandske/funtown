import { expect, it } from "vitest";
import { leadSettings } from "../server/agents.ts";
import { shellQuote } from "../server/shell-quote.ts";
import { STATUS_LINE_SCRIPT, wordsOf } from "./lead-settings.ts";

it("the_status_line_command_quotes_the_script_path_so_a_space_a_quote_or_shell_code_in_it_stays_in_one_word", async () => {
  // Breaks if the path is put into the command unquoted or quoted for one case only: a shell would split it or run part of it.
  expect(leadSettings([]).statusLine.command).toBe(`node ${shellQuote(STATUS_LINE_SCRIPT)}`);
  for (const path of ["/my repo/hooks/funtown-status-line.ts", "/it's/hooks/x.ts", "/a$(touch pwned);b/x.ts", '/q"d/`x`/x.ts']) {
    expect(await wordsOf(`node ${shellQuote(path)}`)).toEqual([path]);
  }
});

it("a_leads_status_line_runs_every_30_s_so_it_posts_new_numbers_while_the_lead_only_waits_on_its_agents", () => {
  // Breaks if the timer is left out: Claude Code then runs a lead's status line only after its own requests, silent for minutes while its agents work.
  expect(leadSettings([]).statusLine.refreshInterval).toBe(30);
});
