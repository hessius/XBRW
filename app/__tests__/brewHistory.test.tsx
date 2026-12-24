// app/__tests__/brewHistory.test.tsx
import React from "react";
import {StyleSheet} from "react-native";
import {fireEvent, screen, waitFor, within} from "@testing-library/react-native";

import BrewHistory from "@/app/brewHistory";
import {renderWithProviders, SHEET_PRESS_TIMEOUT} from "@/test-utils/render";
import {FOLDED, fold, halfFold, restoreWindow, setWindow, UNFOLDED, UPRIGHT} from "@/test-utils/foldable";
import {FINISHED_UNSEEN_YES} from "@/constants/brewCopy";
import type {StoredBrew} from "@/library/BrewDatabase";
import {sharedSettings} from "@/hooks/useSetting";

const mockPush = jest.fn();
const mockSetOptions = jest.fn();
const mockJudge = jest.fn();
const mockFinishUnseen = jest.fn();
let mockFilter: string | undefined = undefined;
let mockBrews: StoredBrew[] = [];
let mockRefresh: jest.Mock = jest.fn();
let mockRemove: jest.Mock = jest.fn();
let mockFocusEpoch = 0;

jest.mock("expo-router", () => {
    const actualReact = jest.requireActual("react");
    return {
        router: {push: (...args: unknown[]) => mockPush(...args), back: jest.fn()},
        useLocalSearchParams: () => ({recipeUuid: mockFilter}),
        useNavigation: () => ({setOptions: (...args: unknown[]) => mockSetOptions(...args)}),
        useFocusEffect: (cb: () => void) => {
            const epoch = mockFocusEpoch;
            actualReact.useEffect(() => { cb(); }, [cb, epoch]);
        }
    };
});

// Left at the real default, so the gate assertion below describes what a
// default install draws. brewHistorySelection.test.tsx switches it on.
jest.mock("@/hooks/useSetting", () =>
    require("@/test-utils/settingsMock").settingsMock());

jest.mock("@/hooks/useBrewHistory", () => ({
    useBrewHistory: () => ({
        brews: mockBrews,
        remove: (...args: unknown[]) => mockRemove(...args),
        open: (id: string) => {
            const record = mockBrews.find((brew) => brew.id === id);
            return record === undefined ? null : {record, samples: []};
        },
        refresh: (...args: unknown[]) => mockRefresh(...args)
    }),
    useBrewJudgement: jest.requireActual("@/hooks/useBrewHistory").useBrewJudgement,
    sharedBrewDatabase: () => ({
        judge: (...args: unknown[]) => mockJudge(...args),
        finishUnseen: (...args: unknown[]) => mockFinishUnseen(...args)
    })
}));
jest.mock("@/library/RecipeDatabase", () => jest.fn(() => ({getRecipe: () => null})));

// react-native-gesture-handler's Swipeable is a native-touch-heavy component.
// Under Jest, swipe gestures cannot be fired, so the delete tile is exposed
// directly via its accessible label so tests can reach it without a gesture.
jest.mock("react-native-gesture-handler/ReanimatedSwipeable", () => {
    const actualReact = jest.requireActual("react");
    return {
        __esModule: true,
        default: ({children, renderRightActions}: {
            children: React.ReactNode;
            renderRightActions?: () => React.ReactNode;
        }) => (
            <actualReact.Fragment>
                {children}
                {renderRightActions?.()}
            </actualReact.Fragment>
        )
    };
});

function makeBrews(): StoredBrew[] {
    return [
        {id: "a", recipeUuid: "uuid-1", recipeName: "Ethiopia Guji",
         accent: "#C86A3B", startedAt: 2, endedAt: 3, outcome: "done",
         failure: null, pours: 5, waterTotal: 250, cupTotal: 244,
         heldSeconds: 0, hasStream: true},
        {id: "b", recipeUuid: "uuid-2", recipeName: "Kenya Nyeri",
         accent: "#4A7BC8", startedAt: 1, endedAt: 2, outcome: "done",
         failure: null, pours: 3, waterTotal: 200, cupTotal: 195,
         heldSeconds: 0, hasStream: false}
    ];
}

/**
 * Press a button on the confirmation sheet, retrying until the press lands.
 *
 * The sheet animates in, and while it is animating its button is in the tree
 * and findable but its press is discarded. On an idle machine the animation is
 * over before the next line runs; under load it is not, the press goes nowhere
 * with no error, and the test fails on the assertion afterwards — pointing at
 * the delete rather than at the press that never happened. That is what made
 * this intermittent failure so hard to name.
 *
 * Retrying the press rather than sleeping first, because what is being waited
 * for is the press taking effect, and that is the only honest test of it.
 */
