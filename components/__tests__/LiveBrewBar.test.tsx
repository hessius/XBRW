import {act, fireEvent, screen, waitFor} from "@testing-library/react-native";
import {Dimensions} from "react-native";
import React from "react";

import LiveBrewBar from "@/components/LiveBrewBar";
import {sharedSettings} from "@/hooks/useSetting";
import {serialiseSavedMachines} from "@/library/machine/savedMachines";
import {accents} from "@/constants/colors";
import {
    COFFEE_JUDGEMENT_PLACEHOLDER, OVERFLOW_PAUSED_HEADLINE, TEA_JUDGEMENT_PLACEHOLDER
} from "@/constants/brewCopy";
import {plannedSeconds, traceAxisFor} from "@/library/brew/brewShape";
import Pour from "@/library/Pour";
import Recipe, {CUP_TYPE} from "@/library/Recipe";
import {renderWithProviders, SHEET_PRESS_TIMEOUT} from "@/test-utils/render";

let mockPathname = "/";
const mockPush = jest.fn();
let mockRun: object | null = null;
/** Runs on other machines, below the one in use. */
let mockOthers: object[] = [];
const mockDismiss = jest.fn();
const mockPrompt = {
    brew: null as unknown,
    rate: jest.fn(),
    annotate: jest.fn(),
    dismiss: jest.fn(),
    refresh: jest.fn()
};

const BREW = {
    id: "b1",
    recipeUuid: "r1",
    recipeName: "Morning Bloem",
    accent: accents.coffee[1],
    startedAt: 0,
    pouringAt: 1_000,
    endedAt: 873_000,
    outcome: "done",
    failure: null,
    pours: 2,
    waterTotal: 260,
    cupTotal: 244,
    heldSeconds: 0,
    rating: 0,
    note: "",
    pinned: false,
    hasStream: false,
    plan: []
};

// `router` as well as `useRouter`, because the bar's router now comes from
// `steadyRouter`, which wraps both so that whichever door a screen came
// through shares one answer to "what did we just do".
jest.mock("expo-router", () => ({
    usePathname: () => mockPathname,
    router:      {push: mockPush, back: jest.fn(), replace: jest.fn()},
    useRouter:   () => ({push: mockPush, back: jest.fn(), replace: jest.fn()})
}));

jest.mock("@/hooks/useSetting", () =>
    jest.requireActual("@/test-utils/settingsMock").settingsMock());

jest.mock("@/hooks/useLiveBrew", () => ({
    useLiveBrew: () => ({setRatingNoteOpen: jest.fn()}),
    useLiveBrews: () => (mockRun === null ? [] : [mockRun, ...mockOthers])
        .map((run, index) => ({key: `run-${index}`, run, dismiss: () => mockDismiss(run)}))
}));

jest.mock("@/hooks/useRatingPrompt", () => ({
    useRatingPrompt: () => mockPrompt,
    __esModule: true,
    default: () => mockPrompt
}));

function recipe(): Recipe {
    const r = new Recipe();
    r.name = "Ethiopia Guji";
    r.dosage = 18;
    r.pours = [new Pour(1, 40, 93, 40, 0, 0, 20)];
    return r;
}

beforeEach(() => {
    mockOthers = [];
    mockDismiss.mockClear();
    mockPathname = "/";
    mockPush.mockClear();
    mockPrompt.brew = null;
    mockPrompt.rate.mockReset();
    mockPrompt.rate.mockReturnValue(true);
    mockPrompt.annotate.mockClear();
    mockPrompt.dismiss.mockClear();
    mockPrompt.refresh.mockClear();
    mockRun = {
        recipe: recipe(),
        samples: [],
        elapsed: 12,
        phase: {name: "pouring", pour: 1, pours: 1},
        holding: false,
        heldSeconds: 0
    };
});

