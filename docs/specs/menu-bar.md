# The menu bar icon, the summon key and the alert

Status: ready-for-agent
Serves: GOAL.md, the Desk's "whatever needs you ... is one click or one key away", the Glance's
"only the most urgent thing is loud, and the town never looks calm when it doesn't know", and the
success test "You want to open it: at least once a day you open it without needing to".

## Problem Statement

Funtown is now an app with its own window, but I still have to go looking for it. While I work
in an editor or a terminal, nothing tells me a session is waiting unless the page happens to
chime, and a chime doesn't say what or where. To answer, I find the app in the Dock or with
Cmd-Tab, then find the right character in the town. That is several steps for something that
should be one key.

The page's own browser alerts don't help inside the app: a click on one can't bring the window
forward, and with the app and a browser tab both open, the same ask would alert twice.

And the stretch ends with a test I can't count yet: "at least once a day you open it without
needing to". Nothing records when I open Funtown, how, or whether something loud had just
called me.

## Solution

1. **A castle in the menu bar** (the **menu bar icon**). Black and white, recoloured by macOS
   for light and dark menu bars. When something loud needs me, a mark sits beside it: the ask
   flag for an ask, a stop sign for a stuck character, a flame for a burning house. When
   Funtown can't see (the server lost, or the session list failing with nothing loud known),
   the castle greys out under two wavy lines. Calm, it is the castle alone.
2. **A left click on the castle** shows the window and brings it to the front.
3. **A right click** opens a menu: Open Funtown (with its key), the loud things head first, each
   one click from its pane, Open the work view, Start at login, and Quit Funtown (the server keeps
   running).
4. **The summon key, Ctrl+Option+F**, from any app: shows the window and brings it forward, or,
   when the window is already in front, hides the app so the app I was in gets the keyboard
   back. If macOS won't give Funtown the key, the menu says so.
5. **An alert** (a macOS notification) for each loud thing that joins the urgency list: who
   asks and what, who is stuck and why, which house burns and which PR. A click on it brings the
   window forward with that ask's card, that stuck character or that PR open. The alerts are
   silent; the page's two-note chime stays the sound, and it plays from the hidden window too.
6. Inside the app the page posts no alert of its own and shows no "Allow pop-ups", so nothing
   alerts twice. In a browser tab it alerts as today.
7. **The opens log**: every time I bring Funtown up, the app writes one line to
   `~/.funtown/opens.jsonl`: how I opened it, what was loud and whether that was new, and when
   the window went away again. Nothing reads it but the count at the end of the stretch.

## User Stories

**The menu bar icon**

1. As a user, I want a castle in the Mac's menu bar while the app runs, so that Funtown is one
   click away whatever app I'm in.
2. As a user, I want the castle drawn as a template image, so that macOS shows it black on a light
   menu bar and white on a dark one, like the system's own icons.
3. As a user, I want the castle alone when nothing loud needs me, so that a calm town looks calm
   from the menu bar.
4. As a user, I want the ask flag beside the castle when the loudest thing is an ask, so that I
   know a session waits on my answer.
5. As a user, I want a stop sign beside the castle when the loudest thing is a stuck character,
   so that I know work has stopped.
6. As a user, I want a flame beside the castle when the loudest thing is a burning house, so that
   I know a PR's checks failed with nobody on it.
7. As a user, I want the mark to follow the head of the urgency list, the same loud thing the
   town shows, so that the menu bar and the town never disagree.
8. As a user, I want the castle greyed under two wavy lines when the app has lost the server, so
   that the menu bar never looks calm when Funtown doesn't know.
9. As a user, I want the same grey castle when the session list is failing and nothing loud is
   known, and the loud mark kept when something loud is known, so that fog never hides a known
   ask.
10. As a user, I want no number and no text beside the castle, so that the menu bar stays quiet.
11. As a user, I want the icon to change within a couple of seconds of the town changing, so that
    the mark is as fresh as the town.
12. As a user, I want a left click on the castle to show the window and bring it to the front, so
    that one click takes me to the town.

**The right-click menu**

13. As a user, I want a right click on the castle to open a menu, so that I can reach a loud thing
    without looking at the town first.