async function pressOnSheet(label: string, landed: () => boolean): Promise<void> {
    // waitFor's own budget, not jest's. The default second is enough on a
    // developer's machine and is not enough on a shared CI runner, where the
    // sheet's entrance animation and a dozen sibling workers share four cores.
    await waitFor(
        async () => {
            if (!landed()) await fireEvent.press(screen.getByLabelText(label));
            expect(landed()).toBe(true);
        },
        {timeout: SHEET_PRESS_TIMEOUT}
    );
}

describe("brew history", () => {
    beforeEach(() => {
        sharedSettings().set("brewHistorySort", "date");
        sharedSettings().set("brewHistorySortDirection", "desc");
        mockFilter = undefined;
        mockBrews = makeBrews();
        mockPush.mockReset();
        mockSetOptions.mockReset();
        mockRefresh = jest.fn();
        mockRemove = jest.fn();
        mockFocusEpoch = 0;
    });

    it("lists every brew when nothing is filtered", async () => {
        const {getByText} = await renderWithProviders(<BrewHistory />);
        expect(getByText("Ethiopia Guji")).toBeTruthy();
        expect(getByText("Kenya Nyeri")).toBeTruthy();
    });

    it("keeps the scoped heading, controls and visible count when filters match nothing", async () => {
        mockFilter = "uuid-2";
        await renderWithProviders(<BrewHistory />);
        await fireEvent.press(screen.getByTestId("history-filter-toggle"));
        await fireEvent.press(screen.getByLabelText("Rated only"));
        expect(screen.getByText("NO MATCHING BREWS")).toBeTruthy();
        expect(screen.getByTestId("history-header-recipe")).toHaveTextContent("Kenya Nyeri");
        // The shared title omits its superscript for zero.
        expect(screen.queryByTestId("screen-title-count")).toBeNull();
        expect(screen.getByLabelText("Rated only")).toBeChecked();
        await fireEvent.press(screen.getByLabelText(/^Sort brew history/));
        expect(screen.getByRole("radio", {name: "Grind"})).toBeTruthy();
        await pressOnSheet("Close", () =>
            screen.queryByRole("radio", {name: "Grind"}) === null);
        await fireEvent.press(screen.getByLabelText("Clear filters"));
        expect(screen.getByTestId("screen-title-count")).toHaveTextContent("1");
        expect(screen.getByLabelText(/^Kenya Nyeri,/)).toBeTruthy();
        expect(screen.queryByLabelText(/^Ethiopia Guji,/)).toBeNull();
    });

    it("combines the two filters and displays only the resulting rows", async () => {
        mockBrews = [
            {...makeBrews()[0], id: "failed", recipeName: "Failed", outcome: "failed", rating: 5},
            {...makeBrews()[0], id: "hand", recipeName: "Hand logged", watched: false, rating: 4},
            {...makeBrews()[1], outcome: "endedOnMachine"}
        ];
        await renderWithProviders(<BrewHistory />);
        await fireEvent.press(screen.getByTestId("history-filter-toggle"));
        await fireEvent.press(screen.getByLabelText("Hide unsuccessful"));
        expect(screen.queryByLabelText(/^Failed,/)).toBeNull();
        expect(screen.getByLabelText(/^Kenya Nyeri,/)).toBeTruthy();
        await fireEvent.press(screen.getByLabelText("Rated only"));
        expect(screen.queryByLabelText(/^Kenya Nyeri,/)).toBeNull();
        expect(screen.getByLabelText(/^Hand logged,/)).toBeTruthy();
        expect(screen.getByTestId("screen-title-count")).toHaveTextContent("1");
    });

    it("orders the rendered rows by snapshot dose and reverses them through the sheet", async () => {
        mockBrews[0].dose = 20;
        mockBrews[1].dose = 12;
        await renderWithProviders(<BrewHistory />);
        const names = () => screen.getAllByLabelText(/^(Ethiopia Guji|Kenya Nyeri),/)
            .map((node) => node.props.accessibilityLabel.split(",")[0]);
        expect(names()).toEqual(["Ethiopia Guji", "Kenya Nyeri"]);
        await fireEvent.press(screen.getByLabelText(/^Sort brew history/));
        await pressOnSheet("Dose", () => sharedSettings().get("brewHistorySort") === "dose");
        await pressOnSheet("Close", () => screen.queryByRole("radio", {name: "Dose"}) === null);
        expect(names()).toEqual(["Kenya Nyeri", "Ethiopia Guji"]);
        await fireEvent.press(screen.getByLabelText(/^Sort brew history/));
        await pressOnSheet("HIGHEST", () =>
            sharedSettings().get("brewHistorySortDirection") === "desc");
        await pressOnSheet("Close", () => screen.queryByRole("radio", {name: "Dose"}) === null);
        expect(names()).toEqual(["Ethiopia Guji", "Kenya Nyeri"]);
    });

    it("covers the content but not the sort sheet for assistive technology, even on empty history", async () => {
        mockBrews = [];
        await renderWithProviders(<BrewHistory />);
        expect(screen.getByText("NO BREWS YET")).toBeTruthy();
        await fireEvent.press(screen.getByLabelText(/^Sort brew history/));
        const content = screen.getByTestId("brew-history-content", {includeHiddenElements: true});
        expect(content.props.accessibilityElementsHidden).toBe(true);
        expect(content.props.importantForAccessibility).toBe("no-hide-descendants");
        expect(screen.getByRole("radio", {name: "Date"})).toBeTruthy();
        await pressOnSheet("Grind", () => sharedSettings().get("brewHistorySort") === "grind");
        await pressOnSheet("COARSEST", () =>
            sharedSettings().get("brewHistorySortDirection") === "desc");
        await pressOnSheet("Close", () =>
            screen.queryByRole("radio", {name: "Grind"}) === null);
        expect(screen.getByTestId("brew-history-content").props.accessibilityElementsHidden).toBe(false);
        expect(screen.getByText("NO BREWS YET")).toBeTruthy();
    });

    it("shows one recipe's brews when reached from that recipe", async () => {
        mockFilter = "uuid-2";
        const {getAllByText, queryByText} = await renderWithProviders(<BrewHistory />);
        // Kenya Nyeri now appears both as the header subtitle and in its row;
        // Ethiopia Guji is filtered out of the list entirely.
        expect(getAllByText("Kenya Nyeri").length).toBeGreaterThan(0);
        expect(queryByText("Ethiopia Guji")).toBeNull();
    });

    it("says so when there is nothing yet", async () => {
        mockBrews = [];
        const {getByText} = await renderWithProviders(<BrewHistory />);
        expect(getByText(/no brews yet/i)).toBeTruthy();
    });

    it("refreshes the list when the screen gains focus", async () => {
        await renderWithProviders(<BrewHistory />);
        // useFocusEffect fires once on mount.
        expect(mockRefresh).toHaveBeenCalledTimes(1);
    });

    it("navigates to the record screen with the id param the record screen reads", async () => {
        // This pins the URL shape so a rename of the query-param on either
        // side would produce a test failure rather than a silent 'brew not
        // found' screen.
        await renderWithProviders(<BrewHistory />);
        // The row's label carries the whole summary, not just the name, so
        // that repeated brews of one recipe are distinguishable to a reader.
        await fireEvent.press(screen.getByLabelText(/^Ethiopia Guji,/));
        expect(mockPush).toHaveBeenCalledWith("/brewRecord?id=a");
    });

    it("draws the app's own pushed-screen header, with its own back key", async () => {
        // The native bar is switched off in `app/_layout.tsx`, not from inside
        // the screen: an effect runs after the first paint, so a screen that
        // hides its own bar gives it one frame to flash. An earlier pass only
        // emptied the bar's *title* from here, which left the bar itself — a
        // blank strip and a system chevron sitting above the app's header.
        await renderWithProviders(<BrewHistory />);
        expect(screen.getByText("Brew history")).toBeTruthy();
        expect(screen.getByTestId("screen-header-back")).toBeTruthy();
    });

    it("does not reach for the native bar's options at all", async () => {
        // The whole bug was a screen trying to dress a bar it should not have
        // had. If this screen starts calling setOptions again, the bar is back.
        await renderWithProviders(<BrewHistory />);
        expect(mockSetOptions).not.toHaveBeenCalled();
    });

    it("counts the brews beside the title", async () => {
        // Two rows are seeded by this suite's fixture.
        await renderWithProviders(<BrewHistory />);
        expect(screen.getByTestId("screen-title-count")).toHaveTextContent("2");
    });

    it("names the recipe when filtered to one, and not when unfiltered", async () => {
        // The recipe subtitle says which recipe the filtered list belongs to.
        // A recipe name is human-typed, so it is Inter prose, not Doto — this
        // asserts it exists, the DotMatrixText rule is enforced by the type of
        // the component it renders through.
        mockFilter = "uuid-2";
        const filtered = await renderWithProviders(<BrewHistory />);
        expect(filtered.getByTestId("history-header-recipe")).toBeTruthy();
        expect(filtered.getByTestId("history-header-recipe")).toHaveTextContent("Kenya Nyeri");
    });

    it("shows no recipe subtitle when nothing is filtered", async () => {
        const {queryByTestId} = await renderWithProviders(<BrewHistory />);
        expect(queryByTestId("history-header-recipe")).toBeNull();
    });

    it("offers selection and sending on a default install", async () => {
        const {getByLabelText} = await renderWithProviders(<BrewHistory />);
        expect(getByLabelText("Edit brews")).toBeTruthy();
        await fireEvent.press(getByLabelText("Edit brews"));
        expect(getByLabelText("Send selected brews to Beanconqueror")).toBeTruthy();
    });

    it("shows a delete tile that opens a confirmation before removing", async () => {
        // The Swipeable is mocked to render its right actions inline, so the
        // "Delete brew" tile is always visible in the test tree.
        await renderWithProviders(<BrewHistory />);

        // There are two delete tiles (one per row); press the first one.
        const tiles = screen.getAllByLabelText("Delete brew");
        await fireEvent.press(tiles[0]);

        // The confirmation sheet must appear before anything is removed.
        expect(mockRemove).not.toHaveBeenCalled();
        expect(screen.getByText(/cannot be undone/i)).toBeTruthy();
    });

    it("deletes only after the explicit confirmation", async () => {
        await renderWithProviders(<BrewHistory />);

        const tiles = screen.getAllByLabelText("Delete brew");
        await fireEvent.press(tiles[0]);

        // The confirmation button names the brew so there is no ambiguity.
        await pressOnSheet("Delete Ethiopia Guji", () => mockRemove.mock.calls.length > 0);

        expect(mockRemove).toHaveBeenCalledWith("a");
    });

    it("does not delete when the user keeps the brew", async () => {
        await renderWithProviders(<BrewHistory />);

        const tiles = screen.getAllByLabelText("Delete brew");
        await fireEvent.press(tiles[0]);

        await fireEvent.press(screen.getByLabelText("Keep this brew"));

        expect(mockRemove).not.toHaveBeenCalled();
    });
});