describe("LiveBrewBar", () => {
    it.each([CUP_TYPE.TEA, CUP_TYPE.XPOD])("sizes the mini trace from the live beverage kind %s", async cupType => {
        const r = recipe();
        r.cupType = cupType;
        r.pours = [new Pour(1, 90, 92, 35, 0, 0, 45)];
        const samples = [
            {at: 0, water: 0, cup: 0, pour: 1},
            {at: 20_000, water: 390, cup: 400, pour: 1},
            {at: 30_000, water: 270, cup: 200, pour: 1}
        ];
        mockRun = {
            recipe: r, samples, elapsed: 30, holding: false, heldSeconds: 0,
            phase: {name: "pouring", pour: 1, pours: 1}
        };
        const {getByTestId} = await renderWithProviders(<LiveBrewBar/>);
        const path = getByTestId("trace-cup").props.d as string;
        const points = [...path.matchAll(/[ML]([0-9.-]+) ([0-9.-]+)/g)];
        const maxV = cupType === CUP_TYPE.TEA ? 400 * 1.02 : 270;
        expect(Number(points[1][2])).toBeCloseTo(34 - 400 / maxV * 34, 1);
        expect(Number(points[2][2])).toBeCloseTo(34 - 200 / maxV * 34, 1);
    });

    it("carries an open automatic pause and the full live axis into its real compact trace", async () => {
        const r = recipe();
        const samples = [
            {at: 0, water: 10, cup: 0, pour: 1},
            {at: 1000, water: 20, cup: 4, pour: 1}
        ];
        const pauseIntervals = [{from: 1700, to: 90_000, pour: 1, reason: "overflow" as const}];
        const bypass = {volume: 20, temperature: 90, delivered: 0,
            startedAt: null, state: "pending" as const};
        mockRun = {
            recipe: r, samples, elapsed: 90, holding: false, heldSeconds: 0,
            phase: {name: "paused", pour: 1, pours: 1, pauseKind: "overflow",
                was: {name: "pouring", pour: 1, pours: 1}},
            pauseIntervals, bypass
        };
        const {getByTestId, getByText, queryByText} = await renderWithProviders(<LiveBrewBar />);
        const band = getByTestId("trace-pause-overflow-0");
        const axis = traceAxisFor(r.pours, samples, plannedSeconds(r.pours), bypass, pauseIntervals);
        expect(Number(band.props.x)).toBeCloseTo(1.7 / axis.maxT * 86);
        expect(Number(band.props.width)).toBeCloseTo(88.3 / axis.maxT * 86);
        expect(Number(band.props.height)).toBe(34);
        expect(getByText(OVERFLOW_PAUSED_HEADLINE)).toBeTruthy();
        expect(queryByText("Grinding")).toBeNull();
    });

    it("names the machine the run is on, not the one in use now", async () => {
        const settings = sharedSettings();
        settings.set("savedMachines", serialiseSavedMachines(["Kitchen", "Bar"].map((id) => ({
            id, label: id, model: "studio", modelString: "", advertisedName: "", serial: ""
        }))));
        settings.set("machineDeviceId", "Bar");
        mockRun = {...mockRun, machineId: "Kitchen"};
        await renderWithProviders(<LiveBrewBar/>);
        expect(screen.getByLabelText("Open the brew on Kitchen")).toBeTruthy();
        settings.set("savedMachines", "");
        settings.set("machineDeviceId", "");
    });

    it("draws a bar per brewing machine, each opening and dismissing its own", async () => {
        const settings = sharedSettings();
        settings.set("savedMachines", serialiseSavedMachines(["Kitchen", "Bar"].map((id) => ({
            id, label: id, model: "studio", modelString: "", advertisedName: "", serial: ""
        }))));
        settings.set("machineDeviceId", "Bar");
        mockRun = {...mockRun, machineId: "Bar"};
        const before = Dimensions.get("window");
        const finished = {...mockRun, machineId: "Kitchen", phase: {name: "done"}};
        mockOthers = [finished];
        await renderWithProviders(<LiveBrewBar/>);

        expect(screen.getAllByRole("button", {name: /^Open the brew/}).map(
            (bar) => bar.props.accessibilityLabel
        )).toEqual(["Open the brew on Bar", "Open the brew on Kitchen"]);
        const bars = () => screen.getByTestId("live-brew-bars").props.style?.flexDirection;
        await act(async () => Dimensions.set({window: {width: 393, height: 852, scale: 3, fontScale: 1}}));
        expect(bars()).toBeUndefined();
        await act(async () => Dimensions.set({window: {width: 834, height: 1210, scale: 2, fontScale: 1}}));
        expect(bars()).toBe("row");
        await fireEvent.press(screen.getByLabelText("Open the brew on Kitchen"));
        expect(mockPush).toHaveBeenCalledWith("/brew?view=1&machineId=Kitchen");
        await fireEvent.press(screen.getByLabelText("Dismiss"));
        expect(mockDismiss).toHaveBeenCalledTimes(1);
        expect(mockDismiss).toHaveBeenCalledWith(finished);

        settings.set("savedMachines", "");
        settings.set("machineDeviceId", "");
        Dimensions.set({window: before});
    });

    it("shows the running brew on any other screen", async () => {
        const {getByText} = await renderWithProviders(<LiveBrewBar />);
        expect(getByText(/ETHIOPIA GUJI/i)).toBeTruthy();
    });

    it("hides itself on the brew screen, which is the same brew at full size", async () => {
        mockPathname = "/brew";
        const {queryByText} = await renderWithProviders(<LiveBrewBar />);
        expect(queryByText(/ETHIOPIA GUJI/i)).toBeNull();
    });

    it("hides on the export screen, which the modal would otherwise cover", async () => {
        mockPathname = "/brewRecord";
        const {queryByText} = await renderWithProviders(<LiveBrewBar />);
        expect(queryByText(/ETHIOPIA GUJI/i)).toBeNull();
    });

    it("hides on the history screen, for the same reason", async () => {
        mockPathname = "/brewHistory";
        const {queryByText} = await renderWithProviders(<LiveBrewBar />);
        expect(queryByText(/ETHIOPIA GUJI/i)).toBeNull();
    });

    it("shows nothing when there is no run", async () => {
        mockRun = null;
        const {queryByText} = await renderWithProviders(<LiveBrewBar />);
        expect(queryByText(/ETHIOPIA GUJI/i)).toBeNull();
        expect(screen.queryByTestId("mini-bar")).toBeNull();
        expect(screen.queryByTestId("rating-bar")).toBeNull();
    });

    it("asks how the last brew was when nothing is running", async () => {
        mockRun = null;
        mockPrompt.brew = BREW;
        await renderWithProviders(<LiveBrewBar />);
        expect(screen.getByTestId("rating-bar")).toBeTruthy();
    });

    it("says nothing about an old brew on the brew screens", async () => {
        mockRun = null;
        mockPrompt.brew = BREW;
        mockPathname = "/brewHistory";
        await renderWithProviders(<LiveBrewBar />);
        expect(screen.queryByTestId("rating-bar")).toBeNull();
    });

    it("lets a live run beat a pending question", async () => {
        mockPrompt.brew = BREW;
        await renderWithProviders(<LiveBrewBar />);
        expect(screen.getByTestId("mini-bar")).toBeTruthy();
        expect(screen.queryByTestId("rating-bar")).toBeNull();
    });

    it("keeps the note sheet up after the rating that opened it", async () => {
        mockRun = null;
        mockPrompt.brew = BREW;
        await renderWithProviders(<LiveBrewBar />);
        await fireEvent.press(screen.getByLabelText("Rate 4 stars"));
        expect(await screen.findByTestId("brew-note-done")).toBeTruthy();
    });

    it.each([undefined, "coffee", "tea"] as const)(
        "keeps the saved %s identity in the global note sheet and saves edits",
        async (beverageKind) => {
            mockRun = null;
            mockPrompt.brew = {...BREW, beverageKind};
            mockPrompt.annotate.mockReturnValue(true);
            const view = await renderWithProviders(<LiveBrewBar />);

            await fireEvent.press(screen.getByLabelText("Rate 4 stars"));
            expect(mockPrompt.rate).toHaveBeenCalledWith(BREW.id, 4);
            mockPrompt.brew = null;
            await view.rerender(<LiveBrewBar />);

            const placeholder = beverageKind === "tea"
                ? TEA_JUDGEMENT_PLACEHOLDER : COFFEE_JUDGEMENT_PLACEHOLDER;
            const field = await screen.findByPlaceholderText(placeholder);
            if (beverageKind === "tea") {
                expect(screen.queryByPlaceholderText(COFFEE_JUDGEMENT_PLACEHOLDER)).toBeNull();
            }
            await fireEvent.changeText(field, "Floral, steep less.");
            await waitFor(async () => {
                await fireEvent.press(screen.getByTestId("brew-note-done"));
                expect(mockPrompt.annotate).toHaveBeenCalledWith(BREW.id, "Floral, steep less.");
            }, {timeout: SHEET_PRESS_TIMEOUT});
        }
    );

    it("does not open the note sheet when a rating write is refused", async () => {
        mockRun = null;
        mockPrompt.brew = BREW;
        mockPrompt.rate.mockReturnValue(false);
        await renderWithProviders(<LiveBrewBar />);

        await fireEvent.press(screen.getByLabelText("Rate 4 stars"));

        expect(screen.queryByTestId("brew-note-done")).toBeNull();
    });

    it("opens the brew once when the bar is tapped twice", async () => {
        // The bar is mounted beside the navigator, so it is on screen almost
        // everywhere and is exactly the sort of thing a finger catches twice.
        // It was the one router caller the guard had missed.
        await renderWithProviders(<LiveBrewBar />);

        const open = screen.getByLabelText("Open the brew");
        await fireEvent.press(open);
        await fireEvent.press(open);

        expect(mockPush).toHaveBeenCalledTimes(1);
        expect(mockPush).toHaveBeenCalledWith("/brew?view=1");
    });
});
