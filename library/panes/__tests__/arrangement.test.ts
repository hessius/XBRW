import {arrange, columnsOf} from "@/library/panes/arrangement";

const saved = ["a", "b", "c", "d"];
const start = (inUse: string, columns: number) => arrange({order: [], inUse}, saved, inUse, columns);

describe("which machine has a column", () => {
    it("fills the columns in the saved order", () => {
        expect(columnsOf(start("a", 3), 3)).toEqual(["a", "b", "c"]);
    });

    it("moves nothing when another machine on screen is put to use", () => {
        const next = arrange(start("a", 3), saved, "c", 3);
        expect(columnsOf(next, 3)).toEqual(["a", "b", "c"]);
    });

    it("gives a machine picked from off screen the column it was picked in", () => {
        const at = arrange(start("a", 2), saved, "b", 2);
        expect(columnsOf(arrange(at, saved, "d", 2), 2)).toEqual(["a", "d"]);
    });

    it("shows the machine in use when only one fits, and the rest where they were after", () => {
        const one = arrange(start("a", 3), saved, "c", 1);
        expect(columnsOf(one, 1)).toEqual(["c"]);
        expect(columnsOf(arrange(one, saved, "c", 3), 3)).toEqual(["a", "b", "c"]);
    });

    it("keeps the machine in use on screen when the window gets narrower", () => {
        const next = arrange(start("d", 4), saved, "d", 2);
        expect(columnsOf(next, 2)).toEqual(["a", "d"]);
    });

    it("drops a forgotten machine and adds a new one at the end", () => {
        const next = arrange(start("a", 4), ["a", "c", "d", "e"], "a", 4);
        expect(columnsOf(next, 4)).toEqual(["a", "c", "d", "e"]);
    });

    it("is the same object when nothing changed, so it can be held as state", () => {
        const now = start("a", 3);
        expect(arrange(now, saved, "a", 3)).toBe(now);
        expect(arrange(now, saved, "a", 2)).toBe(now);
    });
});
