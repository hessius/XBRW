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
With one machine nothing changes. Brewing on several at once is not included.

Design: [parallel machines](superpowers/specs/2026-12-24-parallel-machines-design.md).

## Sending a brew to Beanconqueror (#325)

The finished brew screen now sends its own brew, never the newest one in the
history. On Android, Beanconqueror imported a brew again whenever the system
restarted it, because the link that started it was handed over again. XBRW++ now
starts Beanconqueror first and sends the link second. This is a way around it,
not proven on a phone yet, and a start by any other app's link is not covered.
