import {railRows, type RailAction} from "@/components/ActionRail";

const action = (key: string, extra = false): RailAction =>
    ({key, icon: "brew", label: key, extra, onPress: () => {}});
const ACTIONS = [action("brew"), action("edit"), action("share", true), action("delete", true)];
const MORE = action("more");
const ROW = 50;
/** The space that holds exactly `count` rows and the gaps between them. */
const holding = (count: number) => count * ROW + (count - 1) * 6;
const shown = (space: number) => railRows(ACTIONS, MORE, space, ROW).map(({key}) => key);

describe("what a rail has room for", () => {
    it("shows everything, and no More, when it fits exactly", () => {
        expect(shown(holding(4))).toEqual(["brew", "edit", "share", "delete"]);
    });

    it("puts the last ones under More when it is a point short", () => {
        expect(shown(holding(4) - 1)).toEqual(["brew", "edit", "more"]);
    });

    it("never puts an everyday action away, however short it is", () => {
        expect(shown(0)).toEqual(["brew", "edit", "more"]);
    });
});