describe("brew history on an unfolded phone", () => {
    beforeEach(() => {
        setWindow(UNFOLDED);
        sharedSettings().set("brewHistorySort", "date");
        sharedSettings().set("brewHistorySortDirection", "desc");
        mockFilter = undefined;
        mockBrews = makeBrews();
        mockPush.mockReset();
        mockRefresh = jest.fn();
        mockJudge.mockReset();
    });
    afterEach(restoreWindow);

    async function open() {
        await renderWithProviders(<BrewHistory/>);
    }
    const record = () => within(screen.getByTestId("brew-history-record"));

    it("shows a table with the newest brew's record beside it", async () => {
        await open();
        expect(screen.getAllByTestId("brew-table-row")).toHaveLength(2);
        expect(record().getAllByText("Ethiopia Guji").length).toBeGreaterThan(0);
        const list = StyleSheet.flatten(screen.getByTestId("brew-history-content").props.style);
        const shown = StyleSheet.flatten(screen.getByTestId("brew-record-content").props.style);
        expect(shown.marginLeft).toBe(UNFOLDED.width - (list.paddingRight as number));
    });

    it("says unrated and no trace, and gives no nought for a missing dose", async () => {
        await open();
        const row = screen.getAllByTestId("brew-table-row")[1];
        expect(within(row).getByText("UNRATED")).toBeTruthy();
        expect(within(row).getByText("NO TRACE KEPT")).toBeTruthy();
        expect(within(row).queryByText("0 G")).toBeNull();
        expect(row.props.accessibilityLabel).toContain("no trace kept");
    });

    it("changes the record without leaving the table", async () => {
        await open();
        await fireEvent.press(screen.getAllByTestId("brew-table-row")[1]);
        expect(mockPush).not.toHaveBeenCalled();
        expect(record().getAllByText("Kenya Nyeri").length).toBeGreaterThan(0);
    });

    it("keeps the chosen record open when folded, and Back returns to the list", async () => {
        await open();
        await fireEvent.press(screen.getAllByTestId("brew-table-row")[1]);
        const note = record().getByTestId("judgement-note");
        await fold(FOLDED);
        // The same field, so a note half written is still there.
        expect(record().getByTestId("judgement-note")).toBe(note);
        await fireEvent.press(record().getByLabelText("Back"));
        expect(screen.queryByTestId("brew-history-record")).toBeNull();
    });

    it("shows only the list when folded with nothing chosen", async () => {
        await open();
        await fold(FOLDED);
        expect(screen.queryByTestId("brew-history-record")).toBeNull();
    });

    it("saves a rating to the brew shown and reads the table again", async () => {
        await open();
        mockRefresh.mockClear();
        await fireEvent.press(record().getByLabelText("Rate 4 stars"));
        expect(mockJudge).toHaveBeenCalledWith("a", {rating: 4});
        expect(mockRefresh).toHaveBeenCalled();
    });

    const lostPlan = [{pourNumber: 1, volume: 200, temperature: 92, flowRate: 35,
        agitation: 0, pourPattern: 1, pauseTime: 0}] as unknown as StoredBrew["plan"];

    it("says a lost brew finished, and gives no time for it", async () => {
        mockBrews = makeBrews();
        mockBrews[0] = {...mockBrews[0], outcome: "lostContact", plan: lostPlan,
            endedAt: mockBrews[0].startedAt + 65_000, finishedUnseen: {cup: 205}};
        await open();
        const row = screen.getAllByTestId("brew-table-row")[0];
        expect(within(row).getByText("LOST CONTACT, FINISHED")).toBeTruthy();
        expect(within(row).queryByText("STOPPED")).toBeNull();
        expect(within(row).queryByText("1:05")).toBeNull();
        expect(row.props.accessibilityLabel).toContain("lost contact, finished");
        expect(row.props.accessibilityLabel).not.toContain("1:05");
    });

    it("reads the table again once a lost brew is said to have finished", async () => {
        mockBrews = makeBrews();
        mockBrews[0] = {...mockBrews[0], outcome: "lostContact", plan: lostPlan};
        await open();
        expect(within(screen.getAllByTestId("brew-table-row")[0]).getByText("STOPPED")).toBeTruthy();
        await fireEvent.press(record().getByLabelText("Did it finish?"));
        mockRefresh.mockClear();
        await pressOnSheet(FINISHED_UNSEEN_YES, () => mockFinishUnseen.mock.calls.length > 0);
        expect(mockFinishUnseen).toHaveBeenCalledWith("a", expect.anything());
        expect(mockRefresh).toHaveBeenCalled();
    });

    it("keeps the record beside the list while brews are being selected", async () => {
        await open();
        await fireEvent.press(screen.getByLabelText("Edit brews"));
        expect(screen.getByTestId("brew-history-record")).toBeTruthy();
    });
});