14. As a user, I want Open Funtown at the top, showing Ctrl+Option+F beside it, so that the menu
    teaches me the key.
15. As a user, I want every loud thing listed head first, in the urgency list's order, so that the
    most urgent is the first I read.
16. As a user, I want each loud line to say who and what in plain words ("fix-keys asks in
    harbour", "builder is stuck in ledger", "atlas is burning: #48 checks failed"), so that I can
    choose without opening the town.
17. As a user, I want a click on a loud line to bring the window forward with that entry's pane
    open, so that the menu is one click from an answer.
18. As a user, I want "Nothing needs you" when nothing is loud, so that an empty menu still
    answers the question.
19. As a user, I want "Can't see: lost the server at 14:02" when the app has lost the server, so
    that the menu tells me why the castle is grey.
20. As a user, I want Open the work view, so that the plain list is one click away from the menu
    bar.
21. As a user, I want a Start at login switch, ticked while it's on, so that Funtown is in my menu
    bar from the moment I log in.
22. As a user, I want Quit Funtown to say the server keeps running, so that I know quitting the
    app doesn't drop my sessions' asks.
23. As a user, I want the menu to say when the summon key couldn't be taken, so that I know why
    Ctrl+Option+F does nothing.

**The summon key**

24. As a user, I want Ctrl+Option+F to bring the Funtown window to the front from any app, so
    that the town is one key away.
25. As a user, I want the same key to hide Funtown when its window is already in front, so that
    the app I was in gets the keyboard back with the key that left it.
26. As a user, I want the key to bring the window forward when it shows but sits behind other
    windows, so that the key never hides a window I can't see.
27. As a user, I want Esc to stay the page's (one layer per press, Claude's inside a terminal),
    so that the summon key never fights the keys I already use.
28. As a user, I want the app to write a line to its log when the key can't be registered, so
    that a silent key can be diagnosed.

**The alert**

