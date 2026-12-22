/**
 * Whether this build may show the "Buy me a coffee" link.
 *
 * Every build shows it by default, the Google Play one included: that is the
 * owner's decision of 22 December 2026. Play's Payments policy only exempts
 * donations to tax-exempt organisations, so Google may object. If it does,
 * building with `EXPO_PUBLIC_DISTRIBUTION=play` leaves the link out.
 */
export function supportLinkAllowed(): boolean {
    return process.env.EXPO_PUBLIC_DISTRIBUTION !== "play";
}
