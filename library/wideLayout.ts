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

/** The library beside the recipe selected in it. The rest is the recipe's. */
export function homePanes(usable: number): {collection: number; detail: number} {
    const collection = share(usable, COLLECTION_SHARE, COLLECTION_MIN, COLLECTION_MAX);
    return {collection, detail: usable - RAIL_WIDTH - collection};
}

/** The width of the stage ladder beside the live graph. */
export function ladderPane(usable: number): number {
    return share(usable, LADDER_SHARE, LADDER_MIN, LADDER_MAX);
}
