# 2.3.0 testing checklist

Record the exact commit, native build, phone, system version, machine and
firmware for each result. Automated tests do not qualify Bluetooth hardware.

## Starting the app on iOS

- [ ] After updating over 2.2.0, the app opens and the recipe library is intact.
- [ ] Share an xBloom link to the app, and open an `xbrw://import` link, with the
  app closed and again with it running. Each opens the import once.
- [ ] Send the app to the background during a brew and return to it.

## Connection failures (#314)

- [ ] iPhone and Android: connect with the machine switched off. The message
  suggests closing the official xBloom app, and Copy connection report appears
  without Labs.
- [ ] Paste the report. It says how many Bluetooth devices were heard, and shows
  no full MAC address, device identifier or serial number.
- [ ] Connect while the official app holds the machine, then again after closing
  it.
- [ ] Android: fail to connect repeatedly until scanning is refused. The message
  says to wait a minute, and connecting works after that.

## Machine panel buttons (#314)

- [ ] Android: with a Studio connected, tap Grind, Scale and Pour in the machine
  panel and on the machine's page. Each opens its tool on the first tap.
- [ ] Android: tap A B C · Easy Mode. The slots open.

## Stage ladder (#294)

- [ ] Brew four stages. All four are visible with thick bars, and nothing in the
  ladder or the chart moves from connecting, sending and grinding to the last
  pour and the drawdown.
- [ ] The drawdown clock and delay appear in the flow row without moving anything.
- [ ] Pause during a pour and during a rest, then resume. Nothing moves, PAUSED
  and its note are fully readable, and the stage comes back.
- [ ] Brew with bypass water, and a recipe with more stages than fit. The ladder
  scrolls to the live stage only when it has to.
- [ ] Repeat the pause on the smallest supported phone and with large text.

## Shared links (#177)

Needs a build made after the native change. The Android check needs the release
signing key, and both need the association files live on `xbrw.app`.

- [ ] Tap an `https://xbrw.app/import?...` link in Notes or Messages with the app
  closed, and again with it open. The import opens once, with coffee details.
- [ ] Tap `https://xbrw.app/import?v=2`. The app says the link is not supported,
  and going back does not reveal a second library screen.
- [ ] Open `https://xbrw.app/`. It stays in the browser.
- [ ] Without the app installed, the link opens the import page.

## Brew record (#251)

- [ ] Brew two different recipes in a row. The connection log has one uploading
  line for each; the second names the first as the previous upload, and what the
  machine pours matches the second.
- [ ] Cancel a recipe that is waiting for start, then brew another. Record what
  the log says and what was poured.
