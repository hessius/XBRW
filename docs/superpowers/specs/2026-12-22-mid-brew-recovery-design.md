# Recovering a brew when the link drops

Status: for 2.4.0. Built, and not yet tried on a real machine. See "As built".

## The report

On iOS, for some users, the link drops about a second after the brew starts
and does not come back. The machine finishes the brew. The app loses the live
view, and the brew cannot be sent to Beanconqueror. It recurs but cannot be
reproduced on demand, and the cause is not known.

## Built first: say why it dropped

iOS gives a domain, code and description for every disconnect, and Android a
status. Both were discarded. They now go in the link history, and the brew
screen offers the connection report to everybody after a lost link.
`CBErrorDomain 6` (timed out) points at the radio; `7` points at the machine
closing the link.

## What happens today

- `Machine.forget()` moves an active brew to `lostContact`, which is terminal.
  `BrewRecorder` writes its record and unsubscribes.
- Nothing reconnects. After a manual connect, `onState` and `onEvent` return
  early because `brewing` is false, so the brew stays lost.
- `canHandOff` refuses `lostContact`, so the brew cannot be sent.
- A BREW after a lost link runs `clearForBrew`, which can send `8022` and
  `40519`. `40519` cancels a running brew.

## Design

### 1. Reconnect without disturbing the brew

- A radio drop after the commit enters a new, non-terminal phase,
  `outOfContact {was, since}`. A disconnect the app asked for does not.
- Connect to the same device id only: no scan, no other saved machine. iOS
  connection attempts do not time out, so one can stay pending; Android retries
  with a growing delay.
- **Listen only.** Subscribe to notifications and send nothing: no `8100`, and
  no `8022` or `40519` from the reconnect. This needs a transport connect
  separate from `Machine.connect`, which always sends the handshake.
- Give up at the time the brew should be over, plus a margin for a slow
  drawdown. That is when `lostContact` is entered.
- While out of contact, Pause and overflow protection are unavailable and say
  so. BREW is refused with an explanation, and an explicit "brew anyway" is the
  only way past.

### 2. Join the brew where it is

| Heard after reconnecting | Phase |
| --- | --- |
| `40510 (n)` | pouring, stage n + 1 |
| state `0x23` | pouring; stage worked out from total water until the next `40510` |
| `40520` | bypass |
| `40511` | settling |
| `40512`, `40513`, `0x24`, `0x41` | done |
| `0x01` | ended while out of contact; go to the backup log |
| `0x1F` | loaded or paused, cannot be told apart; keep listening |

The recorder stays subscribed and records the gap as an interval. The chart
breaks its line there, and stall detection ignores it, as it does a pause. The
water reading appears to be a running total, so the final figures should be
right even when part of the trace is missing.

### 3. Backup log

When reconnecting fails, ask "Did the brew finish?".

- **Yes:** save the recipe's dose, grind, water and planned time, with an
  optional cup weight. Anything measured before the drop is kept.
- **No or dismissed:** the record stays `lostContact`, as now. It can be
  answered later from history.

The brew screen sends the user to the record to answer, because the rating and
the Beanconqueror button are already there. The answer can be changed or taken
back. The brew then counts for the recipe and can be rated.

The record stores the user's answer and leaves the measured figures alone. The
planned ones are worked out from the saved plan when shown or sent. Planned figures stay out of the
measured averages, and the record screen labels them. Beanconqueror gets no
flow trace for the missing part, and its note says which values are planned.

### 4. Survive the app being closed

Write the run to the database while it is going: recipe snapshot, start time,
machine id, and samples every few seconds. On the next launch, an unfinished
run either rejoins or goes to the backup log.

## As built

All four parts are built, before any of the questions below were answered on a
machine. Differences from the design:

- Water that rises after a reconnect places the brew too, not only events and
  states: total water against the plan gives the stage. It is used once.
- Nothing is sent on the rejoined link until the user presses Cancel or Resume,
  or the coffee is ready. Each opens a session with `8100` first. Pause is not
  offered. Overflow protection stays off for the rest of that brew.
- If the machine reports the end but no reading came back, the record is a lost
  brew marked as finished, with planned figures.
- If the first water was missed, the clock's zero is worked out from the plan.
  A brew with a gap counts in the water and cup averages, not in the time ones.
- A brew the app was closed on goes into the history at the next launch, where
  the user can say how it ended. The app does not rejoin it. The launch connect
  still sends `8100`, as it always has.
- The comparison chart draws a straight line across a gap. The others break.

### What to change once the machine has been tested

| Answer | Change |
| --- | --- |
| It refuses a link while brewing | Nothing breaks. `REJOIN_DELAYS_MS` can be longer |
| It is silent without `8100`, and `8100` is harmless | Call `shakeHands` in `Machine.rejoinOnce`, and offer Pause |
| It is silent without `8100`, and `8100` disturbs the brew | Go straight to `lostContact` in `Machine.dropped` |
| The water total restarts after a reconnect | Drop `Machine.placeByWater`, and offset the total in `BrewRecorder` |

## Needs a real machine

1. Does it accept a connection while brewing?
2. Does it send weights and events to a link that has not sent `8100`?
3. If not, does `8100` during a brew do anything besides beep?
4. Is the water reading still the running total after a reconnect?
5. Does it report its state on connect, or only when the state changes?

If 1 is no, only the backup log is possible. If 2 is no, reconnecting depends
on 3.
