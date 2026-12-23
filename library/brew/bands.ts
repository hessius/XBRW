/**
 * How the brew screen's flexible height is shared out.
 *
 * The screen was a stack of constants inside a flexible space: a 150 pt trace,
 * a 120 pt lane and a ladder given `flex: 1` with nothing to grow with, which
 * on a four-stage recipe left roughly 230 pt of black. Every band now has a
 * floor and a cap, and the leftover height is offered to them in order.
 *
 * All figures are points.
 */

/** What the trace keeps however many stages there are, and what it grows to. */
export const TRACE_FLOOR = 120;
export const TRACE_CAP = 200;
export const TRACE_MAX = 300;

/** The rung bars take the first of the slack. */
export const BAR_FLOOR = 9;
export const BAR_CAP = 28;
export const BAR_MAX = 44;

/**
 * Then the rungs spread out.
 *
 * Decorations are contained within `barHeight`, so this floor is visual
 * separation only. Three points is the original pre-notch floor.
 */
export const GAP_FLOOR = 3;
export const GAP_CAP = 20;
export const GAP_MAX = 34;

export type Bands = {
    traceHeight: number;
    barHeight: number;
    rungGap: number;
    /** True when even the floors do not fit, so the ladder must scroll. */
    scrolls: boolean;
};

/**
 * The bar thickness and rung spacing for a ladder that sizes to its content.
 *
 * `allocateBands` shares out a *measured* flexible height, thickening the bars
 * as slack allows. A `BrewSummary` has no such height: it renders inside a
 * `ViewShot` with `fill={false}`, an auto-height container with no slack to
 * divide, so there is nothing to measure and `allocateBands` cannot be called.
 *
 * It still has to look like the same ladder the live screen draws. So it takes
 * the two bands' *soft caps*, the thickness and spacing the live screen holds
 * a comfortably-filled ladder at before it starts spending leftover height on
 * a second helping. At a mid-range phone height a four-to-nine stage brew
 * settles at exactly these values, so the frozen summary and the live screen
 * read as the same app rather than two.
 *
 * Derived from the caps rather than restated as literals, because that drift is
 * precisely the bug this replaces: the summary carried its own `11`/`8` from
 * before #88 thickened the caps to `28`/`20`, so a brew watched with thick bars
 * reopened from history with thin ones.
 */
export const SUMMARY_BANDS = {
    barHeight: BAR_CAP,
    rungGap:   GAP_CAP
} as const;

/**
 * The summary ladder's bands, fitted into whatever height it has been given.
 *
 * `SUMMARY_BANDS` is the unmeasured fallback, not the answer: a summary that
 * has room should look like the live screen, which reaches `BAR_MAX` on a real
 * phone, rather than staying frozen at the soft caps and reading thinner once
 * the brew is over than it did while it ran.
 *
 * Growth only, in the same order `allocateBands` uses: bars before gaps. A
 * ladder with no room keeps today's bands and scrolls, which is what it
 * already does; nothing here can make a summary thinner than it is today.
 *
 * @param ladderHeight the height left for the rungs after everything above
 *                     them, or 0 when nothing has been measured yet
 * @param stages       how many rungs the ladder will draw
 */
export function summaryBands(
    ladderHeight: number, stages: number
): {barHeight: number; rungGap: number} {
    if (stages <= 0 || ladderHeight <= 0) return {...SUMMARY_BANDS};

    let slack = ladderHeight - stages * (BAR_CAP + GAP_CAP);
    if (slack <= 0) return {...SUMMARY_BANDS};

    const barMore = Math.min(BAR_MAX - BAR_CAP, Math.floor(slack / stages));
    slack -= barMore * stages;

    const gapMore = Math.min(GAP_MAX - GAP_CAP, Math.floor(slack / stages));

    return {barHeight: BAR_CAP + barMore, rungGap: GAP_CAP + gapMore};
}

