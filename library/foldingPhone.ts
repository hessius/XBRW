/**
 * The system's own column on an iPhone Duo, and doing without it.
 *
 * Closed, or unfolded on its side, the Duo stacks its clock and battery down
 * one side of the screen and keeps that side for toolbars. Only two of this
 * app's views have anything to put there, so on the Duo the app hides both and
 * takes the room. What is left to avoid is the outer camera, which is always in
 * its corner.
 *
 * All figures are points.
 */

/**
 * The shorter side of a folding iPhone's screen: 466 closed and 669 open. An
 * iPhone that does not fold is at most 440, and the smallest iPad is 744.
 */
const FOLDING_MIN = 450;
const FOLDING_MAX = 700;

/** What iOS reserves for the outer camera, down from the top, with the clock hidden. */
const CAMERA_CORNER_HEIGHT = 82;

/** Clears the rounded corners, once no status bar holds the content off them. */
export const HIDDEN_STATUS_TOP = 10;

/**
 * Whether to hide the clock and battery.
 *
 * From the size of the screen and never the window: a window gets narrower in
 * Split View. Apple has no way to ask for the device, and says not to.
 */
export function hidesStatusBar(os: string, screen: {width: number; height: number}): boolean {
    const shorter = Math.min(screen.width, screen.height);
    return os === "ios" && shorter >= FOLDING_MIN && shorter <= FOLDING_MAX;
}

export type Corner = {width: number; height: number};

export const NO_CORNER: Corner = {width: 0, height: 0};

/**
 * The top trailing corner to stay out of, on the closed phone.
 *
 * The safe area answers for the camera with a strip down the whole side, which
 * is most of a sixth of the screen for something the size of a button. Headers
 * stay clear of the corner and everything below them has the full width. Held
 * any other way the strip is on another edge, and the safe area is right.
 */
export function cameraCorner(
    window: {width: number; height: number}, insetRight: number
): Corner {
    return window.height > window.width && insetRight > 0
        ? {width: insetRight, height: CAMERA_CORNER_HEIGHT} : NO_CORNER;
}
