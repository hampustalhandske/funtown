import { _electron as electron, expect, test, type ElectronApplication } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { E2E_FAKE_DIR, E2E_URL, FakeClaude, listed } from "../fake-claude.ts";
import { freePort } from "../ports.ts";
import { addProjectFolder, removeProjectFolder, town } from "./stream.ts";

const APP_DIR = join(import.meta.dirname, "..", "..", "app");

/** The Electron binary of the app's own `electron` package (its dependencies are installed by `npm test`). */
const electronPath: string = createRequire(join(APP_DIR, "package.json"))("electron");

let app: ElectronApplication | undefined;
let dataDir = "";

/**
 * What starts the app hidden: no window on screen, no Dock icon, no focus, and an app data folder of its own in the
 * run's temp folder, so it never shares the real app's data or its single-instance lock. `env` adds to or replaces the
 * defaults (the e2e server's address); `dir` is that folder, a new one unless given. It also becomes `dataDir`, which
 * `afterEach` deletes.
 */
function hiddenApp(env: Record<string, string>, dir = mkdtempSync(join(tmpdir(), "funtown-app-"))) {
  dataDir = dir;
  return {
    args: [APP_DIR, `--user-data-dir=${dir}`],
    env: { ...process.env, FUNTOWN_APP_HIDDEN: "1", FUNTOWN_URL: E2E_URL, ...env } as Record<string, string>,
  };
}

/** Starts the unpacked app hidden and drives it. */
async function launch(env: Record<string, string> = {}) {
  app = await electron.launch({ executablePath: electronPath, ...hiddenApp(env) });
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
  const { size, ...rest } = window;
  expect(rest).toEqual({
    sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, preload: null,
    visible: false, minimum: [800, 560],
  });
  // 1280 by 800, or as much as a smaller screen allows (macOS shrinks a window to the screen; CI's is 1024 by 768).
  expect(size[0]).toBeGreaterThanOrEqual(800);
  expect(size[0]).toBeLessThanOrEqual(1280);
  expect(size[1]).toBeGreaterThanOrEqual(560);
  expect(size[1]).toBeLessThanOrEqual(800);
});

/** Starts the app hidden as a plain process (no driver) with `env`; gives its exit code and stderr once it ends. `dir` is its app data folder. */
function runToEnd(env: Record<string, string>, dir?: string) {
  const { args, env: appEnv } = hiddenApp(env, dir);
  const child = spawn(electronPath, args, { env: appEnv, stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (chunk) => (stderr += chunk));
  return new Promise<{ code: number | null; stderr: string }>((done) => child.on("exit", (code) => done({ code, stderr })));
}

test("a second launch with the same app data quits at once, opens no page and leaves the first running", async () => {
  const port = await freePort();
  const town = await pageServer(port, "Town");
  try {
    const first = await launch({ FUNTOWN_URL: `http://127.0.0.1:${port}` });
    await first.firstWindow();
    // The first app's own stream asks again every 2 s, so only page loads are counted.
    const pageLoads = () => town.requests.filter((path) => path !== "/stream").length;
    await expect.poll(pageLoads).toBeGreaterThan(0);
    const before = pageLoads();
    const started = Date.now();
    const second = await runToEnd({ FUNTOWN_URL: `http://127.0.0.1:${port}` }, dataDir);
    expect(second.code).toBe(0);
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(pageLoads()).toBe(before); // the second app made no window and loaded nothing
    expect(await first.evaluate(({ app: electronApp }) => electronApp.isReady())).toBe(true);
    // the first app still has its one window, and the second launch showed nothing, because it is hidden
    expect(await windowState(first)).toEqual({ count: 1, destroyed: false, visible: false });
  } finally {
    await town.close();
  }
});

/** The first window's count and state in the main process. */
function windowState(electronApp: ElectronApplication) {
  return electronApp.evaluate(({ BrowserWindow }) => {
    const all = BrowserWindow.getAllWindows();
    return { count: all.length, destroyed: all[0]?.isDestroyed() ?? true, visible: all[0]?.isVisible() ?? false };
  });
}

test("closing the window hides it: the window stays, the app runs and the page stays connected", async () => {
  const electronApp = await launch();
  const page = await electronApp.firstWindow();
  await expect(page.locator('meta[name="funtown-token"]')).toHaveCount(1);

  // `close()` is what the red button and Cmd+W do. The window is never shown here, so it has no `hide` event to wait for;
  // this listener runs after the app's own `close` handler and says whether that one stopped the close, or the window
  // went on to `closed`.
  const first = await electronApp.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    const ended = new Promise<string>((done) => {
      win.once("close", (event) => done(event.defaultPrevented ? "kept" : "closing"));
      win.once("closed", () => done("closed"));
    });
    win.close();
    return ended;
  });
  expect(first).toBe("kept");

  expect(await windowState(electronApp)).toEqual({ count: 1, destroyed: false, visible: false });
  expect(await electronApp.evaluate(({ app: electronApp }) => electronApp.isReady())).toBe(true);
  expect(page.isClosed()).toBe(false);
  await expect(page.locator('meta[name="funtown-token"]')).toHaveCount(1);
  expect(page.url()).toBe(`${E2E_URL}/`);
});

