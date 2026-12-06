import { app, BrowserWindow, globalShortcut, Menu, nativeImage, Notification, shell, Tray, type MenuItemConstructorOptions } from "electron";
import { appendFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { alertsOf, alertWords, type AlertWords, type Heard } from "./alerts.ts";
import { iconStateOf, type IconState } from "./loud.ts";
import { menuOf, type MenuLine } from "./menu.ts";
import { loudOf, opensFrom, opensStep, type Act, type OpenEvent } from "./opens.ts";
import { watchTown, type Seen } from "./stream.ts";
import { navigationOf, serverUrlOf } from "./window-rules.ts";
import { townFog } from "../web/src/glance.ts";
import { urgencyList } from "../web/src/urgency.ts";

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
 * has been asked to show and come to the front (it never really shows). `click()`: a left click on the icon. `menu`:
 * the right-click menu's lines as they would be built now. `clickLine(label)`: a click on the enabled line with that
 * label, as the user's; gives whether there was one. `summon`: what registering the summon key gave (true unless a test
 * sets it false before asking the menu). `press()`: the summon key pressed. `alerts`: every alert the app would have
 * posted, in order, each with its entry's `key`, `title`, `subtitle` and `body`. `clickAlert(key)`: a click on the newest
 * alert of that entry, as the user's; gives whether there was one. No menu bar icon, no global key and no system alert
 * exist in hidden mode. Absent outside hidden mode.
 */
const native:
  | {
      icon: IconState;
      inFront: boolean;
      summon: boolean;
      click(): void;
      press(): void;
      readonly menu: MenuLine[];
      clickLine(label: string): boolean;
      alerts: (AlertWords & { key: string })[];
      clickAlert(key: string): boolean;
    }
  | undefined = hidden
  ? {
      icon: "calm",
      inFront: false,
      summon: true,
      click: () => showWindow("icon"),
      press: () => toggleWindow(),
      get menu() {
        return menuLines();
      },
      clickLine(label) {
        const line = menuLines().find((l) => l.label === label && l.enabled && l.kind !== "separator");
        if (line) runLine(line);
        return line !== undefined;
      },
      alerts: [],
      clickAlert(key) {
        if (!native?.alerts.some((a) => a.key === key)) return false;
        openFromAlert(key, "alert");
        return true;
      },
    }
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

/** Works out the icon's state from what the app knows of the town now, and shows it, and posts the alerts that are new. */
function show(seen: Seen) {
  showIcon(seen);
  postAlerts(seen);
}

/** Shows the icon `iconStateOf` gives for `seen`. */
function showIcon(seen: Seen) {
  const icon = iconStateOf(seen.town, seen.lostAt, Date.now());
  if (native) native.icon = icon;
  if (tray && icon !== trayIcon) {
    tray.setImage(imageOf(icon));
    trayIcon = icon;
  }
}

/** What the app knows of the town, once its stream is read (the icon and the menu are built from it). */
let seen: Seen | undefined;

/** What the app has alerted for (null until the first town), by the page's rule. */
let heard: Heard | null = null;

/** The alert on screen for each entry key, held so it isn't collected and so a new one can close it first. */
const shown = new Map<string, Notification>();

/** True once a `failed` alert has been logged: it is logged once per start. */
let failedLogged = false;

/** What a click on an alert (`how` "alert"), or on a loud menu line ("entry"), does: brings the window forward and opens the entry `key` on its page. */
function openFromAlert(key: string, how: "alert" | "entry") {
  showWindow(how);
  openEntry(key);
}

/**
 * Posts one alert for each entry of tiers 1 to 3 that is new since the last call (the rule is `alertsOf`). Each is a silent
 * system alert; an entry that alerts again closes its earlier alert first, so it has one. A click opens the entry. Hidden
 * mode only records the alert in the stand-in and builds no `Notification`.
 */
