# 2.4.0 change ledger

RC 1 is for TestFlight testers. These changes are integrated on `develop`;
integration is not release qualification. [Release testing](release-2.4.0-testing.md) is open.

## Getting back to a brew after the link drops

Some testers on iOS lose the connection about a second after a brew starts. The
cause is unknown. The app now reconnects to the same machine and only listens,
so it sends nothing that could disturb the brew. If it cannot get back, the user
can say that the brew finished, and it is logged with planned water and time,
marked as such and kept out of measured averages. The connection log records
why a link dropped. None of this has been proven on a real machine mid-brew:
it is a test, not a fix.

Design: [mid-brew recovery](superpowers/specs/2026-12-22-mid-brew-recovery-design.md).

## Convert a recipe (#309)

New recipe can start from a website, copied text, a photo or a PDF. Reading
happens on the phone. A converted recipe cannot be saved, brewed or written
until the user has checked it. Grind settings suggested for words such as
"medium-coarse" are our own estimates.

Design: [recipe conversion](superpowers/specs/2026-12-22-recipe-conversion-design.md).

## iPad and folding phones (#260)

The app runs as an iPad app in every orientation and window size, and has
landscape and half folded layouts for folding phones. An iPad cannot read or
write recipe cards. Release builds use Xcode 27.2 on EAS, because the folding
support is left out of the app by an iOS SDK older than 27.1.

## Several saved machines

With two or more machines saved, Home switches between them in one tap, each can
have its own theme, and BREW, the live brew and the bottom bar name the machine.
With one machine nothing changes.

Not in RC 1: every saved machine nearby keeps its own connection, so one can
brew while another is picked and started. Settings, Machines turns that off.
Tested only with simulated machines so far.

Not in RC 1 either: on an iPad or an open iPhone Duo, Home has a key that shows
the machines side by side, each with the whole app in a column of its own. Off
until pressed. Seen in a browser only so far.

Design: [parallel machines](superpowers/specs/2026-12-24-parallel-machines-design.md).
