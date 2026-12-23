# 2.3.0 change ledger

2.3.0 is about reliability. These changes are on a development branch;
integration is not release qualification. An iPhone on iOS 27.2.1 has only been
shown to install and open this version. [Release testing](release-2.3.0-testing.md) is open.

## Connection failures say why (#314)

A failed scan or connection now gives its own reason, including Android's
refusal to scan after too many scans, which is not retried. After a failure,
anyone can copy a connection report without turning on Labs. MAC addresses,
device identifiers and serial numbers are shortened in it. The cause of the
original report (Pixel 10 Pro, Android 17) is still unknown.

## One steady stage ladder (#294)

The live brew screen keeps one layout from connecting to the last drop, so the
ladder no longer changes size. A phone test of the first attempt showed two
sizes, and only two of four stages during the brew.

- Pause, Resume, Start and Cancel share one row, so Pause no longer adds one.
- The phase line is drawn in the stage card's place. Each used to hold its own
  height while the other spoke.
- Drawdown and delay are said in the flow row instead of a row held empty for
  them. While they show, they replace the pour rate and the sparkline.
- The ladder gets free height before the chart does, and counts each stage at
  the height its text really needs. It scrolls only when the stages do not fit.
- Finished stages stay lit while bypass water pours. They used to look unstarted.
- The first-brew reminder stays for the whole of that brew, and the overflow
  status keeps its tallest height.

The pause note is said in the stage card and is shorter than before. The chart's
plan line passes behind the temperature labels.

## Shared links can open the app (#177)

The native app claims `https://xbrw.app/import` on iOS and Android. Android's
association file names the key the 2.2.0 APK is signed with, and Apple's names
the team that signs the app. Until both files are published in production and a
new native build is installed, the links open the browser page as before. A link
the app takes but cannot read says so, as the browser page does. Preview and development Android builds have other signing keys and
will not open these links by themselves.

## Builds made with Xcode 27 open

iOS stops an app built with the iOS 27 SDK that does not use the scene
lifecycle, and the first 2.3.0 build crashed at launch for that reason.
`expo-build-properties` now turns on `ios.enableSceneSupport`. Expo SDK 58 does
this by itself, so the setting can go with that upgrade. It changes how iOS
hands links and shares to the app.

## A record of what each brew sent (#251)

Before each upload the connection log records the dose and pour volumes, whether
the brew starts by itself, the machine's last known state and its age, and the
previous upload. What is sent to the machine is unchanged. This is evidence for
the report of a machine brewing the previous recipe, not a fix for it.

## Machine panel buttons work on Android (#314)

Grind, Scale, Pour and A B C · Easy Mode dimmed when tapped on Android and did
nothing. Each was a touchable stack inside a `Pressable`, and the stack took the
tap. The `Pressable` now draws its own pressed look, and a lint rule stops the
nesting from coming back. Release candidate 1 and iOS build 32 do not have this
change.