function postAlerts({ town, lostAt }: Seen) {
  const now = Date.now();
  const lost = townFog(town, lostAt, now)?.why === "lost";
  const result = alertsOf(heard, urgencyList(town, now), { loaded: town !== null, lost });
  heard = result.seen;
  for (const entry of result.alert) {
    const words = alertWords(entry, town!);
    if (native) {
      native.alerts.push({ key: entry.key, ...words });
      continue;
    }
    shown.get(entry.key)?.close();
    const alert = new Notification({ ...words, silent: true });
    alert.on("click", () => openFromAlert(entry.key, "alert"));
    alert.on("failed", (_event, error) => {
      if (failedLogged) return;
      failedLogged = true;
      process.stderr.write(`funtown app: an alert failed: ${error}\n`);
    });
    shown.set(entry.key, alert);
    alert.show();
  }
}

/** Reads the server's stream for as long as the app runs, and shows the icon and posts the new alerts on every frame and every tick. */
function watchIcon() {
  const known = (seen = watchTown(serverUrl, () => show(known)));
  setInterval(() => show(known), TICK_MS);
}

/** The summon key, in Electron's words: shown beside Open Funtown, and the one registered. */
const SUMMON_KEY = "Control+Alt+F";

/** True when registering the summon key gave false (another app has it): the menu then says so. */
let summonTaken = false;

/** Registers the summon key, once the app is ready, and keeps the result. Never called in hidden mode, which has the stand-in's. */
function registerSummonKey() {
  summonTaken = !globalShortcut.register(SUMMON_KEY, () => toggleWindow());
  if (summonTaken) process.stderr.write(`funtown app: ${SUMMON_KEY} is taken: the summon key is off\n`);
}

/** Start at login is offered only by the packed app: the unpacked one would register Electron itself, and a hidden run never touches the login item. */
const loginOffered = app.isPackaged && !hidden;

/** The right-click menu's lines for the town as the app knows it now, built fresh each time. */
function menuLines(): MenuLine[] {
  const login = loginOffered ? app.getLoginItemSettings().openAtLogin : null;
  return menuOf({ town: seen?.town ?? null, lostAt: seen?.lostAt ?? null, now: Date.now(), login, summonTaken: native ? !native.summon : summonTaken });
}

/** The address of the page the window holds, when it is one of the server's own (not the waiting page). */
function serverPage(): URL | undefined {
  const here = URL.parse(mainWindow?.webContents.getURL() ?? "");
  return here && here.origin === new URL(serverUrl).origin ? here : undefined;
}

/**
 * Opens the urgency entry `key` on the page the window holds: puts `#need=<key>` on that page's address, keeping its path
 * and query (`?app`). Only the fragment changes, so the page isn't reloaded and reads the key itself. The waiting page
 * has no town to open it in: nothing happens.
 */
function openEntry(key: string) {
  const here = serverPage();
  if (!here || !mainWindow) return;
  here.hash = `need=${encodeURIComponent(key)}`;
  mainWindow.loadURL(here.href).catch(() => {});
}

/** Puts the window on the work view (`/work.html?app`), unless it is on it already or shows the waiting page. */
function openWorkView() {
  const here = serverPage();
  if (!here || !mainWindow || here.pathname === "/work.html") return;
  mainWindow.loadURL(`${serverUrl}/work.html?app`).catch(() => {});
}

/** What a click on a menu `line` does. */
function runLine(line: MenuLine) {
  switch (line.kind) {
    case "open":
      showWindow("menu");
      break;
    case "entry":
      if (line.key !== undefined) openFromAlert(line.key, "entry");
      else showWindow("menu");
      break;
    case "work":
      showWindow("menu");
      openWorkView();
      break;
    case "login":
      app.setLoginItemSettings({ openAtLogin: !line.checked });
      break;
    case "quit":
      app.quit();
      break;
  }
}

/** A right click on the icon: the menu, built from the town as it is now. */
function popUpMenu() {
  const template = menuLines().map((line): MenuItemConstructorOptions =>
    line.kind === "separator"
      ? { type: "separator" }
      : {
          label: line.label,
          enabled: line.enabled,
          type: line.kind === "login" ? "checkbox" : "normal",
          checked: line.checked,
          accelerator: line.accelerator,
          registerAccelerator: false,
          click: () => runLine(line),
        },
  );
  tray?.popUpContextMenu(Menu.buildFromTemplate(template));
}

