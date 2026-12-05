import { _electron as electron, expect, test, type ElectronApplication } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { E2E_URL } from "../fake-claude.ts";

const APP_DIR = join(import.meta.dirname, "..", "..", "app");

/** The Electron binary of the app's own `electron` package (its dependencies are installed by `npm test`). */
const electronPath: string = createRequire(join(APP_DIR, "package.json"))("electron");

let app: ElectronApplication | undefined;
let dataDir = "";

/**
 * Starts the unpacked app hidden: no window on screen, no Dock icon, no focus, and an app data folder of its own in the
 * run's temp folder, so it never shares the real app's data or its single-instance lock.
 */
async function launch(env: Record<string, string> = {}) {
  dataDir = mkdtempSync(join(tmpdir(), "funtown-app-"));
  app = await electron.launch({
    executablePath: electronPath,
    args: [APP_DIR, `--user-data-dir=${dataDir}`],
    env: { ...process.env, FUNTOWN_APP_HIDDEN: "1", FUNTOWN_URL: E2E_URL, ...env } as Record<string, string>,
  });
  return app;
}

test.afterEach(async () => {
  await app?.close().catch(() => {});
  app = undefined;
  if (dataDir) rmSync(dataDir, { recursive: true, force: true });
});

test("the hidden window shows the town, with Node off in the page", async () => {
  const electronApp = await launch();
  const page = await electronApp.firstWindow();

  // the page the server sends always carries its token
  await expect(page.locator('meta[name="funtown-token"]')).toHaveCount(1);
  expect(page.url()).toBe(`${E2E_URL}/`);
  expect(await page.title()).toBe("Funtown");

  expect(await page.evaluate(() => [typeof require, typeof process])).toEqual(["undefined", "undefined"]);

  const window = await electronApp.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    // Electron has it at run time but not in its type file.
    const prefs = (win.webContents as unknown as { getLastWebPreferences(): Record<string, unknown> }).getLastWebPreferences();
    return {
      sandbox: prefs.sandbox, contextIsolation: prefs.contextIsolation, nodeIntegration: prefs.nodeIntegration,
      webSecurity: prefs.webSecurity, preload: prefs.preload ?? null, visible: win.isVisible(), size: win.getSize(), minimum: win.getMinimumSize(),
    };
  });
  expect(window).toEqual({
    sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, preload: null,
    visible: false, size: [1280, 800], minimum: [800, 560],
  });
});

/** Starts the app as a plain process (no driver) against the app data folder `dir`; gives its exit code and stderr once it ends. */
function runToEnd(dir: string, env: Record<string, string>) {
  const child = spawn(electronPath, [APP_DIR, `--user-data-dir=${dir}`], {
    env: { ...process.env, FUNTOWN_APP_HIDDEN: "1", FUNTOWN_URL: E2E_URL, ...env }, stdio: ["ignore", "ignore", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (chunk) => (stderr += chunk));
  return new Promise<{ code: number | null; stderr: string }>((done) => child.on("exit", (code) => done({ code, stderr })));
}

test("a second launch with the same app data quits at once and leaves the first running", async () => {
  const first = await launch();
  await first.firstWindow();
  const second = await runToEnd(dataDir, {});
  expect(second.code).toBe(0);
  expect(await first.evaluate(({ app: electronApp }) => electronApp.isReady())).toBe(true);
});

test("an address that is not 127.0.0.1 stops the app with the reason on stderr", async () => {
  dataDir = mkdtempSync(join(tmpdir(), "funtown-app-"));
  const { code, stderr } = await runToEnd(dataDir, { FUNTOWN_URL: "http://example.com:4777" });
  expect(code).toBe(1);
  expect(stderr).toContain("http://example.com:4777");
});

/** A port nothing listens on now: listens on port 0, reads the port the system gave and closes again. */
async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((done) => probe.listen(0, "127.0.0.1", done));
  const { port } = probe.address() as AddressInfo;
  await new Promise((done) => probe.close(done));
  return port;
}

/** A tiny server on `port` that answers every request with a page titled "Late town" and keeps the paths it was asked for. */
async function lateServer(port: number) {
  const requests: string[] = [];
  const server = createServer((req, res) => {
    requests.push(req.url ?? "");
    res.setHeader("content-type", "text/html");
    res.end("<title>Late town</title><p>the town</p>");
  });
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
  return { requests, close: () => new Promise((done) => server.close(done)) };
}

test("with no server the window shows the waiting page, and the town once a server answers", async () => {
  const port = await freePort();
  const address = `http://127.0.0.1:${port}`;
  const electronApp = await launch({ FUNTOWN_URL: address });
  const page = await electronApp.firstWindow();

  await expect(page.locator("body")).toContainText("isn't answering", { timeout: 10_000 });
  await expect(page.locator("body")).toContainText(address);
  await expect(page.locator("pre code")).toHaveText("npm run install-server");
  await expect(page.locator("body")).toContainText("every 2 seconds");

  const server = await lateServer(port);
  try {
    await expect.poll(() => page.url(), { timeout: 5_000 }).toBe(`${address}/`);
    expect(await page.title()).toBe("Late town");
  } finally {
    await server.close();
  }
});

test("the waiting page fetches nothing from outside the app", async () => {
  const electronApp = await launch({ FUNTOWN_URL: `http://127.0.0.1:${await freePort()}` });
  const page = await electronApp.firstWindow();
  await expect(page.locator("pre code")).toHaveText("npm run install-server");

  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
  expect(csp).toBe("default-src 'none'; style-src 'self'; script-src 'self'");

  // the page names no file but its own stylesheet and script, and both worked (the style is applied, the script wrote the address)
  const references = await page.evaluate(() => [...document.querySelectorAll("[src], [href]")].map((el) => (el as HTMLLinkElement).href || (el as HTMLScriptElement).src));
  expect(references.map((url) => url.replace(/^.*\/app\//, ""))).toEqual(["waiting.css", "waiting.js"]);
  expect(await page.evaluate(() => getComputedStyle(document.body).display)).toBe("flex");
  await expect(page.locator("#address")).toContainText(/^http:\/\/127\.0\.0\.1:\d+$/);

  // and the policy holds: a fetch from the page to a live server is refused before it leaves the page
  const otherPort = await freePort();
  const other = await lateServer(otherPort);
  try {
    expect(await page.evaluate((url) => fetch(url).then(() => true, () => false), `http://127.0.0.1:${otherPort}`)).toBe(false);
  } finally {
    await other.close();
  }
  expect(other.requests).toEqual([]);
});

test("a reload that fails brings the waiting page back", async () => {
  const port = await freePort();
  const server = await lateServer(port);
  const electronApp = await launch({ FUNTOWN_URL: `http://127.0.0.1:${port}` });
  const page = await electronApp.firstWindow();
  await expect.poll(() => page.title()).toBe("Late town");

  await server.close();
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.reload());
  await expect(page.locator("pre code")).toHaveText("npm run install-server", { timeout: 10_000 });
});
