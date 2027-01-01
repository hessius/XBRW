# Several machines at once: switching, themes and parallel brews

Status: agreed, after two rounds on the review page
(`2026-12-24-parallel-machines-visual/`). Built: a theme per machine, and the
switcher on Home. Based on `develop` at `1f668b6`. The rest was read from code, not run
on a machine.

Builds on `2026-10-17-multiple-machines-design.md`, which saved several
machines but kept one link and one brew.

## What was asked for

- Switch machine faster on iPhone.
- Brew on several machines in parallel on iPad, more than two if possible, in
  one window and in several. iPhone Duo if the layout suits it.
- See which machine is which: name clearly shown, and a default theme per
  machine that themes the whole app on iPhone.

## Decided by Jesper, 2026-12-24

- Each pane is a whole phone view, with the number per screen as listed below.
- A pane wears its machine's theme when one was picked by hand. A machine
  without one keeps the app's theme and is marked by its coloured dot.
- Stay connected to every machine by default, with a setting to change it.
- Separate windows are tried, and ship only if they hold up.
- The switcher must not push Home's content down. The wordmark's row shows
  the name of the machine in use, then a round button for each other one.
- Jesper has one machine. A beta tester may have more.

## The switcher on Home, as built

`components/MachineTabs.tsx`, only with two or more machines saved.

- A round button switches in one tap. The name opens the full list.
- Buttons that do not fit become one `+n`, which also opens the list. On a
  393 pt phone two buttons fit.
- Scrolled, only the name is left, because Home's own keys need the width.
- In the side rail the buttons stand under the name, and in a window under
  740 pt tall (an open Duo in landscape) only the name does.
- The recipe count beside the wordmark is not shown with the tabs.
- During a brew a tap says why it cannot switch. A ring for a machine that is
  brewing waits for one session per machine.

## Naming the machine where a brew is about it, as built

Only with two or more machines saved.

- BREW in the editor says `ON KITCHEN` under it, and Home's quick edit button
  says `BREW ON KITCHEN`. The editor's machine chip has the machine's dot. On
  a rail the button keeps one word; the chip or the name on Home is above it.
- The live brew and the bar at the bottom show the machine's dot and name.
- The name belongs to the run, not to the machine in use: `machineId` is
  stamped when the run starts, so a finished brew keeps its machine after a
  switch. One session per machine can build on the same field.

Merging with the iPad branch (`claude/project-thread-u8wi1o`), which names the
app in a window's title bar: that hides the wordmark on Home, and must not hide
the machine tabs.

## The unit: a machine pane

One pane is one machine with its own link, live brew, theme and navigation
position. An iPhone shows one pane. An iPad or an open Duo shows several next to
each other. A separate iPad window shows one. Building the pane once serves
all three.

Panes per screen, at 340 pt or more each: 13-inch 4 in landscape and 3 upright,
11-inch and mini 3 in landscape and 2 upright, Duo open in landscape 2. The app's
own Home, live brew and finished brew were drawn at these widths in a browser
and held together at 344 pt. The editor, sheets and large text were not tried.

## What changes

### 1. Names, themes, switching (no change to the link)

- `SavedMachine` gains an optional `theme: ThemeId`. Absent means the app's
  theme. It must survive `parseSavedMachines` like `colour` does.
- `AppearanceProvider` resolves the theme from the machine in use before
  `appearanceTheme`. `AppearanceScope` can already be nested, which is what lets
  each iPad pane have its own.
- Two machines may share a theme. The name and `machineColours` dot still
  tell them apart; colour is never the only sign.
- `MachineChip` and the hold on `MachineDot` already open the picker. The new
  part is a control that is always visible on Home and in the live brew.

### 2. One session per machine

- `sharedMachine()` and the module state in `hooks/useMachine.ts`
  (`shared`, `sharedPort`, `sharedControls`, the lifecycle and
  `chosenThisSession`) become a registry keyed by device id.
- `BleTransport` already filters frames and disconnects by peripheral id, so
  one instance per machine fits. Scanning stays single: `exclusiveScan`.
- `machineDeviceId` and the three keys beside it describe "the machine in use"
  and are read by importers, hub, Easy Mode and the editor. They stay for the
  focused pane; code inside a pane must take its machine from the pane.
- `machineControlRecovery` holds one marker for the whole app and has to hold
  one per machine. This is the safety record for a motor or water start that
  was not confirmed, so it needs its own tests and a migration.
- `LiveBrewProvider` owns one run and refuses a second. It becomes one run
  per machine, with wake lock, overflow protection, bag tracking and history
  writes checked for two runs at once.