/** The one window, once it is open. It lives as long as the app does: closing it only hides it. */
let mainWindow: BrowserWindow | undefined;

/** True once the app is quitting (Cmd+Q, `app.quit()`): from then on a window may really close. */
let quitting = false;
app.on("before-quit", () => {
  quitting = true;
  feed({ kind: "quit", at: Date.now() });
});

/**
 * The opens log's file: `FUNTOWN_OPENS`, else `~/.funtown/opens.jsonl`. A hidden run (a test) with no `FUNTOWN_OPENS`
 * has none, so no test can write the user's real log.
 */
const OPENS_FILE = process.env.FUNTOWN_OPENS || (hidden ? null : join(homedir(), ".funtown", "opens.jsonl"));

/** The opens state machine (`opens.ts`), started when the app did. */
let opens = opensFrom(Date.now());

/**
 * Tells the opens state machine `event` and appends the lines it gives to the opens log, making its folder. The write is
 * synchronous, so a line written as the app quits still lands. A write that fails is logged and the app goes on.
 */
function feed(event: OpenEvent) {
  const step = opensStep(opens, event);
  opens = step.state;
  if (!OPENS_FILE) return;
  for (const line of step.lines) {
    try {
      mkdirSync(dirname(OPENS_FILE), { recursive: true });
      appendFileSync(OPENS_FILE, `${JSON.stringify(line)}\n`);
    } catch (error) {
      process.stderr.write(`funtown app: can't write the opens log ${OPENS_FILE}: ${error}\n`);
    }
  }
}

/** The loud thing now, for an open that begins now. */
const loudNow = () => loudOf(seen?.town ?? null, seen?.lostAt ?? null, Date.now());

/** The window went away: hidden, or closed (which hides it). Ends the open that runs. */
function windowHidden() {
  if (native) native.inFront = false;
  feed({ kind: "hide", at: Date.now() });
}

/**
 * Brings the window forward. `how` is the act that asks, which the opens log records; none for a second launch, which is
 * no act of its own. Hidden mode (the tests) never shows the window, whatever asks: its stand-in only notes the ask.
 */
function showWindow(how?: Act) {
  if (how) feed({ kind: "act", how, at: Date.now(), loud: loudNow() });
  if (native) native.inFront = true;
  if (hidden || !mainWindow) return;
  mainWindow.show();
  mainWindow.focus();
}

/**
 * What the summon key does: with the window in front (visible and focused) the app hides, so the app the user was in gets
 * the keyboard back; shown but behind, or hidden, the window shows and comes to the front. Hidden mode has the stand-in's
 * `inFront` for the window's state and never hides the real app.
 */
function toggleWindow() {
  const front = native ? native.inFront : (mainWindow?.isVisible() && mainWindow.isFocused()) === true;
  if (!front) return showWindow("key");
  if (native) windowHidden();
  else app.hide();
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
    if (quitting) return;
    event.preventDefault();
    win.hide();
    // A window that was never shown (hidden mode) has no `hide` event to say it went away.
    if (native) windowHidden();
  });
  win.on("hide", windowHidden);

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
  app.on("activate", () => showWindow("dock"));
  app.on("second-instance", () => showWindow());
  // Cmd-Tab, or macOS handing the app focus, is an open only when no act just brought the window forward (`front`).
  app.on("did-become-active", () => feed({ kind: "active", at: Date.now(), loud: loudNow() }));
  app.on("did-resign-active", () => feed({ kind: "resign", at: Date.now() }));
  void app.whenReady().then(() => {
    openWindow();
    // A left click on the icon shows the window, a right click pops up the menu. No menu is set on the item: a set menu would take the left click.
    if (!hidden) {
      tray = new Tray(imageOf(trayIcon));
      tray.on("click", () => showWindow("icon"));
      tray.on("right-click", popUpMenu);
    }
    if (!hidden) registerSummonKey();
    watchIcon();
  });
  app.on("will-quit", () => globalShortcut.unregister(SUMMON_KEY));
}
