/**
 * What both hooks add to `funtown`: `terminal_only: true` when the session's environment has `FUNTOWN_TERMINAL_ONLY` set to
 * exactly `1`, else nothing. The server marks the session by it (CLAUDE.md, Terminal-only).
 */
export const terminalOnly = (): { terminal_only?: true } => (process.env.FUNTOWN_TERMINAL_ONLY === "1" ? { terminal_only: true } : {});