- `holdLinkAcrossAppState` must release and restore every link, keeping the
  ones that are brewing.
- `machineChangeBlocker` stops blocking a switch during a brew, because the
  brew keeps its own session. Forgetting a brewing machine stays blocked.
- The rule that a brew goes to the machine on screen or nowhere is unchanged.

As built, 2026-12-25, from develop 65003abd, tested only with simulated radios:

- `library/machine/machineSessions.ts` holds one session (machine, controls,
  slot port, lifecycle) per saved machine. With fewer than two saved there is
  one session whatever the id in use says, so nothing changes for most people.
- At launch the machine in use is looked for as before. Then one more scan
  finds the others and connects them one at a time. Never while a brew runs.
  `keepMachinesConnected` (Settings, Machines) turns this off.
- A connect for a machine that is not the one in use is bound to that machine
  (`ownStore`): it neither follows a switch nor files its readings elsewhere.
- `BleManager.start` runs once for the app. On iOS a second start replaces the
  central manager and would drop every link.
- `controlRecoveryFor` keeps a marker per machine. One is stored exactly as
  before; several are a JSON list, which an older version refuses and so
  blocks machine use rather than missing one.
- `LiveBrewProvider` mounts one `RunOwner` per machine beside the navigator.
  `useLiveBrew(machine?)` reads one run, `useLiveBrews()` all of them.
- `app/brew.tsx` is pinned to one machine for its whole life, so STOP never
  moves to another machine.
- `brew_running` has a row per brew, with its machine.
- Tools and slot writes still block a switch, because their screens follow the
  machine in use.

### 3. Panes side by side

- Layout reads the window size in 19 files; inside a pane it must
  read the pane. Sheets, overlays and toasts must open inside their pane.
- Expo Router keeps its position in one global store
  (`expo-router/build/global-state/store.js`), and the app navigates through
  the `router` singleton (43 pushes). A pane needs its own small stack behind
  `hooks/steadyRouter.ts`. This is the largest unknown in this part.

As built, 2026-12-25. Seen in a browser at iPad and Duo sizes, never on a device:

- `components/MachineColumns.tsx` stands around the app's first screen and puts
  the columns in Home's place. `machinesSideBySide` (a key on Home, and
  Settings, Machines) asks for them. It is off until asked for, and the key is
  only there with two machines saved and room for two (`machineColumns`).
- Once open the columns stay mounted, be it one at a time, so a narrower window
  or asking for one machine loses no edit and no live brew.
- With more machines than columns, picking one that has none puts it in the
  column it was picked in (`library/panes/arrangement.ts`).
- `components/MachinePane.tsx` gives a column its own native stack inside
  `NavigationIndependentTree`. `useScreenRouter`, `useRouteParams` and
  `useScreenSize` answer for the column, or for the app outside one. A new
  screen must use those three, and be listed in `library/panes/screens.ts`,
  which a test checks against `app/`.
- `PaneSettings` answers `machineDeviceId` and the three keys beside it for the
  column's machine. "The machine in use" is the column touched last. Import
  links, shared pages and notices go there.
- The brew screen is not a modal in a column: that would cover the others.
- What is around the columns, and the status bar, keep the app's own theme.
- To check on an iPad: native stacks side by side, the back swipe in a column
  that is not leftmost, the keyboard over a sheet, and VoiceOver's order.

### 4. Separate windows

- The scene lifecycle is already on (`enableSceneSupport`), with
  `UIApplicationSupportsMultipleScenes` false. Expo's plugin writes the
  manifest itself, so changing it needs a plugin of our own.
- A second scene reuses the React host, so windows share one JavaScript
  runtime, and with it the machine registry.
- `ExpoAppSceneDelegate` starts the same root in every scene. A second Expo
  Router root would overwrite the first one's store, so a second window must
  start a root that holds only a pane.
- Expo forwards each scene's background event as the whole app's. Check that
  closing one window does not make any listener act as if the app had left.
- An Apple forum post reports that the flag also allows a second window on
  iPhone Duo (simulator, iOS 27.1), with no answer from Apple:
  https://developer.apple.com/forums/thread/849892

## Not known until tried on hardware

- How many links an iPad holds. Apple says there is an unpublished limit that
  varies by device: https://developer.apple.com/forums/thread/766537
- Whether two brews streaming at once lose frames, and whether scanning for
  one machine disturbs another that is brewing.
- The earlier spec's own two-machine checks, which its plan still lists as
  not done.
