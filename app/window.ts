import { BrowserWindow, shell } from "electron";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { navigationOf } from "./window-rules.ts";

/** How long the waiting page waits between two tries of the server, in milliseconds. */
const RETRY_MS = 2000;

/** The waiting page's own file, which is told the address it waits for. */
const WAITING_PAGE = join(import.meta.dirname, "waiting.html");

/**
 * Opens the one window on the town at `serverUrl` (`/?app`): Node off, context isolation, the sandbox and web security
 * on, no preload. Closing it only hides it until `quitting()` is true; `onHidden` is told each time it goes away. A
 * `hidden` run (the tests) never shows it.
 */
export function openWindow(serverUrl: string, { hidden, quitting, onHidden }: { hidden: boolean; quitting: () => boolean; onHidden: () => void }): BrowserWindow {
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
  const loadTown = () => win.loadURL(`${serverUrl}/?app`).catch(() => {});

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
    if (quitting()) return;
    event.preventDefault();
    win.hide();
    // A window that was never shown (hidden mode) has no `hide` event to say it went away.
    if (hidden) onHidden();
  });
  win.on("hide", onHidden);

  void loadTown();
  if (!hidden) win.show();
  return win;
}
