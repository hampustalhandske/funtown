import { app, BrowserWindow, shell } from "electron";
import { join } from "node:path";
import { navigationOf, serverUrlOf } from "./window-rules.ts";

/**
 * The Funtown window: one plain window that loads the town from the server at `FUNTOWN_URL` (default
 * http://127.0.0.1:4777). It is only a window; the server runs on its own. Electron runs this file as it is, types
 * and all. When the server doesn't answer, the window shows the app's own waiting page (`waiting.html`) and tries the
 * server again every 2 seconds until it answers. The window stays on Funtown's own page: a link to another address
 * opens in the default browser, and no new window is ever made. Closing the window (the red button, Cmd+W) hides it;
 * Cmd+Q quits; the Dock icon and a second launch bring it back. `FUNTOWN_APP_HIDDEN=1` (the tests) keeps the window hidden and the app out of the Dock.
 */

const hidden = process.env.FUNTOWN_APP_HIDDEN === "1";

let serverUrl: string;
try {
  serverUrl = serverUrlOf(process.env);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}

// An accessory app has no Dock icon and never takes focus, so a test run never interrupts the user.
if (hidden) app.setActivationPolicy("accessory");

// A second launch quits at once; the first app's `second-instance` event (below) brings its window forward.
if (!app.requestSingleInstanceLock()) app.quit();

/** The one window, once it is open. It lives as long as the app does: closing it only hides it. */
let mainWindow: BrowserWindow | undefined;

/** True once the app is quitting (Cmd+Q, `app.quit()`): from then on a window may really close. */
let quitting = false;
app.on("before-quit", () => (quitting = true));

/** Brings the window forward. Hidden mode (the tests) never shows it, whatever asks. */
function showWindow() {
  if (hidden || !mainWindow) return;
  mainWindow.show();
  mainWindow.focus();
}

/** How long the waiting page waits between two tries of the server, in milliseconds. */
const RETRY_MS = 2000;

/** The waiting page's own file, which is told the address it waits for. */
const WAITING_PAGE = join(import.meta.dirname, "waiting.html");

/** Opens the one window: Node off, context isolation, the sandbox and web security on, no preload. */
function openWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 560,
    center: true,
    show: false,
    backgroundColor: "#efe6d6",
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true },
  });

  // The window shows only Funtown's own page. A link elsewhere goes to the default browser, anything else is refused,
  // and a new window is never opened: `navigationOf` decides, for a click, a script's `window.open` and a redirect alike.
  const hand = (url: string) => {
    const where = navigationOf(url, serverUrl);
    if (where === "browser") void shell.openExternal(url).catch(() => {});
    return where;
  };
  const guard = (event: Electron.Event, url: string) => {
    if (hand(url) !== "stay") event.preventDefault();
  };
  win.webContents.on("will-navigate", (event, url) => guard(event, url));
  win.webContents.on("will-redirect", (event, url) => guard(event, url));
  win.webContents.setWindowOpenHandler(({ url }) => {
    hand(url);
    return { action: "deny" };
  });

  const loadTown = () => win.loadURL(serverUrl).catch(() => {}); // a failed load is handled by `did-fail-load` below

  // Any answer at all, whatever its status, means the server is up: then the town loads. One try runs at a time.
  let retrying = false;
  async function retryUntilAnswered() {
    if (retrying) return;
    retrying = true;
    while (!win.isDestroyed()) {
      await new Promise((done) => setTimeout(done, RETRY_MS));
      if (win.isDestroyed()) break;
      const answered = await fetch(serverUrl, { signal: AbortSignal.timeout(RETRY_MS) }).then(() => true, () => false);
      if (answered) {
        retrying = false;
        void loadTown();
        return;
      }
    }
    retrying = false;
  }

  // The town failed to load (an aborted navigation, -3, is no failure): show the waiting page and wait for the server.
  win.webContents.on("did-fail-load", (_event, errorCode, _description, failedUrl, isMainFrame) => {
    if (!isMainFrame || errorCode === -3 || !failedUrl.startsWith(serverUrl)) return;
    void win.loadFile(WAITING_PAGE, { query: { url: serverUrl } }).catch(() => {});
    void retryUntilAnswered();
  });

  // The red button and Cmd+W close the window; it hides instead, so the page keeps its state.
  win.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    win.hide();
  });

  mainWindow = win;
  void loadTown();
  if (!hidden) win.show();
}

// The Dock icon is clicked, or a second launch is made: the window comes forward. Closing the last window quits
// nothing (no `window-all-closed` handler: only Cmd+Q ends the app).
app.on("activate", showWindow);
app.on("second-instance", showWindow);

void app.whenReady().then(openWindow);
