# 2.4.0 testing checklist

Record the exact commit, native build, device, system version, machine and
firmware for each result. Automated tests do not qualify Bluetooth hardware.

## Update

- [ ] iPhone: update over 2.3.0. The app opens and the library is intact.
- [ ] iPad: update over the development build. The library is intact.

## Connection drops during a brew

Turn on Labs first: Settings > About XBRW++, tap the version seven times.

- [ ] Brew as usual. If contact is lost, leave the app open for a minute. Record
  whether the stage and water start moving again.
- [ ] No drop: while water is pouring, turn Bluetooth off in the Settings app,
  wait ten seconds, turn it on and return to XBRW++.
- [ ] Record whether the machine beeped, paused or stopped. One beep when the
  coffee is ready is expected after a reconnect.
- [ ] If the app asks whether the brew finished, answer when the machine is done,
  then send the brew to Beanconqueror. Water and time are marked as planned.
- [ ] Settings > Labs > Machine console > Copy session log, before closing the
  app. It can hold the machine's serial number, so never put it in a public issue.

## Convert a recipe (#309)

- [ ] Website, copied text, photo and PDF. Save, Brew and Write stay off until the
  recipe is marked as checked, on a phone and on an iPad.
- [ ] The camera inside the BrewMind builder still works.
- [ ] On Android, BrewMind's Scan the bag opens the camera from Take photo, and
      the gallery from Choose from library, also after backing out of the
      camera (#327, silent in 2.3.0).

## iPad and folding phones (#260)

- [x] iPad Pro 12.9-inch (3rd generation): connects and brews. Reported by the
  maintainer on 2026-12-24, on a development build of 8441e739.
- [ ] Explore recipes in two panes, and the title bar in a small window.
- [ ] iPhone Duo, if a tester has one: half folded layouts appear.

## Several saved machines

- [ ] With two machines saved, switch from Home. The theme and name follow.
- [ ] In an iPad window the machine tabs still show beside the window's buttons.
- [ ] Switching during a brew, or while reconnecting to one, is refused.
