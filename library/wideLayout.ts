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

/** The least that shows a brew's name, dose, grind, time and rating in one row. */
const HISTORY_MIN = 396;
const HISTORY_MAX = 440;
const HISTORY_SHARE = 0.42;

/** The least that holds the longest export button's label on one line. */
const RECORD_ASIDE_MIN = 290;

const LADDER_MIN = 270;
const LADDER_MAX = 380;
const LADDER_SHARE = 0.36;

/** The strip a half folded phone bends in, half of it on each side of the hinge. */
const FOLD_GAP = 40;
/** The least width that holds the lower half's controls and the rail beside them. */
const STACKED_MIN_WIDTH = 600;

/** A sheet or panel on a wide screen, where the whole width is too much for its rows. */
export const PANEL_WIDTH = 440;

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

/** Where a screen divides: the upper half ends at `top`, the lower starts at `bottom`. */
export type Fold = {top: number; bottom: number};

/**
 * The two halves of a phone standing half folded like a small laptop, or null.
 *
 * The upper half stands up and is for looking at; the lower lies flat and is
 * for touching. Only held this way round: turned on its side the fold runs
 * between the two panes, where `wideWidth` already puts nothing.
 *
 * @param box the screen's own space, which a page sheet starts further down
 */
export function foldOf(box: Box, windowHeight: number, halfFolded: boolean): Fold | null {
    if (!halfFolded || box.height <= box.width || box.width < STACKED_MIN_WIDTH) return null;
    const hinge = windowHeight / 2 - Math.max(0, windowHeight - box.height);
    return {top: Math.round(hinge - FOLD_GAP / 2), bottom: Math.round(hinge + FOLD_GAP / 2)};
}

function share(usable: number, part: number, min: number, max: number): number {
    return Math.round(Math.min(max, Math.max(min, usable * part)));
}

/** The library beside the recipe selected in it. The rest is the recipe's. */
export function homePanes(usable: number): {collection: number; detail: number} {
    const collection = share(usable, COLLECTION_SHARE, COLLECTION_MIN, COLLECTION_MAX);
    return {collection, detail: usable - RAIL_WIDTH - collection};
}

/** The brew history's list beside the record chosen in it, or beside its rating. */
export function historyPanes(usable: number): {list: number; detail: number} {
    const list = share(usable, HISTORY_SHARE, HISTORY_MIN, HISTORY_MAX);
    return {list, detail: usable - list};
}

/** The chart of one brew's record beside its rating and exports. */
export function recordPanes(usable: number): {chart: number; aside: number} {
    const aside = Math.max(RECORD_ASIDE_MIN, Math.round(usable / 3));
    return {chart: usable - aside, aside};
}

/** The width of the stage ladder beside the live graph. */
export function ladderPane(usable: number): number {
    return share(usable, LADDER_SHARE, LADDER_MIN, LADDER_MAX);
}
