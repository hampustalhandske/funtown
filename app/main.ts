import { app, BrowserWindow } from "electron";
import { serverUrlOf } from "./window-rules.ts";

/**
 * The Funtown window: one plain window that loads the town from the server at `FUNTOWN_URL` (default
 * http://127.0.0.1:4777). It is only a window; the server runs on its own. Electron runs this file as it is, types
 * and all. `FUNTOWN_APP_HIDDEN=1` (the tests) keeps the window hidden and the app out of the Dock.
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

// A second launch quits at once; showing the first window comes later.
if (!app.requestSingleInstanceLock()) app.quit();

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
  void win.loadURL(serverUrl);
  if (!hidden) win.show();
}

void app.whenReady().then(openWindow);
