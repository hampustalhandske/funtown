import { expect, it } from "vitest";
import { LABEL, launchEnv, missingNodeLine, plistPath, plistText, readPlist } from "../app/launch-agent.ts";

const base = { node: "/opt/node/bin/node", checkout: "/Users/x/funtown", env: { PATH: "/usr/local/bin:/usr/bin" }, log: "/Users/x/.funtown/server.log" };

it("the_plist_lives_under_the_given_home_in_launch_agents_named_by_the_label", () => {
  expect(LABEL).toBe("local.funtown.server");
  expect(plistPath("/Users/x")).toBe("/Users/x/Library/LaunchAgents/local.funtown.server.plist");
});

it("the_plist_names_the_node_the_entry_the_checkout_and_every_launchd_setting_the_spec_lists", () => {
  const text = plistText(base);
  expect(text).toContain("<key>Label</key>\n  <string>local.funtown.server</string>");
  expect(text).toContain(
    "<key>ProgramArguments</key>\n  <array>\n    <string>/opt/node/bin/node</string>\n    <string>/Users/x/funtown/app/background.ts</string>\n  </array>",
  );
  expect(text).toContain("<key>WorkingDirectory</key>\n  <string>/Users/x/funtown</string>");
  expect(text).toContain("<key>KeepAlive</key>\n  <dict>\n    <key>SuccessfulExit</key>\n    <false/>\n  </dict>");
  expect(text).toContain("<key>RunAtLoad</key>\n  <true/>");
  expect(text).toContain("<key>StandardOutPath</key>\n  <string>/Users/x/.funtown/server.log</string>");
  expect(text).toContain("<key>StandardErrorPath</key>\n  <string>/Users/x/.funtown/server.log</string>");
  expect(text).toContain("<key>ExitTimeOut</key>\n  <integer>30</integer>");
  expect(text).toContain("<key>AbandonProcessGroup</key>\n  <true/>");
  expect(text).toContain("<key>ProcessType</key>\n  <string>Interactive</string>");
  expect(text).toContain("<key>EnvironmentVariables</key>\n  <dict>\n    <key>PATH</key>\n    <string>/usr/local/bin:/usr/bin</string>\n  </dict>");
});

it("a_path_with_ampersand_less_than_and_quotes_survives_writing_and_reading_the_plist", () => {
  const odd = { ...base, node: `/o&pt/<n>/"node"'s/bin/node`, checkout: `/Users/x/fun&town<"1">` };
  const text = plistText(odd);
  expect(text).not.toContain("<n>");
  expect(text).toContain("/o&amp;pt/&lt;n&gt;/");
  expect(readPlist(text)).toEqual({ node: odd.node, checkout: odd.checkout });
});

it("reading_a_plist_that_is_not_ours_or_not_a_plist_gives_nothing", () => {
  const other = plistText(base).replace(LABEL, "com.example.other");
  expect(readPlist(other)).toBeUndefined();
  expect(readPlist("")).toBeUndefined();
  expect(readPlist("<plist><dict><key>Label</key><string>local.funtown.server</string></dict></plist>")).toBeUndefined();
});

it("the_environment_keeps_only_the_listed_variables_in_the_listed_order", () => {
  const env = launchEnv({
    FUNTOWN_PORT: "1", FUNTOWN_LOG: "/tmp/x", HOME: "/h", SECRET: "s", TMPDIR: "/t",
    FUNTOWN_GH: "/bin/gh", FUNTOWN_CLAUDE: "/bin/claude", PATH: "/a:/b", LANG: "en_US.UTF-8",
    LC_ALL: "C", LC_CTYPE: "UTF-8", CLAUDE_CONFIG_DIR: "/cfg", FUNTOWN_STATUSLINE: "mine --x",
  });
  expect(Object.entries(env)).toEqual([
    ["FUNTOWN_CLAUDE", "/bin/claude"], ["FUNTOWN_GH", "/bin/gh"], ["PATH", "/a:/b"], ["LANG", "en_US.UTF-8"],
    ["LC_ALL", "C"], ["LC_CTYPE", "UTF-8"], ["CLAUDE_CONFIG_DIR", "/cfg"], ["FUNTOWN_STATUSLINE", "mine --x"],
  ]);
});

it("variables_the_shell_never_set_are_left_out", () => {
  expect(launchEnv({ FUNTOWN_CLAUDE: "/bin/claude", PATH: "/a" })).toEqual({ FUNTOWN_CLAUDE: "/bin/claude", PATH: "/a" });
});

it("path_entries_inside_a_node_modules_folder_are_dropped_and_lookalikes_kept", () => {
  const { PATH } = launchEnv({ PATH: "/c/node_modules/.bin:/usr/bin:/c/web/node_modules/.bin:/my_node_modules/bin:/bin" });
  expect(PATH).toBe("/usr/bin:/my_node_modules/bin:/bin");
});

it("the_fix_line_names_the_gone_node_and_the_command_in_the_checkout", () => {
  expect(missingNodeLine("/old/node", "/Users/x/funtown")).toBe(
    "the background server can't start: its Node (/old/node) is gone; run npm run install-server in /Users/x/funtown",
  );
});
