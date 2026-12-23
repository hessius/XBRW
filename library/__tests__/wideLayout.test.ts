import {homePanes, ladderPane, RAIL_WIDTH, railPlace, wideWidth} from "@/library/wideLayout";

const none = {left: 0, right: 0};

describe("wideWidth", () => {
    it.each([
        ["iPhone Duo, with its status column", {width: 951, height: 669}, {left: 0, right: 84}, 867],
        ["the same phone turned round", {width: 951, height: 669}, {left: 84, right: 0}, 867],
        ["an Android foldable", {width: 842, height: 701}, none, 842],
        ["a tablet", {width: 1180, height: 820}, none, 1180]
    ])("takes %s", (_name, box, insets, usable) => {
        expect(wideWidth(box, insets)).toBe(usable);
    });

    it.each([
        ["an ordinary phone", {width: 393, height: 852}],
        ["the phone's cover", {width: 466, height: 678}],
        ["a phone on its side", {width: 932, height: 430}],
        ["unfolded upright, which is not designed", {width: 701, height: 842}],
        ["half of a split screen", {width: 475, height: 669}]
    ])("keeps one pane for %s", (_name, box) => {
        expect(wideWidth(box, none)).toBeNull();
    });

    it("keeps one pane when the text is too large for two", () => {
        expect(wideWidth({width: 951, height: 669}, none, 1.3)).toBe(951);
        expect(wideWidth({width: 951, height: 669}, none, 1.4)).toBeNull();
        // Smaller text does not make a narrow screen a wide one.
        expect(wideWidth({width: 690, height: 600}, none, 0.8)).toBeNull();
    });
});

it.each([700, 867, 1180, 1366])("shares %i points out exactly, the recipe getting the most", (usable) => {
    const {collection, detail} = homePanes(usable);
    expect(collection + detail + RAIL_WIDTH).toBe(usable);
    expect(collection).toBeGreaterThanOrEqual(320 * Math.min(1, usable / 700));
    expect(ladderPane(usable)).toBeLessThan(usable / 2);
});

describe("railPlace", () => {
    it("continues the status column of an iPhone Duo, under its clock", () => {
        const place = railPlace(84);
        expect(place).toMatchObject({width: 84, beside: 0, clearTop: 98});
        // The buttons are centred where the clock is, and as wide as they fit.
        const button = place.width - place.paddingLeft - place.paddingRight;
        expect(place.paddingRight + button / 2).toBe(48.5);
        expect(place.paddingLeft).toBeGreaterThan(0);
    });

    it.each([0, 24, 48])("stands inside a side inset of %d that cannot hold it", (inset) => {
        expect(railPlace(inset)).toMatchObject({
            width: RAIL_WIDTH, beside: RAIL_WIDTH, clearTop: 0
        });
    });

    it("gives the recipe the room the rail no longer takes", () => {
        const usable = 867;
        expect(homePanes(usable, 0).detail - homePanes(usable).detail).toBe(RAIL_WIDTH);
    });
});
