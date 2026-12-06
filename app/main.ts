import { app, BrowserWindow, globalShortcut, Menu, nativeImage, Notification, Tray, type MenuItemConstructorOptions } from "electron";
import { homedir } from "node:os";
import { join } from "node:path";
import { alertPoster, alertWords, type AlertWords } from "./alerts.ts";
import { iconStateOf, loudOf, type IconState } from "./loud.ts";
import { menuOf, SUMMON_KEY, SUMMON_TAKEN, type MenuLine } from "./menu.ts";
import type { Act } from "./opens.ts";
import { opensLog } from "./opens-log.ts";
import { standIn } from "./stand-in.ts";
import { watchTown, type Seen } from "./stream.ts";
import { openWindow } from "./window.ts";
import { serverUrlOf } from "./window-rules.ts";
import { alertsOf, urgencyList, type Heard } from "../web/src/urgency.ts";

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

/** Hidden mode's stand-in for the tray item, the key and the alerts (`stand-in.ts`), on `globalThis` as `funtownNative` for the tests. */
const native = hidden
  ? standIn({ click: () => showWindow("icon"), press: toggleWindow, menu: menuLines, runLine, openAlert: (key) => openFromAlert(key, "alert") })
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

/** What a click on an alert (`how` "alert"), or on a loud menu line ("entry"), does: brings the window forward and opens the entry `key` on its page. */
function openFromAlert(key: string, how: "alert" | "entry") {
  showWindow(how);
  openEntry(key);
}

/** Posts one entry's alert: a system alert, or in hidden mode only a record in the stand-in (no `Notification` is built). */
const postAlert = native
  ? (key: string, words: AlertWords) => void native.alerts.push({ key, ...words })
  : alertPoster(Notification, (key) => openFromAlert(key, "alert"));

/** Posts one alert for each loud entry that is new since the last call (the rule is `alertsOf`). */
function postAlerts({ town, lostAt }: Seen) {
  const result = alertsOf(heard, urgencyList(town, Date.now()), town !== null && lostAt === null);
  heard = result.seen;
  for (const entry of result.alert) postAlert(entry.key, alertWords(entry, town!));
}

/** Reads the server's stream for as long as the app runs, and shows the icon and posts the new alerts on every frame and every tick. */
function watchIcon() {
  const known = (seen = watchTown(serverUrl, () => show(known)));
  setInterval(() => show(known), TICK_MS);
}

/** True when registering the summon key gave false (another app has it): the menu then says so. */
let summonTaken = false;

/** Registers the summon key, once the app is ready, and keeps the result. Never called in hidden mode, which has the stand-in's. */
function registerSummonKey() {
  summonTaken = !globalShortcut.register(SUMMON_KEY, () => toggleWindow());
  if (summonTaken) process.stderr.write(`funtown app: ${SUMMON_TAKEN}\n`);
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
  if (!here) return;
  here.hash = `need=${encodeURIComponent(key)}`;
  loadOnServer(here.href);
}

/** Puts the window on the work view (`/work.html?app`), unless it is on it already or shows the waiting page. */
function openWorkView() {
  const here = serverPage();
  if (!here || here.pathname === "/work.html") return;
  loadOnServer(`${serverUrl}/work.html?app`);
}

/**
 * Loads `url`, one of the server's pages, in the window; a failure is logged. A load that only changes the hash fires
 * no `did-fail-load`, so the waiting page never hears of it.
 */
function loadOnServer(url: string) {
  mainWindow?.loadURL(url).catch((error) => process.stderr.write(`funtown app: can't load ${url}: ${error}\n`));
}

/** What a click on a menu `line` does. */
function runLine(line: MenuLine) {
  switch (line.kind) {
    case "open":
      showWindow("menu");
      break;
    case "entry":
      openFromAlert(line.key, "entry");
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
 * Tells the opens log an event. Its file is `FUNTOWN_OPENS`, else `~/.funtown/opens.jsonl`; a hidden run (a test) with
 * no `FUNTOWN_OPENS` has none, so no test can write the user's real log.
 */
const feed = opensLog(process.env.FUNTOWN_OPENS || (hidden ? null : join(homedir(), ".funtown", "opens.jsonl")), Date.now());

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

// A second launch quits at once and registers nothing, so it opens no window and loads no page. In the first app its
// `second-instance` event brings the window forward, as does the Dock icon (`activate`). Closing the window never
// quits the app: `openWindow` hides it instead, so only Cmd+Q ends the app.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("activate", () => showWindow("dock"));
  app.on("second-instance", () => showWindow());
  // Cmd-Tab, or macOS handing the app focus, is an open only when no act just brought the window forward (`front`);
  // an act that arrives within 1 s after it takes that open over (`opens.ts`).
  app.on("did-become-active", () => feed({ kind: "active", at: Date.now(), loud: loudNow() }));
  app.on("did-resign-active", () => feed({ kind: "resign", at: Date.now() }));
  void app.whenReady().then(() => {
    mainWindow = openWindow(serverUrl, { hidden, quitting: () => quitting, onHidden: windowHidden });
    if (!hidden) {
      // A left click on the icon shows the window, a right click pops up the menu. No menu is set on the item: a set menu would take the left click.
      tray = new Tray(imageOf(trayIcon));
      tray.on("click", () => showWindow("icon"));
      tray.on("right-click", popUpMenu);
      registerSummonKey();
      app.on("will-quit", () => globalShortcut.unregister(SUMMON_KEY));
    }
    watchIcon();
  });
}
