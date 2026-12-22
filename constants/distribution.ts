/**
 * Whether this build may show the "Buy me a coffee" link.
 *
 * Google Play's Payments policy does not let an app lead people to a donation
 * page unless the money goes to a tax-exempt organisation, so the build made
 * for Play sets `EXPO_PUBLIC_DISTRIBUTION=play` and leaves the link out. The
 * App Store and GitHub builds leave the variable unset and keep it.
 */
export function supportLinkAllowed(): boolean {
    return process.env.EXPO_PUBLIC_DISTRIBUTION !== "play";
}
