/**
 * When a screen has room for two panes, and how wide each one is.
 *
 * This is the unfolded landscape view of a foldable (#260). It is decided from
 * the space the screen has and never from the device, its orientation lock or
 * a hinge: Split View, a large text size or a keyboard can take the room away
 * on a device that has it, and a tablet has it without folding.
 *
 * All figures are points.
 */

/** The least width, between the side insets, that holds two panes and the rail. */
export const WIDE_MIN_WIDTH = 700;
/** The least height. A phone on its side is wide enough but far too short. */
export const WIDE_MIN_HEIGHT = 480;
/** The strip of actions down the trailing side. */
export const RAIL_WIDTH = 84;

/**
 * The status column of an iPhone Duo, unfolded on its side, as measured in the
 * iOS 27.3 simulator. React Native has no way to ask for it: the safe area says
 * how wide the column is and not how far down the clock and battery reach.
 */
const STATUS_HEIGHT = 98;
/** From the edge of the screen to the middle of the clock. */
const STATUS_CENTRE = 48.5;
const COLUMN_BUTTON = 62;

/** The narrowest phone the library list is designed for. */
const COLLECTION_MIN = 320;
const COLLECTION_MAX = 420;
const COLLECTION_SHARE = 0.4;

const LADDER_MIN = 270;
const LADDER_MAX = 380;
const LADDER_SHARE = 0.36;

export type Box = {width: number; height: number};
export type SideInsets = {left: number; right: number};

/**
 * The usable width when `box` has room for two panes, or null when it does not.
 *
 * Text is part of the room: larger text needs proportionally more width, and
 * without it the screen keeps its one-pane layout, which already copes with
 * every text size. Portrait is excluded because its arrangement has not been
 * designed, not because it could not fit.
 */
export function wideWidth(box: Box, insets: SideInsets, fontScale = 1): number | null {
    const usable = box.width - insets.left - insets.right;
    if (box.width <= box.height || box.height < WIDE_MIN_HEIGHT) return null;
    return usable >= WIDE_MIN_WIDTH * Math.max(1, fontScale) ? usable : null;
}

function share(usable: number, part: number, min: number, max: number): number {
    return Math.round(Math.min(max, Math.max(min, usable * part)));
}

export type RailPlace = {
    /** The strip the rail stands in, measured from the edge of the screen. */
    width: number;
    /** What the rail takes from the content, on top of the side inset. */
    beside: number;
    /** What stays clear above the first action. */
    clearTop: number;
    paddingLeft: number;
    paddingRight: number;
};

/**
 * Where the actions stand, given the trailing side inset.
 *
 * An iPhone Duo puts its clock and battery in a column down the trailing side,
 * and Apple's toolbars continue that column rather than starting a second one
 * beside it. So does the rail, where the inset is a column wide enough to hold
 * it: under the clock, on the clock's own centre line, and at no cost to the
 * content. A camera cutout or a navigation bar is narrower than that, and with
 * those, or no inset at all, the rail stands inside the inset.
 */
export function railPlace(insetRight: number): RailPlace {
    if (insetRight < RAIL_WIDTH) {
        return {
            width: RAIL_WIDTH, beside: RAIL_WIDTH, clearTop: 0, paddingLeft: 8, paddingRight: 8
        };
    }
    const paddingRight = STATUS_CENTRE - COLUMN_BUTTON / 2;
    return {
        width: insetRight, beside: 0, clearTop: STATUS_HEIGHT,
        paddingLeft: insetRight - COLUMN_BUTTON - paddingRight, paddingRight
    };
}

/** The library beside the recipe selected in it. The rest is the recipe's. */
export function homePanes(
    usable: number, rail = RAIL_WIDTH
): {collection: number; detail: number} {
    const collection = share(usable, COLLECTION_SHARE, COLLECTION_MIN, COLLECTION_MAX);
    return {collection, detail: usable - rail - collection};
}

/** The width of the stage ladder beside the live graph. */
export function ladderPane(usable: number): number {
    return share(usable, LADDER_SHARE, LADDER_MIN, LADDER_MAX);
}