test("in hidden mode neither the Dock's activate nor a second launch shows the window", async () => {
  const electronApp = await launch();
  await electronApp.firstWindow();
  await electronApp.evaluate(({ app: electronApp }) => {
    electronApp.emit("activate");
    electronApp.emit("second-instance", {}, [], "", {});
  });
  expect(await windowState(electronApp)).toEqual({ count: 1, destroyed: false, visible: false });
});

test("Cmd+Q quits: the app ends with exit code 0", async () => {
  const electronApp = await launch();
  await electronApp.firstWindow();
  const ended = new Promise<number | null>((done) => electronApp.process().on("exit", (code) => done(code)));
  await electronApp.evaluate(({ app: electronApp }) => electronApp.quit());
  expect(await ended).toBe(0);
});

test("an address that is not 127.0.0.1 stops the app with the reason on stderr", async () => {
  const { code, stderr } = await runToEnd({ FUNTOWN_URL: "http://example.com:4777" });
  expect(code).toBe(1);
  expect(stderr).toContain("http://example.com:4777");
});

/** A tiny server on `port` that answers every request with a page titled `title` and keeps the paths it was asked for. */
async function pageServer(port: number, title: string) {
  const requests: string[] = [];
  const server = createServer((req, res) => {
    requests.push(req.url ?? "");
    res.setHeader("content-type", "text/html");
    res.end(`<title>${title}</title><p>the town</p>`);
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

  const lateTown = await pageServer(port, "Late town");
  try {
    await expect.poll(() => page.url(), { timeout: 5_000 }).toBe(`${address}/`);
    expect(await page.title()).toBe("Late town");
  } finally {
    await lateTown.close();
  }
});

test("the waiting page fetches nothing from outside the app", async () => {
  const electronApp = await launch({ FUNTOWN_URL: `http://127.0.0.1:${await freePort()}` });
  const page = await electronApp.firstWindow();
  await expect(page.locator("pre code")).toHaveText("npm run install-server");

  // the page names no file but its own stylesheet and script, and both worked (the style is applied, the script wrote the address)
  const references = await page.evaluate(() => [...document.querySelectorAll("[src], [href]")].map((el) => (el as HTMLLinkElement).href || (el as HTMLScriptElement).src));
  expect(references.map((url) => url.replace(/^.*\/app\//, ""))).toEqual(["waiting.css", "waiting.js"]);
  expect(await page.evaluate(() => getComputedStyle(document.body).display)).toBe("flex");
  await expect(page.locator("#address")).toContainText(/^http:\/\/127\.0\.0\.1:\d+$/);

  // and the policy holds: a fetch from the page to a live server is refused before it leaves the page
  const otherPort = await freePort();
  const other = await pageServer(otherPort, "Other");
  try {
    expect(await page.evaluate((url) => fetch(url).then(() => true, () => false), `http://127.0.0.1:${otherPort}`)).toBe(false);
  } finally {
    await other.close();
  }
  expect(other.requests).toEqual([]);
});

test("a reload that fails brings the waiting page back", async () => {
  const port = await freePort();
  const town = await pageServer(port, "Town");
  const electronApp = await launch({ FUNTOWN_URL: `http://127.0.0.1:${port}` });
  const page = await electronApp.firstWindow();
  await expect.poll(() => page.title()).toBe("Town");

  await town.close();
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.reload());
  await expect(page.locator("pre code")).toHaveText("npm run install-server", { timeout: 10_000 });
});

/**
 * Replaces the app's `shell.openExternal`, which would open the user's real browser, with a recorder, and checks in the
 * main process that the `shell` the main file imports now holds the recorder (it calls nothing). The recorder keeps every
 * URL it was handed on the main process's `globalThis`. Call this before anything that could open a link.
 */
async function recordOpenedLinks(electronApp: ElectronApplication) {
  const replaced = await electronApp.evaluate(({ shell }) => {
    const opened: string[] = [];
    const recorder = async (url: string) => void opened.push(url);
    Object.assign(globalThis, { opened });
    shell.openExternal = recorder;
    return shell.openExternal === recorder;
  });
  expect(replaced).toBe(true);
  return {
    urls: () => electronApp.evaluate(() => (globalThis as unknown as { opened: string[] }).opened.slice()),
    windowCount: () => electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length),
  };
}

/**
 * Opens the town hidden with the recorder in place. The "outside" address is a server of the test on another port, so
 * no test ever reaches the network: to the window it is another origin, which is all the rule looks at.
 */
async function townWithRecorder() {
  const electronApp = await launch();
  const links = await recordOpenedLinks(electronApp);
  const page = await electronApp.firstWindow();
  await expect(page.locator('meta[name="funtown-token"]')).toHaveCount(1);
  const outsidePort = await freePort();
  const outside = await pageServer(outsidePort, "Outside");
  return { electronApp, page, links, outside, outsideUrl: `http://127.0.0.1:${outsidePort}/elsewhere` };
}

test("window.open makes no window: an outside address goes to the browser, the town's own path nowhere", async () => {
  const { page, links, outside, outsideUrl } = await townWithRecorder();
  try {
    expect(await page.evaluate((url) => window.open(url) === null, outsideUrl)).toBe(true);
    expect(await links.urls()).toEqual([outsideUrl]);

    expect(await page.evaluate(() => window.open("/work.html") === null)).toBe(true);
    expect(await links.urls()).toEqual([outsideUrl]);

    expect(await links.windowCount()).toBe(1);
    expect(outside.requests).toEqual([]);
  } finally {
    await outside.close();
  }
});

for (const target of [undefined, "_blank"]) {
  test(`a click on an outside link${target ? ` (target=${target})` : ""} goes to the browser and the window stays on the town`, async () => {
    const { page, links, outside, outsideUrl } = await townWithRecorder();
    try {
      await page.evaluate(([url, to]) => {
        const link = document.createElement("a");
        link.id = "outside-link";
        link.href = url;
        link.textContent = "outside";
        if (to) link.target = to;
        document.body.append(link);
      }, [outsideUrl, target] as const);
      await page.locator("#outside-link").evaluate((link: HTMLAnchorElement) => link.click());

      await expect.poll(() => links.urls()).toEqual([outsideUrl]);
      expect(page.url()).toBe(`${E2E_URL}/`);
      expect(await links.windowCount()).toBe(1);
      expect(outside.requests).toEqual([]);
    } finally {
      await outside.close();
    }
  });
}

test("will-navigate and will-redirect stop everything but the town's own address", async () => {
  const { electronApp, links, outside, outsideUrl } = await townWithRecorder();
  try {
    // Chromium itself blocks a page's link to file: and treats about: as its own, so neither reaches the window's
    // handlers by a click. The main process is asked directly instead: each event is a stand-in that notes `preventDefault`.
    const asked = (url: string) => electronApp.evaluate(({ BrowserWindow }, address) => {
      const contents = BrowserWindow.getAllWindows()[0].webContents;
      return ["will-navigate", "will-redirect"].map((name) => {
        let stopped = false;
        contents.emit(name, { preventDefault: () => (stopped = true) }, address);
        return stopped;
      });
    }, url);
    expect(await asked(`${E2E_URL}/work.html#x`)).toEqual([false, false]);
    expect(await asked("file:///etc/hosts")).toEqual([true, true]);
    expect(await asked("about:blank")).toEqual([true, true]);
    expect(await links.urls()).toEqual([]);
    expect(await asked(outsideUrl)).toEqual([true, true]);
    expect(await links.urls()).toEqual([outsideUrl, outsideUrl]);
  } finally {
    await outside.close();
  }
});

test("the town's link to the work view stays in the same window", async () => {
  const { page, links, outside } = await townWithRecorder();
  try {
    await page.getByRole("link", { name: "Work view" }).click();
    await expect.poll(() => page.url()).toContain("/work.html");
    expect(new URL(page.url()).origin).toBe(E2E_URL);
    expect(await links.urls()).toEqual([]);
    expect(await links.windowCount()).toBe(1);
  } finally {
    await outside.close();
  }
});

test("the window is named Funtown on every page, the work view included", async () => {
  const { electronApp, page, outside } = await townWithRecorder();
  try {
    const title = () => electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle());
    expect(await title()).toBe("Funtown");
    // Resolves once the work view's own title has arrived; the app's listener, added first, has run by then.
    const workTitle = electronApp.evaluate(({ BrowserWindow }) => new Promise<string>((done) => {
      const { webContents } = BrowserWindow.getAllWindows()[0];
      const seen = (_event: unknown, pageTitle: string) => {
        if (pageTitle === "Funtown") return;
        webContents.off("page-title-updated", seen);
        done(pageTitle);
      };
      webContents.on("page-title-updated", seen);
    }));
    await page.getByRole("link", { name: "Work view" }).click();
    expect(await workTitle).toBe("Funtown work"); // the page keeps its own title; only the window is named
    expect(await title()).toBe("Funtown");
  } finally {
    await outside.close();
  }
});

/** The menu bar icon's state, as hidden mode's stand-in on the main process's `globalThis` holds it. */
const iconOf = (electronApp: ElectronApplication) =>
  electronApp.evaluate(() => (globalThis as unknown as { funtownNative: { icon: string } }).funtownNative.icon);

test("in hidden mode a left click on the icon counts the window as in front and shows nothing", async () => {
  const electronApp = await launch();
  await electronApp.firstWindow();
  // The stand-in is all there is of the icon: no tray item exists, and its click is the act a left click does.
  const before = await electronApp.evaluate(() => {
    const native = (globalThis as unknown as { funtownNative: { inFront: boolean; click(): void } }).funtownNative;
    return { inFront: native.inFront, click: typeof native.click };
  });
  expect(before).toEqual({ inFront: false, click: "function" });

  const after = await electronApp.evaluate(() => {
    const native = (globalThis as unknown as { funtownNative: { inFront: boolean; click(): void } }).funtownNative;
    native.click();
    return native.inFront;
  });
  expect(after).toBe(true);
  expect(await windowState(electronApp)).toEqual({ count: 1, destroyed: false, visible: false });
});

test.describe("with the e2e server and its fake claude", () => {
  const fake = FakeClaude.at(E2E_FAKE_DIR);
  let cwd = "";

  test.beforeEach(async () => {
    cwd = realpathSync(mkdtempSync(join(tmpdir(), "funtown-e2e-app-")));
    fake.reset();
    await addProjectFolder(cwd);
  });
  test.afterEach(async () => {
    await removeProjectFolder(cwd);
  });

  test("the app reads the town itself: the icon is calm, then the ask mark while a permission is held", async () => {
    const electronApp = await launch();
    await expect.poll(() => iconOf(electronApp)).toBe("calm");

    const sid = "a1b2c3d4-0000-4000-8000-000000000000";
    fake.list([listed(sid, cwd, { name: "alpha" })]);
    // The hook's request, held by the server until it is answered or this test aborts it.
    const asked = new AbortController();
    fetch(`${E2E_URL}/hold`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        hook_event_name: "PermissionRequest", session_id: sid, cwd, tool_name: "Bash", tool_input: { command: "ls" },
        funtown: { tty: null, term_program: null, at: Date.now() },
      }),
      signal: asked.signal,
    }).catch(() => {});
    try {
      await expect.poll(() => iconOf(electronApp), { timeout: 10_000 }).toBe("ask");
    } finally {
      asked.abort();
    }
  });
});

test("the icon greys to fog within about 5 s of the app's server going away", async () => {
  const port = await freePort();
  // A server of the test's own: a calm town on its stream, a plain page for everything else.
  let streams = 0;
  const server = createServer((req, res) => {
    if (req.url !== "/stream") return void res.setHeader("content-type", "text/html").end("<title>Town</title>");
    streams++;
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`event: state\ndata: ${JSON.stringify({ ...town([]), started: 1, stats: { prs: {}, usage: {} } })}\n\n`);
  });
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
  const electronApp = await launch({ FUNTOWN_URL: `http://127.0.0.1:${port}` });
  await expect.poll(() => streams).toBeGreaterThan(0);
  await expect.poll(() => iconOf(electronApp)).toBe("calm");

  const closed = new Promise((done) => server.close(done));
  server.closeAllConnections();
  await closed;
  const stopped = Date.now();
  await expect.poll(() => iconOf(electronApp), { timeout: 6_000 }).toBe("fog");
  expect(Date.now() - stopped).toBeLessThan(5_500);
});