/**
 * The bands of a ladder that has a column of its own, beside the trace.
 *
 * `extra` is what each rung carries besides its bar, such as the line that says
 * how it pours. The gaps grow before the bars: with a line under every bar, a
 * gap is what says which rung the line belongs to. The bars still reach
 * `BAR_CAP` before anything passes its own cap, so a column with room looks
 * like the ladder on a phone.
 *
 * @param height     the measured height of the column
 * @param rungs      how many rungs the ladder will draw, a bypass included
 * @param textHeight the height of a rung's own text, which its row never goes
 *                   below
 */
export function columnBands(
    height: number, rungs: number, textHeight: number, extra: number
): {barHeight: number; rungGap: number; scrolls: boolean} {
    if (rungs <= 0 || height <= 0) return {...SUMMARY_BANDS, scrolls: false};

    // Whole points, as the ladder rounds its rows up.
    let bar = Math.min(BAR_MAX, Math.ceil(Math.max(BAR_FLOOR, textHeight)));
    let gap = GAP_FLOOR;
    let each = Math.floor(height / rungs) - Math.ceil(extra) - bar - gap;
    const scrolls = each < 0;
    const grow = (from: number, cap: number) => {
        const more = Math.max(0, Math.min(cap - from, each));
        each -= more;
        return from + more;
    };
    gap = grow(gap, GAP_CAP);
    bar = grow(bar, BAR_CAP);
    bar = grow(bar, BAR_MAX);
    gap = grow(gap, GAP_MAX);
    return {barHeight: bar, rungGap: gap, scrolls};
}

/**
 * Share `flexHeight` between the trace and the ladder.
 *
 * The ladder is served first. It is the recipe, and it used to come after the
 * trace, which took everything up to its cap and left four stages at the bar
 * floor on a phone with room to spare (#294).
 *
 * @param flexHeight the measured height available to the trace and the ladder
 *                   together, with everything else already taken out
 * @param rungs      how many rungs the ladder will draw, a bypass included
 * @param textHeight the height of a rung's own text. A rung is never shorter
 *                   than this whatever its bar is, so a floor below it promised
 *                   room that was not there and cut the last stages off
 */
export function allocateBands(
    flexHeight: number, rungs: number, textHeight: number = BAR_FLOOR
): Bands {
    if (rungs <= 0) {
        return {
            traceHeight: Math.min(TRACE_MAX, Math.max(TRACE_FLOOR, flexHeight)),
            barHeight: BAR_FLOOR, rungGap: GAP_FLOOR, scrolls: false
        };
    }

    // The row is this tall either way, so the bar may as well fill it.
    const rowFloor = Math.max(BAR_FLOOR, textHeight);
    const bands = {
        traceHeight: TRACE_FLOOR,
        barHeight:   Math.min(BAR_MAX, rowFloor),
        rungGap:     GAP_FLOOR
    };
    let slack = flexHeight - TRACE_FLOOR - rungs * (rowFloor + GAP_FLOOR);
    if (slack < 0) return {...bands, scrolls: true};

    const grow = (band: keyof typeof bands, cap: number, each: number) => {
        const more = Math.max(0, Math.min(cap - bands[band], Math.floor(slack / each)));
        bands[band] += more;
        slack -= more * each;
    };

    // Pass one, in priority order, up to each band's soft cap. The caps are
    // what stop the first band in the queue from taking everything.
    grow("barHeight", BAR_CAP, rungs);
    grow("traceHeight", TRACE_CAP, 1);
    grow("rungGap", GAP_CAP, rungs);

    // Pass two, same order, against hard ceilings. Without it every point the
    // soft caps refused fell out of the bottom of the screen as black (#88).
    grow("barHeight", BAR_MAX, rungs);
    grow("traceHeight", TRACE_MAX, 1);
    grow("rungGap", GAP_MAX, rungs);

    // Anything still left is breathing room. The ladder is centred in it by
    // `BrewStageLadder`: space around well-proportioned content reads as
    // deliberate, where stretched content reads as a fault.
    return {...bands, scrolls: false};
}
