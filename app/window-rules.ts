/** The address the app loads when `FUNTOWN_URL` is not set: the background server's. */
const DEFAULT_URL = "http://127.0.0.1:4777";

/**
 * The address of Funtown's server that the window loads: `FUNTOWN_URL`, else the default.
 * Takes the environment and gives the address as `http://127.0.0.1:<port>`. Throws a plain error naming the value
 * when it is not `http:` on host `127.0.0.1` with a port, so a wrong setting can never point the window elsewhere.
 */
export function serverUrlOf(env: Record<string, string | undefined>): string {
  const value = env.FUNTOWN_URL || DEFAULT_URL;
  let url: URL | undefined;
  try {
    url = new URL(value);
  } catch {
    // reported below, with every other bad value
  }
  if (!url || url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port) {
    throw new Error(`FUNTOWN_URL must be http://127.0.0.1:<port>, got ${value}`);
  }
  return url.origin;
}

/** What the window does with a URL it was asked to go to: stay on the page, hand it to the default browser, or refuse it. */
export type Navigation = "stay" | "browser" | "refuse";

/**
 * Decides what to do with `url` from the page: `"stay"` for the server's own origin (any path, query or hash),
 * `"browser"` for any other `http:` or `https:` address, `"refuse"` for everything else (`file:`, `javascript:`,
 * `data:`, `about:`, and text that is no URL). `server` is the address `serverUrlOf` gave.
 */
export function navigationOf(url: string, server: string): Navigation {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "refuse";
  }
  if (parsed.origin === new URL(server).origin) return "stay";
  return parsed.protocol === "http:" || parsed.protocol === "https:" ? "browser" : "refuse";
}
