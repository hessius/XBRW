import {cameraCorner, hidesStatusBar, NO_CORNER} from "@/library/foldingPhone";

const COVER = {width: 466, height: 678};
const INNER = {width: 951, height: 669};

describe("hidesStatusBar", () => {
    it("hides it on an iPhone Duo, closed and unfolded", () => {
        expect(hidesStatusBar("ios", COVER)).toBe(true);
        expect(hidesStatusBar("ios", INNER)).toBe(true);
        expect(hidesStatusBar("ios", {width: 669, height: 951})).toBe(true);
    });

    it.each([[375, 667], [402, 874], [440, 956], [956, 440], [744, 1133]])(
        "keeps it on an iPhone or iPad of %d by %d", (width, height) => {
            expect(hidesStatusBar("ios", {width, height})).toBe(false);
        }
    );

    it("keeps it on Android, folding or not", () => {
        expect(hidesStatusBar("android", INNER)).toBe(false);
    });
});

describe("cameraCorner", () => {
    it("is as wide as the strip the system keeps, and only at the top", () => {
        const corner = cameraCorner(COVER, 84);
        expect(corner.width).toBe(84);
        expect(corner.height).toBeLessThan(COVER.height / 6);
    });

    it("is nothing when unfolded, or where no strip is kept", () => {
        expect(cameraCorner(INNER, 0)).toEqual(NO_CORNER);
        expect(cameraCorner({width: 669, height: 951}, 0)).toEqual(NO_CORNER);
        // On its side the strip is a side inset like any other.
        expect(cameraCorner({width: 678, height: 466}, 84)).toEqual(NO_CORNER);
    });
});
