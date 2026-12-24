import {allocateBands, BAR_CAP, BAR_FLOOR, BAR_MAX, columnBands, GAP_CAP, GAP_FLOOR,
        GAP_MAX, summaryBands, SUMMARY_BANDS, TRACE_CAP, TRACE_FLOOR,
        TRACE_MAX} from "@/library/brew/bands";

describe("allocateBands", () => {
    it("sits at every floor when there is only just enough room", () => {
        const stages = 9;
        const tight = TRACE_FLOOR + stages * (BAR_FLOOR + GAP_FLOOR);

        expect(allocateBands(tight, stages)).toEqual({
            traceHeight: TRACE_FLOOR, barHeight: BAR_FLOOR, rungGap: GAP_FLOOR,
            scrolls: false
        });
    });

    it("stays at every floor and scrolls when there is not enough room", () => {
        const stages = 9;
        const cramped = TRACE_FLOOR + stages * (BAR_FLOOR + GAP_FLOOR) - 100;

        expect(allocateBands(cramped, stages)).toEqual({
            traceHeight: TRACE_FLOOR, barHeight: BAR_FLOOR, rungGap: GAP_FLOOR,
            scrolls: true
        });
    });

    it("gives the first of the slack to the bars", () => {
        const stages = 4;
        const room = TRACE_FLOOR + stages * (BAR_FLOOR + GAP_FLOOR) + 40;

        expect(allocateBands(room, stages)).toEqual({
            traceHeight: TRACE_FLOOR, barHeight: BAR_FLOOR + 10, rungGap: GAP_FLOOR,
            scrolls: false
        });
    });

    it("counts a rung as at least its text, so every stage it promises is on screen", () => {
        // #294: four stages were promised room at nine points a bar, their
        // text needed nineteen, and the last two were cut off.
        const room = TRACE_FLOOR + 4 * (19 + GAP_FLOOR);

        expect(allocateBands(room, 4, 19)).toEqual({
            traceHeight: TRACE_FLOOR, barHeight: 19, rungGap: GAP_FLOOR, scrolls: false
        });
        expect(allocateBands(room - 1, 4, 19).scrolls).toBe(true);
        // The largest system text is taller than any bar should be.
        expect(allocateBands(900, 4, 60).barHeight).toBe(BAR_MAX);
    });

    it("never grows the trace past its ceiling", () => {
        const stages = 4;
        const room = TRACE_FLOOR + stages * (BAR_FLOOR + GAP_FLOOR) + 400;

        expect(allocateBands(room, stages).traceHeight).toBe(TRACE_MAX);
    });

    it("gives the second of the slack to the trace", () => {
        const stages = 4;
        const bars = stages * (BAR_CAP - BAR_FLOOR);
        const room = TRACE_FLOOR + stages * (BAR_FLOOR + GAP_FLOOR) + bars + 8;

        expect(allocateBands(room, stages)).toMatchObject({
            traceHeight: TRACE_FLOOR + 8, barHeight: BAR_CAP
        });
    });

    it("never grows a bar past its ceiling", () => {
        const stages = 4;
        const room = TRACE_FLOOR + stages * (BAR_FLOOR + GAP_FLOOR) + 400;

        expect(allocateBands(room, stages).barHeight).toBe(BAR_MAX);
    });

    it("gives everything left to the spacing, so nothing is left black", () => {
        const stages = 4;
        const room = TRACE_FLOOR + stages * (BAR_FLOOR + GAP_FLOOR) + 400;
        const bands = allocateBands(room, stages);

        const used = bands.traceHeight
            + stages * (bands.barHeight + bands.rungGap);
        expect(room - used).toBeLessThan(stages);
    });

    it("does not divide by a recipe with no stages", () => {
        expect(allocateBands(600, 0)).toEqual({
            traceHeight: TRACE_MAX, barHeight: BAR_FLOOR, rungGap: GAP_FLOOR,
            scrolls: false
        });
    });

    it("holds each band at its soft cap before any band gets a second helping", () => {
        // Just enough to fill trace, bar and gap to their soft caps and no more.
        const stages = 4;
        const soft = (TRACE_CAP - TRACE_FLOOR)
            + stages * ((BAR_CAP - BAR_FLOOR) + (GAP_CAP - GAP_FLOOR));
        const room = TRACE_FLOOR + stages * (BAR_FLOOR + GAP_FLOOR) + soft;

        expect(allocateBands(room, stages)).toEqual({
            traceHeight: TRACE_CAP, barHeight: BAR_CAP, rungGap: GAP_CAP,
            scrolls: false
        });
    });

    it("gives the second helping to the bars first", () => {
        const stages = 4;
        const soft = (TRACE_CAP - TRACE_FLOOR)
            + stages * ((BAR_CAP - BAR_FLOOR) + (GAP_CAP - GAP_FLOOR));
        const room = TRACE_FLOOR + stages * (BAR_FLOOR + GAP_FLOOR) + soft + 20;
        const bands = allocateBands(room, stages);

        expect(bands.barHeight).toBe(BAR_CAP + 5);
        expect(bands.traceHeight).toBe(TRACE_CAP);
    });

    it("leaves nothing black at four stages on a real phone", () => {
        const bands = allocateBands(600, 4);
        const used = bands.traceHeight + 4 * (bands.barHeight + bands.rungGap);

        expect(600 - used).toBe(0);
        expect(bands).toEqual({
            traceHeight: 300, barHeight: 44, rungGap: 31, scrolls: false
        });
    });

    it("makes the bar the greater part of its own row at every stage count", () => {
        // The fault #88 reported: the bar was 15 pt in an 85 pt row.
        for (const stages of [4, 6, 9, 12]) {
            const bands = allocateBands(600, stages);
            expect(bands.barHeight).toBeGreaterThan(bands.rungGap);
        }
    });

    it("still cannot fill the screen at two stages, and says so by leaving room", () => {
        // Nothing is wrong here: a two-stage ladder thick enough to fill 600 pt
        // would look like a bug. The screen centres what is left.
        const bands = allocateBands(600, 2);
        const used = bands.traceHeight + 2 * (bands.barHeight + bands.rungGap);

        expect(bands).toEqual({
            traceHeight: TRACE_MAX, barHeight: BAR_MAX, rungGap: GAP_MAX,
            scrolls: false
        });
        expect(600 - used).toBe(144);
    });

    // Verified independently in node before the gap floor was restored to the
    // original three points, and pinned as literals: deriving these from the
    // constants would let the whole budget go to zero without a single failure.
    it("allocates a known table with contained rung decorations", () => {
        expect(allocateBands(600, 12)).toEqual({
            traceHeight: 204, barHeight: 28, rungGap: 5, scrolls: false
        });
        expect(allocateBands(500, 9)).toEqual({
            traceHeight: 203, barHeight: 28, rungGap: 5, scrolls: false
        });
    });

    it("restores the three-point gap floor now that markers do not overhang", () => {
        expect(GAP_FLOOR).toBe(3);
        expect(allocateBands(300, 12)).toEqual({
            traceHeight: 120, barHeight: 12, rungGap: 3, scrolls: false
        });
    });

    it("still fits twelve stages without scrolling", () => {
        // #88 was the ladder scrolling when it did not need to. The gap floor
        // must not quietly undo that. 300 is exactly the new floor for twelve.
        expect(allocateBands(300, 12).scrolls).toBe(false);
        expect(allocateBands(380, 12).scrolls).toBe(false);
        expect(allocateBands(600, 12).scrolls).toBe(false);
    });
});