it("puts the charts above the table and the rating beside it when half folded", async () => {
    setWindow(UPRIGHT);
    try {
        mockFilter = undefined;
        mockBrews = makeBrews();
        await renderWithProviders(<BrewHistory/>);
        expect(screen.queryByTestId("brew-table-row")).toBeNull();
        await halfFold(true);
        expect(screen.getAllByTestId("brew-table-row")).toHaveLength(2);
        const record = StyleSheet.flatten(screen.getByTestId("brew-record-content").props.style);
        const table = StyleSheet.flatten(screen.getByTestId("brew-history-content").props.style);
        expect(record.height).toBeLessThan(table.paddingTop as number);
        const charts = within(screen.getByTestId("brew-record-content"));
        expect(charts.queryByTestId("judgement-note")).toBeNull();
        const aside = within(screen.getByTestId("brew-record-aside"));
        // Typed but not yet saved, when the phone is flattened again.
        await fireEvent.changeText(aside.getByTestId("judgement-note"), "Too bright");
        mockJudge.mockReset();
        await fireEvent.press(screen.getAllByTestId("brew-table-row")[0]);
        await fold(UNFOLDED);
        expect(mockJudge).toHaveBeenCalledWith("a", {note: "Too bright"});
        expect(screen.getByTestId("judgement-note").props.defaultValue).toBe("Too bright");
    } finally {
        restoreWindow();
    }
});
