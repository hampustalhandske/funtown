import { app, BrowserWindow, nativeImage, shell, Tray } from "electron";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { iconStateOf, type IconState } from "./loud.ts";
import { watchTown, type Seen } from "./stream.ts";
import { navigationOf, serverUrlOf } from "./window-rules.ts";

// The Funtown window: one plain window over the server at `FUNTOWN_URL`, which runs on its own; see app/README.md.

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

/**
 * Hidden mode's stand-in for the native parts, which never reach the Mac in a test: it holds what each would show, on
 * the main process's `globalThis` as `funtownNative`. `icon`: the menu bar icon's state. `inFront`: true once the window
 * has been asked to show and come to the front (it never really shows). `click()`: a left click on the icon. No menu
 * bar icon exists in hidden mode. Absent outside hidden mode.
 */
const native: { icon: IconState; inFront: boolean; click(): void } | undefined = hidden
  ? { icon: "calm", inFront: false, click: () => showWindow() }
  : undefined;
if (native) Object.assign(globalThis, { funtownNative: native });

/** The menu bar icon (a hidden run has none). Kept in a variable so it is not collected, which would remove it from the menu bar. */
let tray: Tray | undefined;

/** The state the tray item shows now. */
let trayIcon: IconState = "calm";

/**
 * The template image of `icon`: black on transparent, so macOS recolours it for a light or a dark menu bar. Electron
 * reads the 1x file and takes its `@2x` sibling by name for a sharp screen; the name's `Template` ending marks it a template.
 */
function imageOf(icon: IconState) {
  return nativeImage.createFromPath(join(import.meta.dirname, `castle-${icon}Template.png`));
}

/** How often the icon is worked out again without a new frame, so a session list going stale shows, in milliseconds. */
const TICK_MS = 5_000;

/** Works out the icon's state from what the app knows of the town now, and shows it. */
function showIcon(seen: Seen) {
  const icon = iconStateOf(seen.town, seen.lostAt, Date.now());
  if (native) native.icon = icon;
  if (tray && icon !== trayIcon) {
    tray.setImage(imageOf(icon));
    trayIcon = icon;
  }
}

/** Reads the server's stream for as long as the app runs, and shows the icon on every frame and every tick. */
function watchIcon() {
  const seen = watchTown(serverUrl, () => showIcon(seen));
  setInterval(() => showIcon(seen), TICK_MS);
}

/** The one window, once it is open. It lives as long as the app does: closing it only hides it. */
let mainWindow: BrowserWindow | undefined;

/** True once the app is quitting (Cmd+Q, `app.quit()`): from then on a window may really close. */
let quitting = false;
app.on("before-quit", () => (quitting = true));

/** Brings the window forward. Hidden mode (the tests) never shows it, whatever asks: its stand-in only notes the ask. */
function showWindow() {
  if (native) native.inFront = true;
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
    title: "Funtown",
    show: false,
    backgroundColor: "#efe6d6",
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true },
  });

  // The window shows only Funtown's own page. A link elsewhere goes to the default browser, anything else is refused,
  // and a new window is never opened: `navigationOf` decides, for a click, a script's `window.open` and a redirect alike.
  const route = (url: string) => {
    const where = navigationOf(url, serverUrl);
    if (where === "browser") {
      shell.openExternal(url).catch((error) => console.error(`funtown app: can't open ${url} in the browser:`, error));
    }
    return where;
  };
  const guard = (event: Electron.Event, url: string) => {
    if (route(url) !== "stay") event.preventDefault();
  };
  win.webContents.on("will-navigate", (event, url) => guard(event, url));
  win.webContents.on("will-redirect", (event, url) => guard(event, url));
  win.webContents.setWindowOpenHandler(({ url }) => {
    route(url);
    return { action: "deny" };
  });

  // A failed load is not reported here on purpose: it fires `did-fail-load` below, which shows the waiting page.
  const loadTown = () => win.loadURL(serverUrl).catch(() => {});

  // The window is named Funtown on every page: a page's own <title> (the work view has one) never renames it.
  win.on("page-title-updated", (event) => event.preventDefault());

  // Any answer at all, whatever its status, means the server is up: then the town loads. One try runs at a time.
  let retrying = false;
  async function retryUntilAnswered() {
    if (retrying) return;
    retrying = true;
    try {
      for (;;) {
        await sleep(RETRY_MS);
        const answered = await fetch(serverUrl, { signal: AbortSignal.timeout(RETRY_MS) }).then(() => true, () => false);
        if (win.isDestroyed()) return;
        if (answered) {
          void loadTown();
          return;
        }
      }
    } finally {
      retrying = false;
    }
  }

  // The town failed to load (an aborted navigation, -3, is no failure): show the waiting page and wait for the server.
  win.webContents.on("did-fail-load", (_event, errorCode, _description, failedUrl, isMainFrame) => {
    if (!isMainFrame || errorCode === -3 || !failedUrl.startsWith(serverUrl)) return;
    win.loadFile(WAITING_PAGE, { query: { url: serverUrl } }).catch((error) => console.error("funtown app: can't load the waiting page:", error));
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

// A second launch quits at once and registers nothing, so it opens no window and loads no page. In the first app its
// `second-instance` event brings the window forward, as does the Dock icon (`activate`). Closing the window never
// quits the app: the `close` handler above hides it, so it never closes and only Cmd+Q ends the app.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("activate", showWindow);
  app.on("second-instance", showWindow);
  void app.whenReady().then(() => {
    openWindow();
    // A left click on the icon shows the window. No menu is set on the item: a set menu would take the left click.
    if (!hidden) {
      tray = new Tray(imageOf(trayIcon));
      tray.on("click", showWindow);
    }
    watchIcon();
  });
}
