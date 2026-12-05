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
