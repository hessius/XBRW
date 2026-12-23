# Foldable screenshots

Photographs every main view in every position of an iPhone Duo simulator, with
demo recipes, brews and a frozen live brew. No machine, account or real library
is involved: `metro.config.js` swaps those modules for `fixtures/`, and only a
build that names it gets them.

Needs a Mac with Xcode 27.1 or newer and its iOS 27.1 simulator runtime,
[duoctl](https://github.com/skarol/duoctl) (`brew install skarol/tap/duoctl`)
and [AXe](https://github.com/cameroncooke/AXe).

```sh
npx expo prebuild --platform ios
EXPO_OVERRIDE_METRO_CONFIG=tools/foldable-shots/metro.config.js \
    npx expo run:ios --configuration Release --device <DUO-UDID>
node tools/foldable-shots/shoot.mjs --udid <DUO-UDID> --out <folder>
```

Add `--pose cover` or `--only home,brew` to retake some; `shots.json` keeps the rest.
`--fullscreen` takes the same pictures with the clock and battery hidden.

`views.mjs` lists the views and the positions. Never install this build on a
phone that holds a real library.
