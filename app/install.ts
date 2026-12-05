import { execFileSync } from "node:child_process";
import { accessSync, constants, existsSync, mkdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { bootout, bootstrap, isLoaded, LABEL, launchEnv, plistPath, plistText } from "./launch-agent.ts";

const usage = "usage: install.ts install|uninstall";
const action = process.argv[2];
if ((action !== "install" && action !== "uninstall") || process.argv.length > 3) fail(usage);

/** Prints `message` to stderr and exits 1. */
function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const checkout = resolve(import.meta.dirname, "..");
const home = homedir();
const plist = plistPath(home);

/** The main checkout when `checkout` is a linked git worktree; nothing for a main checkout. When git fails (missing, or no repo here) it warns why and gives nothing. */
function mainCheckout(): string | undefined {
  const git = (arg: string) => realpathSync(resolve(checkout, execFileSync("git", ["rev-parse", arg], { cwd: checkout, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim()));
  try {
    const common = git("--git-common-dir");
    return git("--git-dir") === common ? undefined : dirname(common);
  } catch (err) {
    const why = String((err as { stderr?: string }).stderr ?? "").trim().split("\n")[0] || (err as Error).message;
    console.warn(`Warning: can't tell whether this is a linked git worktree (${why}); installing anyway.`);
    return undefined;
  }
}

/** `name`'s path from `FUNTOWN_<NAME>` when set, else the first executable of that name on PATH, kept as found (not through symlinks). */
function find(name: "claude" | "gh"): string | undefined {
  const set = process.env[`FUNTOWN_${name.toUpperCase()}`];
  if (set) return set;
  for (const dir of (process.env.PATH ?? "").split(":").filter(Boolean)) {
    const path = resolve(dir, name);
    try {
      accessSync(path, constants.X_OK);
      if (statSync(path).isFile()) return path;
    } catch {
      // not here
    }
  }
  return undefined;
}

/** True when something accepts connections on the server's port. */
const portHeld = (port: number) =>
  new Promise<boolean>((done) => {
    const socket = connect({ host: "127.0.0.1", port, timeout: 1000 });
    socket.on("connect", () => { socket.destroy(); done(true); });
    socket.on("error", () => done(false));
    socket.on("timeout", () => { socket.destroy(); done(false); });
  });

async function install() {
  const main = mainCheckout();
  if (main) fail(`this is a linked git worktree (${checkout}); run npm run install-server in the main checkout, ${main}`);
  const claude = find("claude");
  if (!claude) fail("can't find claude on PATH (or FUNTOWN_CLAUDE): the background server couldn't list sessions without it, so nothing was installed");
  const gh = find("gh");
  const log = join(home, ".funtown", "server.log");
  const env = launchEnv({ ...process.env, FUNTOWN_CLAUDE: claude, FUNTOWN_GH: gh });

  mkdirSync(dirname(plist), { recursive: true });
  mkdirSync(dirname(log), { recursive: true });
  writeFileSync(plist, plistText({ node: process.execPath, checkout, env, log }));
  console.log(`Wrote ${plist}\n  node: ${process.execPath}\n  claude: ${claude}\n  gh: ${gh ?? "not found"}\n  checkout: ${checkout}\n  log: ${log}`);
  if (!gh) console.warn("Warning: can't find gh on PATH (or FUNTOWN_GH): pull requests won't show.");

  await bootout();
  const port = Number(process.env.FUNTOWN_PORT ?? 4777);
  if (await portHeld(port)) {
    console.log(`Another server holds port ${port} (an npm start?), so the background server isn't started: it starts when that server stops.`);
    return;
  }
  bootstrap(plist);
  console.log(`Started the background server (launchctl print gui/${process.getuid!()}/${LABEL} shows it).`);
}

async function uninstall() {
  if (!existsSync(plist) && !isLoaded()) {
    console.log("No background server is installed.");
    return;
  }
  await bootout();
  rmSync(plist, { force: true });
  console.log(`Stopped the background server and removed ${plist}. The hooks, ~/.funtown and the log are left alone (npm run uninstall-hooks removes the hooks).`);
}

(action === "install" ? install() : uninstall()).catch((e: Error) => fail(e.message));
