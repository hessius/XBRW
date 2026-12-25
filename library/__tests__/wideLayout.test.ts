import {
    editorColumns, foldOf, historyPanes, homePanes, ladderPane, machineColumns, RAIL_WIDTH, recordPanes, wideWidth
} from "@/library/wideLayout";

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

describe("foldOf", () => {
    const upright = {width: 669, height: 951};

    it("leaves the bend empty between two equal halves", () => {
        const fold = foldOf(upright, 951, true);
        expect(fold).toEqual({top: 456, bottom: 496, bent: true});
    });

    it("finds the hinge from inside a page that starts below the top", () => {
        expect(foldOf({width: 669, height: 891}, 951, true)).toEqual({top: 396, bottom: 436, bent: true});
    });

    it.each([
        ["flat", upright, false],
        ["on its side", {width: 951, height: 669}, true],
        ["an ordinary phone", {width: 393, height: 852}, true]
    ])("is nothing for %s", (_name, box, half) => {
        expect(foldOf(box, box.height, half)).toBeNull();
    });

    it.each([
        ["an iPad mini", {width: 744, height: 1133}],
        ["an 11-inch iPad", {width: 834, height: 1210}],
        ["a 13-inch iPad", {width: 1032, height: 1376}]
    ])("stacks two halves on %s held upright", (_name, box) => {
        const fold = foldOf(box, box.height, false);
        expect(fold?.bent).toBe(false);
        // To the point: an odd height cannot be halved exactly.
        expect(Math.abs((fold?.top ?? 0) - (box.height - (fold?.bottom ?? 0)))).toBeLessThanOrEqual(1);
    });

    it.each([
        ["two thirds of an 11-inch iPad", {width: 807, height: 834}],
        ["half of a 13-inch iPad", {width: 688, height: 1032}],
        ["a third of a 13-inch iPad", {width: 458, height: 1032}],
        ["an iPad on its side", {width: 1210, height: 834}]
    ])("does not stack %s", (_name, box) => {
        expect(foldOf(box, box.height, false)).toBeNull();
    });

    it("does not stack when the text is too large for two halves", () => {
        expect(foldOf({width: 744, height: 1133}, 1133, false, 1.3)).toBeNull();
    });
});

it.each([700, 867, 1180, 1366])("shares %i points out exactly, the recipe getting the most", (usable) => {
    const {collection, detail} = homePanes(usable);
    expect(collection + detail + RAIL_WIDTH).toBe(usable);
    expect(collection).toBeGreaterThanOrEqual(320 * Math.min(1, usable / 700));
    expect(ladderPane(usable)).toBeLessThan(usable / 2);
});

it("gives a brew's record about two thirds, and the history's list about two fifths", () => {
    const {chart, aside} = recordPanes(951);
    expect(chart + aside).toBe(951);
    expect(chart / 951).toBeCloseTo(2 / 3, 1);
    const {list, detail} = historyPanes(951);
    expect(list + detail).toBe(951);
    expect(list / 951).toBeCloseTo(0.42, 1);
});

it.each([
    ["a 13-inch iPad on its side", 1376 - RAIL_WIDTH, 1, 3],
    ["an iPad mini on its side", 1133 - RAIL_WIDTH, 1, 3],
    ["the same with large text", 1133 - RAIL_WIDTH, 1.3, 2],
    ["an unfolded phone", 867 - RAIL_WIDTH, 1, 2],
    ["a narrow window", 605, 1, 1]
])("gives the editor its columns on %s", (_name, width, fontScale, columns) => {
    expect(editorColumns(width, fontScale)).toBe(columns);
});

describe("machineColumns", () => {
    const none = {left: 0, right: 0};
    it.each([
        ["13-inch iPad on its side", 1376, 1032, 4], ["13-inch iPad upright", 1032, 1376, 3],
        ["11-inch iPad on its side", 1210, 834, 3], ["11-inch iPad upright", 834, 1210, 2],
        ["iPad mini on its side", 1133, 744, 3], ["iPad mini upright", 744, 1133, 2],
        ["open iPhone Duo on its side", 890, 626, 2], ["half an iPad", 600, 1032, 1],
        ["phone upright", 393, 852, 1], ["largest phone on its side", 956, 440, 1],
        ["very wide window", 2560, 1440, 4]
    ])("%s", (_, width, height, columns) => {
        expect(machineColumns({width, height}, none)).toBe(columns);
    });

    it("counts only the width between the side insets", () => {
        expect(machineColumns({width: 700, height: 700}, {left: 0, right: 40})).toBe(1);
    });
});