29. As a user, I want a macOS alert when an ask joins the urgency list, titled with the project
    and who asks ("harbour: fix-keys asks"), the kind and severity as its subtitle ("Permission,
    high") and the ask in one line as its body, so that I can judge it without switching apps.
30. As a user, I want an alert when a character is stuck ("ledger: builder is stuck", with the
    reason), so that stopped work doesn't wait for me to look.
31. As a user, I want an alert when a house starts burning ("atlas is burning", "#48 checks
    failed", the PR's title), so that a red PR with nobody on it reaches me.
32. As a user, I want no alert for quiet things (a fire under fog, a rate limit, a PR waiting for
    me, a resting lead) and none for fog, so that alerts mean something needs me now.
33. As a user, I want one alert per loud thing, and a new one only when it comes back (a new ask,
    or the same character asking again), so that an old ask doesn't nag.
34. As a user, I want an alert that comes back to replace its older alert, so that Notification
    Centre doesn't fill with the same entry.
35. As a user, I want nothing to alert for what was already loud when the app started or got the
    server back, so that a restart doesn't flood me.
36. As a user, I want the alerts silent, with the page's two-note chime as the sound, so that
    Funtown has one voice.
37. As a user, I want a click on an alert to bring the window forward with that entry open: the
    ask's card (armed after its usual second), the stuck character's pane, or the burning house's
    oldest failed PR in the PR pane, so that the alert is one click from the answer.
38. As a user, I want the page inside the app to post no system alert of its own and to hide
    "Allow pop-ups", so that the app never alerts twice.
39. As a user, I want the page in a browser tab to keep alerting as today, so that Funtown still
    works without the app.
40. As a user, I want the page's mute to mute the chime only, and macOS's own settings and Focus
    to govern the alerts, so that each switch does one thing.
41. As a user, I want the alerts to follow macOS's notification settings for Funtown (allowed or
    not, banner or alert style), so that the system's switch is the one that counts.

**Opening an entry by address**

42. As a user, I want `#need=<key>` on the town's or the work view's address to open that urgency
    entry's pane (a character's `lead/id`, a PR's `<cwd>#<number>`), so that an alert, a menu
    line or a pasted link opens the same pane.
43. As a user, I want a `#need=` for an entry the town no longer has to open nothing, so that an
    answered ask never opens a stale pane.
44. As a user, I want the `#need=` gone from the address once it opened its pane, so that a reload
    or a second click on the same alert behaves the same.
45. As a user, I want the page inside the app to stay "inside the app" when I go from the town to
    the work view and back, so that alerts never start doubling after a click.

**Start at login and quit**

46. As a user, I want Start at login to use macOS's own login items, so that System Settings lists
    Funtown with my other login items and I can turn it off there too.
47. As a user, I want the switch to show what macOS has, read each time the menu opens, so that a
    change in System Settings shows in the menu.
48. As a user, I want Quit Funtown to quit the app and leave the server running, so that asks stay
    held and the town still loads in a browser tab.

**The opens log**

49. As a user, I want each open (the summon key, a left click on the castle, Open Funtown, a loud
    line in the menu, an alert's click, a click in the Dock) written as one line, so that the
    stretch's last test can count how often I open Funtown.
50. As a user, I want the app coming to the front any other way (Cmd-Tab, macOS handing it focus)
    logged as `front` and not counted, so that the count holds only deliberate acts.
51. As a user, I want each line to say what was loud at that moment and whether it joined the list
    since the window was last in front, so that the count can tell a wanted open from a needed one.
52. As a user, I want each line to say when the window went away again, so that the count can show
    how long I stayed.
53. As a user, I want the window showing by itself at launch or at login not counted, so that
    starting the app isn't an open.
54. As a user, I want the log kept, never pruned, on my Mac only, and read by nothing in Funtown,
    so that it is a quiet record and nothing else.
55. As a user, I want the log written while the waiting page shows too, so that a day the server
    was down still counts.

**Plain and checkable**

56. As an engineer, I want the urgency list worked out by one pure module that the page and the
    app's main file both import, so that the menu bar and the town can't drift apart (ADR 0006).
57. As an engineer, I want the packed app to carry every page module the main file imports, and a
    test that fails when one is missing, so that a packed app never crashes on an import the
    unpacked app had.
58. As an engineer, I want the tests to run the app hidden with no icon in the menu bar, no
    global key, no alert and no login item, and still check what each would show, so that tests
    never touch my real Mac setup.
59. As an engineer, I want the icon's images made by a script from fixed shapes, kept in the
    repo, so that redrawing the icon is one command.
60. As an engineer, I want the opens log's path settable, so that tests never write my real log.

## Implementation Decisions

**What runs where** (decision 06, "What moves to the main file, and what stays in the page").
The app's main file reads the server's `/stream` itself (it needs no token) and owns the menu bar
icon, the right-click menu, the summon key, the system alerts and their click, Start at login,
and the opens log. The page keeps the chime, its toasts, the urgency list, Space and the mute.
Every native part lives in the main file; the page never calls the app (binding line).

**The shared urgency module** (decision 06; ADR 0006 unchanged). The pure part of the needs
module (the tier and entry types, `urgencyList`, its tiers and ranks, `needOf`,
`characterEntries`) moves into a module with no React import, beside the glance module it
reads. The page's needs module imports and re-exports what it used to define, so no page caller
changes. The main file imports the same module, the glance module (for `townFog` and the fog
words) and the brief module (for the ask in one line). Beat: copying the code into `app/`
(two lists that can drift, which ADR 0006 exists to prevent); moving the page's modules into
`app/` (page code in the app's folder, and a dozen page imports changed).

**How the packed app carries page modules.** The main file runs as it is (spec 2: no compile
step), and Forge packs only the files of `app/` it lists. The page modules the main file
imports are carried by a Forge hook that copies them, before signing, into the packed app's
resources at the same path relative to the main file, with a `package.json` marking them ES
modules, so one import path works unpacked and packed. Their own type-only imports (of the
server's types) are erased by Node's type stripping and need no file. A Vitest test walks the
main file's runtime imports, and theirs, and fails when one is neither on the app's carried list
nor on the page-module list; the build check fails when a listed page module is missing from the
packed app. Taken on recommendation: keeps one copy of the code and the main file as it is. Beat:
bundling the main file (a build step and a second entry point that tests wouldn't run); symlinks
in `app/` (Forge dereferences them, but ESLint, the type checker and Git each see them
differently).

**The main file's stream.** One SSE client in the main process: it reads `state` frames from
`<server>/stream`, keeps the newest town, and reconnects every 2 s after an error or end. The
app has lost the server once the stream has been down 3 s (the page's `LOST_MS`), and then
`townFog` says fog. A small pure parser turns the stream's text into frames; the client around it
is the only part with I/O. The icon, the menu and the alerts are worked out again on every frame
and on a 5 s tick (so a session list going stale or a house's PR list going under fog shows
without a new frame). The main file's stream counts as an open page for held asks, like any
stream today (cut 5 withdrawn, second review finding 1): while the app runs, a background lead's
ask stays held as a card even while the window shows the waiting page. Beat: telling the main
file's stream apart with `/stream?app` (that would change the holds, which no decision asks
for).

**The loud thing and the icon's state** (decision 06, item 2 and its spec detail). A pure rule
from the urgency list and the town fog: a lost server is always `fog` (the main file then knows
nothing); else the head of tiers 1 to 3 gives `ask` (tier 1), `stuck` (tier 2) or `burning`
(tier 3); else a session list that is failing gives `fog`; else `calm`. So a loud thing keeps its
mark under list fog, and fog only replaces calm.

**The icon's images** (take A's drawing; the stop sign is the user's word, decision 06, "After
the answer"). Template images: black on transparent, file names ending `Template`, at 1x and
@2x, so macOS recolours them for light and dark menu bars. Calm and fog are 16 by 16 points;
with a mark, 24 by 16. The castle and the ask flag, the flame and the fog's grey castle (38%
alpha) with two wavy lines are take A's shapes. The stop sign is new: a small octagon with a bar
across it, cut out (see-through), in the mark's place right of the castle. The images are PNG
files kept in `app/`, carried into the packed app, and made by a small script that draws the
shapes as SVG and renders them with Playwright's headless Chromium (already a dev dependency) at
both sizes; the script runs by hand, never in `npm test`. Taken on recommendation: Electron's
image loader takes PNG, not SVG, and a script keeps the shapes in one place. Beat: drawing the
pixels in the main file at run time (a rasterizer of curves, for five fixed pictures). No count
and no title beside the icon (`setTitle` unused).

**The left click and the right click** (decision 06, item 1, and the right-click menu, take A).
No menu is set on the tray item, so a left click reaches the main file: it shows the window and
brings it to the front. A right click opens the menu with `popUpContextMenu`. The menu, built
fresh each time it opens, from a pure model:

- Open Funtown, with Ctrl+Option+F shown as its accelerator label.
- A separator, then the loud entries (tiers 1 to 3) head first, at most 10, then "and N more"
  (disabled) when there are more. Words: "<name> asks in <project>", "<name> is stuck in
  <project>", "<project> is burning: #<n> checks failed". Or one disabled line: "Can't see: lost
  the server at <time>" under a lost server, else "Nothing needs you" with none loud. Taken on
  recommendation: at most 10, so the menu fits the screen.
- When the summon key couldn't be registered, a disabled line "Ctrl+Option+F is taken: the summon
  key is off".
- A separator, Open the work view, Start at login (a checkbox; only in the packed app, see below).
- A separator, Quit Funtown (the server keeps running), Cmd+Q.

A loud line opens its entry the way an alert's click does. Open the work view shows the window on
the work view.

**Showing, hiding and opening an entry.** "In front" means the window is visible and focused.
Showing: `show`, then focus the app (it may steal focus: the user asked for it). Hiding by the
summon key: `app.hide()`, so the app the user was in gets the keyboard back (decision 06, item 1).
Opening an entry (an alert's click, a loud line): show, then put `#need=<encoded key>` on the page
the window holds now (the town or the work view, each with `?app`), a same-page hash change that
doesn't reload. On the waiting page (no server), the window only shows. Taken on recommendation:
the hash keeps the window on the page the user left. Beat: always loading the town (an alert's
click would throw away the work view).

**The summon key** (Ctrl+Option+F, the user's word, decision 06 "From the review"). Registered
with `globalShortcut` as `Control+Alt+F` once the app is ready; what `register` returns is kept:
on `false`, a line in the app's log (stderr, which a packed app sends to the system log) and the
menu's disabled line. Toggle: in front, hide the app; shown but behind, or hidden, show and
bring it to the front. Esc is untouched (the page's). Unregistered on quit. Over a full-screen
app the spec promises only what the decision says (it shows and fronts the window), not which
Space it lands in (decision 04, item 3).

**Alerts** (decision 06, item 3, and the gate result: alerts show with the free signature, and a
click fires). The main file posts one alert per loud entry that joins the urgency list, by the
page's `useAlerts` rule: after the first town since the app started or got the server back, an
entry of tiers 1 to 3 alerts when its key is new or its `since` changed; tier 4 and fog never
alert; while the server is lost nothing alerts and what was seen stays seen. A pure rule takes
the seen map and the new list and gives the entries to alert and the new seen map. Each alert is
`silent`. When an entry alerts again, the main file closes its earlier alert first, so one entry
has one alert. Words, a pure function of the entry and the town:

- An ask with a card (the entry's character asked it; the oldest of its cards): title
  "<project>: <name> asks", subtitle "<Kind>, <severity word>" ("Permission, high"; the severity
  words of the brief module, "Not stated" included), body the brief's ask in one line.
- An ask without a card (another kind of ask): title "<project>: <name> asks", body its need.
- Stuck: title "<project>: <name> is stuck", body the reason.
- Burning: title "<project> is burning", subtitle "#<n> checks failed", body the PR's title.

A click opens that entry (above). If macOS hasn't allowed Funtown's alerts yet, macOS decides
whether it asks; the app shows nothing of its own about it. Whether the user had to turn on Allow
notifications first is not recorded (gate result), so either way works: the alerts follow
System Settings > Notifications > Funtown and Focus. A `failed` alert is logged once per start
and changes nothing else (the mark and the chime still call). Beat: alerts from the page (a click
can't bring the window forward, decision 01 item 3).

**The page inside the app** (decision 06; new page contract). The main file loads the town as
`<server>/?app`. A page whose address has `app` in its query posts no system alert and hides
"Allow pop-ups"; its chime and toasts are unchanged, and its mute still mutes only the chime. The
page's own links and keys between the town and the work view (the Work view link, the town's
link back, L) keep the query, so the page stays "inside the app" on both pages. A reload keeps
the address. In a browser tab nothing changes. The page tells it from its own address and never
calls the app. Beat: denying the page's notification permission from the main file (it would hide
the mechanism from the page and from the decision's own words).

**`#need=<key>`** (decision 06, new page contract). Both pages read `#need=` like the town reads
`#in=`: once the first town has arrived (and on each later `hashchange`), the key is looked up in
the urgency list; if it is there, the page opens it as Space would (a character's pane, with its
card; a PR's pane); then the page takes `#need=` off the address with `replaceState`, keeping
the path and the query. A key the list doesn't hold opens nothing and is taken off the same way.
Taken on recommendation: only keys on the urgency list, the list the alert and the menu came
from.

**Start at login** (decision 04: works with the free signature). The menu's checkbox reads
`getLoginItemSettings().openAtLogin` each time the menu opens and sets it with
`setLoginItemSettings({ openAtLogin })`. Shown only in the packed app: in the unpacked app it
would register Electron itself. At login the app starts as at any launch: the window shows and
the castle appears (decision 13: the window showing by itself is not an open). No command here
asks for a password (decision 04's `sfltool` lesson): nothing runs `sfltool` or reads the
background-items database.

**The opens log** (decision 13). The main file appends one JSON line per open to
`~/.funtown/opens.jsonl` (`FUNTOWN_OPENS` names another file; tests always set it), making the
folder if needed:

```
{ at, how, loud?: { key, tier }, new, until }
```

- `at`, `until`: ms since 1970; `until` is when the window went away again (hidden, closed,
  another app came to the front, or the app quit).
- `how`: `key` (the summon key), `icon` (a left click), `menu` (Open Funtown or Open the work
  view), `entry` (a loud line in the menu), `alert` (an alert's click), `dock` (a click in the
  Dock, Electron's `activate`), `front` (the app became active with none of those: Cmd-Tab, or
  macOS handing it focus).
- `loud`: the head of tiers 1 to 3 at `at`, absent when none (and under a lost server).
- `new`: true when that loud thing's `since` is later than the end of the last open (or, before
  the first, than the app's start).

An open starts when the window comes to the front by one of those acts while it wasn't in front;
an act while it already is in front writes nothing (the summon key then hides). An open ends
when the window hides or closes, the app stops being the active app, or the app quits; the line
is written then. The first activation after launch (the window showing itself) is no open.
An act that arrives within 1 s after an open began as `front` retags that open with the act's
`how`, its `loud` and `new` staying those taken at the open's start: on a Dock click or an alert's
click macOS may make the app active before Electron reports the act (from the end review).
`entry` and `alert` opens are needed by definition; the count script (not tracked code) decides
"wanted" from `how` and `new`. The rule is a pure state machine fed timed events (an act, the app
active or not, the window hidden, quit), which gives the lines to write; the main file feeds it
from Electron's events and appends. Taken on recommendation: one line per open, written when it
ends, so the file never needs two lines joined; a crash loses at most the open in progress.
`entry` is added to decision 13's list because a loud line in the menu is a needed open while
Open Funtown is a wanted one, and `menu` alone couldn't tell them apart. Kept, never pruned,
nothing else reads it; a write that fails is logged and the app goes on.

**Hidden mode, for tests** (spec 2's `FUNTOWN_APP_HIDDEN=1`). Nothing native reaches the user's
Mac: no tray item, no global key, no alert, no login item. Instead the main file puts a stand-in
on its own `globalThis` that holds what each would show (the icon's state, the menu's lines, the
alerts posted with their words and keys, the key's register result) and offers the user's acts
(the summon key, a left click, a menu line by its label, an alert's click by its key). The
stream, the rules, the page's hash and the opens log run for real. In hidden mode the window
never shows; the stand-in counts it as in front after an act that would show it and not after one
that would hide it, so the toggle and the opens log behave as they would. Taken on
recommendation: the only way to test the native parts without touching the user's screen. Beat:
mocking Electron's modules (tests would check the mocks, not the app).

**Contract changes (CLAUDE.md).**

- Binding line (the user's word, decision 06, W8; alerts ship by the gate): "The app's native
  parts (summon key, menu bar icon, alerts) live in its main file."
- Contracts gain the Opens line: `~/.funtown/opens.jsonl` (`FUNTOWN_OPENS`), the fields above,
  kept, never pruned, nothing else reads it.
- Page: `#need=<key>` opens an urgency entry on either page; `?app` marks the page inside the app
  (no system alert, no "Allow pop-ups").
- Map: `app/` names the menu bar icon and its images and script, the menu, the summon key, the
  alerts, the main file's stream and the opens log; the web list names the shared urgency module.
- Env: `FUNTOWN_OPENS` (the app).

**GLOSSARY.** Summon key, Menu bar icon, Alert (decision 06); Open, Wanted open, Working day (of a
test) (decision 13), as those decisions word them, with the summon key as Ctrl+Option+F.

**Docs.** `app/README.md` names the new parts; a CHANGELOG line.

## Testing Decisions

- A good test drives the app as macOS and the user do and looks at what the user would see: the
  icon's state, the menu's lines, the alerts' words, the pane the page opens, the line in the
  opens log. It never asserts on how the main file is written. No test shows a window, puts an
  icon in the menu bar, registers a global key, posts an alert or adds a login item: every app
  launch is hidden (`FUNTOWN_APP_HIDDEN=1`, a temp `--user-data-dir`, a temp `FUNTOWN_OPENS`), and
  the stand-in is the only way in. Browsers run headless.
- Seams, highest first:
  1. **The app, unpacked and hidden, through Playwright's Electron driver**, against the browser
     tests' own server and fake `claude` (the existing app spec's setup). Steer the fake into an
     ask, a stuck character and a burning house; read the stand-in: the icon's state follows
     (calm, ask, stuck, burning; fog after the server is gone 3 s, using a server of the test's
     own that it stops), the menu's lines, one alert per new loud entry with its words, none for
     what was loud at start; an alert's click (by the stand-in) makes the page open that entry's
     pane; the summon key's toggle; each act writes its opens line to the temp file with `how`,
     `loud`, `new` and `until`; the page inside the app has `?app` and no "Allow pop-ups".
  2. **The page in a browser** (Playwright, headless, existing specs' setup): `#need=` opens a
     card's pane, a stuck character's pane and a PR's pane, opens nothing for an unknown key, and
     leaves the address without it; with `?app` the page posts no notification (a stubbed
     `Notification` records none) and hides "Allow pop-ups", and the Work view link and L keep
     `?app`; without it, both behave as today.
  3. **The pure rules** (Vitest, no Electron), as the window rules are tested today: the stream
     parser; the icon's state; the menu model (order, words, at most 10, the fog and calm lines,
     the key's line); the alert rule (first town, new key, changed `since`, tier 4, lost server)
     and the alert words for each kind (the subtitle's severity word, an ask without a card); the
     opens state machine (each `how`, `front`, `new`, `until`, the first activation, an act while
     in front, quit). The urgency tests keep passing against the shared module.
  4. **The carry test** (Vitest): the main file's runtime imports, followed through, are all on
     the carried lists; and **the build check** on the real packed app (not in `npm test`), seen
     to fail first with a page module left off.
- Prior art: `tests/e2e/app.spec.ts` (the hidden app, `electronApp.evaluate`, the recorder of
  links), the page specs in `tests/e2e/` that steer the fake `claude` into cards and stuck
  characters (cards, needs, fire), `tests/window-rules.test.ts`, `tests/town/urgency.test.ts`.
- Each implementer, before reporting a ticket that touches packing, packs once with
  `npm run build-app` and checks that the build check passes; nobody opens the packed app (it
  would show a window and an icon).
- Commands: `npx vitest run` (fast); `npm test` (eslint, build, Vitest, the app's dependencies,
  Playwright with the app's specs); `npm run build-app` (the packed app and its check).

## Out of Scope

- The town's stop sign: the town keeps its stars until the Yard spec (decision 06 "From the
  review", finding 14); only the menu bar's mark is a stop sign now.
- A panel window over full-screen apps, and any promise about Spaces (decision 06, item 1;
  decision 04, item 3).
- Alert actions (buttons, reply), alert sounds, and a page alert's click bringing the window
  forward.
- A count or text beside the icon.
- The count script and the five-day "want to open it" test itself (decision 13: it starts after
  the stretch's last spec).
- An app icon of its own, a Developer ID signature, notarization, a .dmg.
- Changing how held asks count open pages.
- Telling the user, inside the app, to allow alerts in System Settings.
- Esc hiding the window.

## Further Notes

- Every pick is the user's (decisions 04, 06, 13, the review's key, W2, W8, and the gate result)
  except those marked "taken on recommendation" above. No seams were checked with the user (no
  question round in this build); the seams above, taken on recommendation, are the existing
  ones: the hidden app through Playwright's Electron driver, the page's browser specs, and pure
  rules under Vitest.
- Gate result (2026-12-06, the user watching, Focus off): a throwaway packed build with bundle id
  `local.funtown.app`, the free ad-hoc signature and the hardened runtime off, Electron 45.6.1.
  Both test alerts emitted `show` and the user saw them; a click on the second emitted `click`
  and brought the hidden window forward. The chime plays from a hidden window: an AudioContext
  made while hidden ran (`running`, `document.hidden` true) and the user heard it.
- Live checks, by the user at the Mac (each shows something on the screen, so no agent runs
  them):
  1. The summon key registers: after the packed app starts, its right-click menu has no "is
     taken" line, and Ctrl+Option+F from another app brings the window forward; pressed again,
     Funtown hides and the other app has the keyboard.
  2. The icon reads in light and dark menu bars, at 1x and on a Retina screen: calm, ask, stuck
     (a stop sign), burning and fog.
  3. Start at login across a real logout and login: tick Start at login, log out, log in; the
     castle is in the menu bar and the window shows, and System Settings > General > Login Items
     lists Funtown.
  4. An alert's click lands on `#need=`: with the window hidden, an ask arrives; its alert shows
     "<project>: <name> asks" with kind and severity; a click brings the window forward with that
     card open, armed after a second.