describe("SUMMARY_BANDS", () => {
    // The unbounded band set BrewSummary uses. It has no measured height to
    // divide (it renders inside a ViewShot with fill={false}), so it cannot
    // call allocateBands; it takes the soft caps instead, the thickness and
    // spacing a well-filled ladder settles at on the live screen.

    it("uses the thick soft-cap bar, not the pre-#88 literal", () => {
        // Pinned as a literal: expect(...).toBe(BAR_CAP) would still pass if
        // BAR_CAP went to 0. 28 is #88's thickened bar; 11 was the old value
        // that left the summary drawing thin bars.
        expect(SUMMARY_BANDS.barHeight).toBe(28);
        expect(SUMMARY_BANDS.rungGap).toBe(20);
    });

    it("agrees with the live screen where a ladder is comfortably filled", () => {
        // A four-stage brew given room for them settles at exactly the
        // soft caps, so the summary and the live screen draw the same bars.
        // This is the cross-check that the two paths cannot silently drift:
        // if either the caps or SUMMARY_BANDS moved alone, this would fail.
        const live = allocateBands(392, 4);
        expect(live.barHeight).toBe(SUMMARY_BANDS.barHeight);
        expect(live.rungGap).toBe(SUMMARY_BANDS.rungGap);
    });
});

describe("summaryBands", () => {
    it("keeps today's bands when nothing has been measured", () => {
        expect(summaryBands(0, 4)).toEqual(SUMMARY_BANDS);
    });

    it("keeps today's bands when there is no room to grow", () => {
        // Exactly the height today's bands already need.
        expect(summaryBands(4 * (BAR_CAP + GAP_CAP), 4)).toEqual(SUMMARY_BANDS);
    });

    it("never shrinks below today's bands, however little room there is", () => {
        expect(summaryBands(10, 9)).toEqual(SUMMARY_BANDS);
    });

    it("thickens the bars before it spreads the rungs", () => {
        // Room for eight more points per stage: the bars take it first.
        const bands = summaryBands(4 * (BAR_CAP + GAP_CAP) + 4 * 8, 4);

        expect(bands.barHeight).toBe(BAR_CAP + 8);
        expect(bands.rungGap).toBe(GAP_CAP);
    });

    it("spreads the rungs once the bars are at their ceiling", () => {
        // Far more room than the bars can absorb.
        const bands = summaryBands(4 * (BAR_CAP + GAP_CAP) + 4 * 40, 4);

        expect(bands.barHeight).toBe(BAR_MAX);
        expect(bands.rungGap).toBe(GAP_MAX);
    });

    it("never exceeds the ceilings the live screen obeys", () => {
        const bands = summaryBands(10000, 3);

        expect(bands.barHeight).toBe(BAR_MAX);
        expect(bands.rungGap).toBe(GAP_MAX);
    });

    it("keeps today's bands for a ladder with no stages", () => {
        expect(summaryBands(800, 0)).toEqual(SUMMARY_BANDS);
    });
});

describe("columnBands", () => {
    const TEXT = 15;
    const LINE = 14;
    const used = (bands: {barHeight: number; rungGap: number}, rungs: number) =>
        rungs * (Math.max(bands.barHeight, TEXT) + bands.rungGap + LINE);

    it("fits nine stages in the column of an unfolded phone", () => {
        const bands = columnBands(520, 9, TEXT, LINE);
        expect(bands.scrolls).toBe(false);
        expect(used(bands, 9)).toBeLessThanOrEqual(520);
        expect(bands.rungGap).toBeGreaterThan(GAP_FLOOR);
    });

    it("draws the bars at their ceiling where there is room", () => {
        expect(columnBands(900, 4, TEXT, LINE)).toEqual({
            barHeight: BAR_MAX, rungGap: GAP_MAX, scrolls: false
        });
    });

    it("scrolls when even the floors do not fit", () => {
        expect(columnBands(300, 20, TEXT, LINE)).toEqual({
            barHeight: TEXT, rungGap: GAP_FLOOR, scrolls: true
        });
    });

    it("has bands before anything is measured", () => {
        expect(columnBands(0, 5, TEXT, LINE)).toEqual({...SUMMARY_BANDS, scrolls: false});
    });
});
