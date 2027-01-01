import React from "react";
import {Dimensions, Linking, Platform, processColor, StyleSheet, type StyleProp, type ViewStyle} from "react-native";
import {act, fireEvent, screen, waitFor, within} from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import * as Sharing from "expo-sharing";
import * as viewShotModule from "react-native-view-shot";
import {SafeAreaProvider} from "react-native-safe-area-context";

import Brew from "@/app/brew";
import {SCREEN_PADDING} from "@/constants/layout";
import {HANDOFF_BREW_NOT_SAVED, 
    FIRST_BREW_REMINDER, OVERFLOW_FOREGROUND_CAUTION, OVERFLOW_MANUAL_OVERRIDE,
    PAUSED_NOTE, RATING_CAN_WAIT
} from "@/constants/brewCopy";
import {Providers, renderWithProviders, SHEET_PRESS_TIMEOUT} from "@/test-utils/render";
import {FOLDED, fold, halfFold, restoreWindow, setWindow, UNFOLDED, UPRIGHT} from "@/test-utils/foldable";
import {PAD_UPRIGHT} from "@/test-utils/ipad";
import {resolveAppearance} from "@/constants/colors";
import {resolveAccent} from "@/library/accent";
import type {BrewPhase} from "@/library/machine/Machine";
import type {OverflowSnapshot} from "@/library/brew/OverflowController";
import type {StoredBrew} from "@/library/BrewDatabase";
import {drawdownFrom, drawdownSeconds, type BrewSample} from "@/library/brew/BrewRecord";
import Pour from "@/library/Pour";
import type {BypassView} from "@/library/brew/bypassState";
import Recipe, {CUP_TYPE} from "@/library/Recipe";
import type {QuickEditRecordAdjustments} from "@/library/quickEdit";
import {HANDOFF_TARGETS} from "@/library/brew/handoff/targets";
import type {BagRunRequest} from "@/library/bagRun";

const mockUseKeepAwake = jest.fn();
const mockNotify = jest.fn();

let summaryProps: Record<string, unknown> = {};
jest.mock("@/components/BrewSummary", () => {
    const actual = jest.requireActual("@/components/BrewSummary");
    return {
        __esModule: true,
        ...actual,
        default: (props: Record<string, unknown>) => {
            summaryProps = props;
            return actual.default(props);
        }
    };
});

jest.mock("expo-keep-awake", () => ({
    useKeepAwake: (...args: unknown[]) => mockUseKeepAwake(...args)
}));

jest.mock("@/components/XbrwToast", () => ({
    notify: (notice: unknown) => mockNotify(notice)
}));

// The record the provider writes when a brew finishes; the in-place export
// sources it from the injected store on press.
const record: StoredBrew = {
    id: "brew-1", recipeUuid: "uuid-1", recipeName: "Ethiopia Guji",
    accent: "#C86A3B", startedAt: 0, endedAt: 228_000, outcome: "done",
    failure: null, pours: 1, waterTotal: 250, cupTotal: 244, heldSeconds: 14,
    hasStream: true
};

// Prefixed with `mock` so babel-jest lets the hoisted factory reference them.
let mockPhase: BrewPhase = {name: "pouring", pour: 1, pours: 2};
// The Labs gate, off by default here so the rest of the file describes the
// screen a default install draws.
let mockHandoffEnabled = false;
let mockSamples: BrewSample[] = [];
let mockPauseIntervals: {from: number; to: number; pour: number; reason: "manual" | "overflow"}[] = [];
let mockElapsed = 12;
let mockStageElapsed = 12;
let mockActiveIndex: number | null = 0;
let mockHolding = false;
let mockCanOfferPro = false;
let mockFirstBrewDone = true;
let mockError: string | null = null;
let mockBypass: BypassView | undefined = undefined;
let mockRecord: StoredBrew | undefined = undefined;
let mockStartedAt = 0;
let mockLinkHistory: {at: number; text: string}[] = [];
let mockRunQuickEdit: QuickEditRecordAdjustments | undefined = undefined;
let mockOverflow: OverflowSnapshot | undefined = undefined;
let mockOverflowNow: number | undefined = undefined;
let mockOwnerRecipe: Recipe | undefined = undefined;
let mockBandAllocationArgs: [number, number][] = [];
const mockBrew = jest.fn();
const mockStartBrew = jest.fn();
const mockCancelBrew = jest.fn();
const mockPauseBrew = jest.fn();
const mockResumeBrew = jest.fn();
const mockSwitchToProAndRetry = jest.fn();
const mockFrameLogSince = jest.fn((since: number) => `FRAMES SINCE ${since}`);
const mockStart = jest.fn();
let mockMayStillBeBrewing = false;
let mockListenOnly = false;
const mockStopWaiting = jest.fn();
const mockStartInPro = jest.fn();
let mockView: string | undefined = undefined;
let mockQuickEditAdjustments: string | undefined = undefined;
let mockBagSelection: string | undefined = undefined;
let mockSavedRecipe: Recipe | null = null;

function namedPhase(name: BrewPhase["name"]): BrewPhase {
    if (name === "pouring") return {name: "pouring", pour: 1, pours: 1};
    if (name === "failed") return {name: "failed", reason: "blocked"};
    return {name} as BrewPhase;
}

// The mini bar opens this screen as `/brew?view=1`, with no recipe on the
// route -- the run already holds one. Settable so a test can be that case.
let mockRecipeJSON: string | undefined;

// Build a minimal Recipe for the mock run. Two-pour recipe: pour 1 is 40 ml.
const mockRecipe = (() => {
    const r = new Recipe();
    r.name = "Ethiopia Guji";
    r.pours = [
        new Pour(1, 40, 93, 40, 0, 0, 20),
    ];
    // Deliberately not the default (120), so a hardcoded RPM in the screen
    // would fail the trace-animation test below instead of passing by luck.
    r.grindRPM = 90;
    return r;
})();
const originalRecipeInputs = {
    dosage: mockRecipe.dosage, ratio: mockRecipe.ratio, cupType: mockRecipe.cupType
};

// The real hook, wrapped so a test can see what the screen handed it. The
// flicker reading the recipe's grind speed lives on one line of the screen --
// `useTraceAnimation(phase.name, recipe.grindRPM)` -- and nothing else in this
// file would reveal its loss if that second argument were replaced with a
// literal.
let traceAnimationArgs: unknown[] = [];
jest.mock("@/hooks/useTraceAnimation", () => {
    const actual = jest.requireActual("@/hooks/useTraceAnimation");
    const wrapped = (...args: unknown[]) => {
        traceAnimationArgs = args;
        return actual.useTraceAnimation(...args);
    };
    return {__esModule: true, ...actual, default: wrapped, useTraceAnimation: wrapped};
});

jest.mock("@/library/brew/bands", () => {
    const actual = jest.requireActual("@/library/brew/bands");
    const allocateBands = (...args: [number, number]) => {
        mockBandAllocationArgs.push(args);
        return actual.allocateBands(...args);
    };
    return {__esModule: true, ...actual, allocateBands};
});

// The brew screen now reads its run from useLiveBrew rather than calling
// useBrewRun itself.  The seam moves here so all 17 assertions are preserved.
jest.mock("@/hooks/useLiveBrew", () => {
    const value = () => ({
        run: {
            recipe: mockOwnerRecipe ?? mockRecipe,
            phase: mockPhase,
            samples: mockSamples,
            pauseIntervals: mockPauseIntervals,
            startedAt: mockStartedAt,
            elapsed: mockElapsed,
            stageElapsed: mockStageElapsed,
            activeIndex: mockActiveIndex,
            holding: mockHolding,
            heldSeconds: 0,
            bypass: mockBypass,
            record: mockRecord,
            quickEdit: mockRunQuickEdit,
            overflow: mockOverflow,
            overflowNow: mockOverflowNow,
        },
        start: mockStart,
        startInPro: mockStartInPro,
        dismiss: jest.fn(),
        watch: () => () => {},
        brew: mockBrew,
        startBrew: mockStartBrew,
        cancelBrew: mockCancelBrew,
        pauseBrew: mockPauseBrew,
        resumeBrew: mockResumeBrew,
        canOfferProMode: () => mockCanOfferPro,
        switchToProAndRetry: mockSwitchToProAndRetry,
        error: mockError,
    });
    return {__esModule: true, default: value, useLiveBrew: value};
});

jest.mock("@/hooks/useMachine", () => ({
    __esModule: true,
    savedMachineLink: () => undefined,
    useMachine: () => ({
        machine: {
            isConnected:    () => true,
            onLink:         () => () => undefined,
            get linkHistory() { return mockLinkHistory; },
            frameLogSince:  mockFrameLogSince,
            mayStillBeBrewing: () => mockMayStillBeBrewing,
            get isListenOnly() { return mockListenOnly; },
            stopWaiting:    mockStopWaiting
        },
        status: "connected",
        error: null,
        remembered: null,
        connect: jest.fn(),
        forget: jest.fn()
    })
}));

let mockLabsUnlocked = false;

jest.mock("@/hooks/useSetting", () => {
    const useSetting = (key: string) => {
        if (key === "firstBrewDone") return [mockFirstBrewDone, jest.fn()];
        if (key === "beanconquerorHandoff") return [mockHandoffEnabled, jest.fn()];
        if (key === "labsUnlocked") return [mockLabsUnlocked, jest.fn()];
        return [undefined, jest.fn()];
    };
    return {__esModule: true, default: useSetting, useSetting};
});

// The handoff reaches for the recipe behind the brew to backfill dose, ratio
// and grind. Nothing here is about that lookup, and a real one would open
// SQLite in every test in this file.
jest.mock("@/library/RecipeDatabase", () => jest.fn(() => ({
    getRecipe: jest.fn(() => mockSavedRecipe)
})));

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();

jest.mock("expo-router", () => ({
    router: {back: (...a: unknown[]) => mockBack(...a), push: (...a: unknown[]) => mockPush(...a),
             replace: (...a: unknown[]) => mockReplace(...a)},
    useLocalSearchParams: () => ({
        view: mockView,
        recipeJSON: mockRecipeJSON,
        quickEditAdjustments: mockQuickEditAdjustments,
        bagSelection: mockBagSelection
    }),
    useNavigation: () => ({setOptions: jest.fn()})
}));

beforeEach(() => {
    mockUseKeepAwake.mockClear();
    mockView = undefined;
    mockQuickEditAdjustments = undefined;
    mockBagSelection = undefined;
    mockSavedRecipe = null;
    mockRecipeJSON = JSON.stringify({
        name: "Ethiopia Guji",
        pours: [{pourNumber: 1, volume: 40, temperature: 93,
                 flowRate: 40, agitation: 0, pourPattern: 0, pauseTime: 20}]
    });
    mockStart.mockClear();
    mockStartInPro.mockClear();
    mockBrew.mockClear();
    mockStartBrew.mockClear();
    mockCancelBrew.mockClear();
    mockPauseBrew.mockClear();
    mockResumeBrew.mockClear();
    mockSwitchToProAndRetry.mockClear();
    mockStart.mockClear();
    mockPush.mockClear();
    mockBack.mockClear();
    mockPhase = {name: "pouring", pour: 1, pours: 2};
    Object.assign(mockRecipe, originalRecipeInputs);
    mockRecipe.pours = [
        new Pour(1, 40, 93, 40, 0, 0, 20),
    ];
    mockSamples = [];
    mockPauseIntervals = [];
    mockElapsed = 12;
    mockStageElapsed = 12;
    mockActiveIndex = 0;
    mockHolding = false;
    mockCanOfferPro = false;
    mockFirstBrewDone = true;
    mockHandoffEnabled = false;
    mockError = null;
    traceAnimationArgs = [];
    mockBypass = undefined;
    mockRecord = undefined;
    mockStartedAt = 0;
    mockLinkHistory = [];
    mockRunQuickEdit = undefined;
    mockOverflow = undefined;
    mockOverflowNow = undefined;
    mockOwnerRecipe = undefined;
    delete mockRecipe.overflowProtection;
    mockRecipe.cupType = originalRecipeInputs.cupType;
    mockBandAllocationArgs = [];
    mockFrameLogSince.mockClear();
    mockNotify.mockClear();
    (Clipboard.setStringAsync as jest.Mock).mockClear();
});

// The done branch: a finished brew, drawn in its scroller. A shared entry so
// the height and export tests do not each restate the same two mocks.
async function drawDone() {
    mockPhase = {name: "done"} as BrewPhase;
    mockActiveIndex = 1;
    return renderWithProviders(<Brew />);
}

describe("brew route", () => {
    it.each<[string, BagRunRequest]>([
        ["null", {kind: "explicit", bagId: null}],
        ['"bag-a"', {kind: "explicit", bagId: "bag-a"}],
        ["{}", {kind: "invalid", reason: "Invalid bag selection."}]
    ])("passes the transient bag request %s to the accepted owner", async (raw, expected) => {
        mockBagSelection = raw;
        await renderWithProviders(<Brew/>);
        expect(mockStart).toHaveBeenCalledWith(expect.any(Recipe), undefined, expected);
    });

    it("does not attribute or start a viewed brew even with a bag route parameter", async () => {
        mockView = "1";
        mockBagSelection = '"bag-a"';
        await renderWithProviders(<Brew/>);
        expect(mockStart).not.toHaveBeenCalled();
        expect(mockStartInPro).not.toHaveBeenCalled();
    });

    it.each(["completion", "failure"])("freezes only the actual live image subtree until %s, then captures the new appearance", async (ending) => {
        const light = {theme: "light", recipeColours: "themed"} as const;
        const blue = {theme: "blue", recipeColours: "original"} as const;
        const {mockCapture} = viewShotModule as unknown as {mockCapture: jest.Mock};
        const originalCapture = mockCapture.getMockImplementation();
        mockCapture.mockClear();
        let release!: (uri: string) => void;
        let reject!: (error: Error) => void;
        mockCapture.mockImplementation(() => new Promise<string>((resolve, fail) => {
            release = resolve;
            reject = fail;
        }));
        mockPhase = {name: "done"};
        mockActiveIndex = 1;
        mockRecord = record;
        mockSamples = [{at: 0, water: 0, cup: 0, pour: 1}, {at: 10_000, water: 40, cup: 30, pour: 1}];
        const historyStore = {all: () => [record], samples: () => mockSamples};
        const draw = (choice: typeof light | typeof blue) => (
            <Providers appearance={choice}><Brew historyStore={historyStore}/></Providers>
        );
        const capturedColours = () => within(screen.getByTestId("viewshot"))
            .getAllByTestId(/./)
            .map(node => ({style: node.props.style, fill: node.props.fill, stroke: node.props.stroke}));
        try {
            const tree = await renderWithProviders(draw(light));
            const shot = screen.getByTestId("viewshot");
            const summary = screen.getByTestId("brew-capture");
            const initial = capturedColours();
            await fireEvent.press(screen.getByLabelText("Save as image"));
            await waitFor(() => expect(mockCapture).toHaveBeenCalled());
            await tree.rerender(
                <Providers appearance={{theme: "magenta", recipeColours: "themed"}}>
                    <Brew historyStore={historyStore}/>
                </Providers>
            );
            expect(capturedColours()).toEqual(initial);
            await tree.rerender(draw(blue));
            expect(screen.getByTestId("brew-screen")).toHaveStyle({
                backgroundColor: resolveAppearance(blue).palette.base
            });
            expect(screen.getByTestId("viewshot")).toBe(shot);
            expect(screen.getByTestId("brew-capture")).toBe(summary);
            expect(capturedColours()).toEqual(initial);
            expect(screen.getByTestId("brew-capture")).toHaveStyle({
                backgroundColor: resolveAppearance(light).palette.base
            });
            await act(() => {
                if (ending === "failure") reject(new Error("capture failed"));
                else release("file:///first.png");
            });
            await waitFor(() => expect(screen.getByTestId("brew-capture")).toHaveStyle({
                backgroundColor: resolveAppearance(blue).palette.base
            }));
            const current = capturedColours();
            expect(screen.getByTestId("brew-capture")).toBe(summary);
            expect(current).not.toEqual(initial);
            await fireEvent.press(screen.getByLabelText("Save as image"));
            await waitFor(() => expect(mockCapture).toHaveBeenCalledTimes(2));
            expect(capturedColours()).toEqual(current);
            await act(() => release("file:///second.png"));
            await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledWith(
                "file:///second.png", expect.objectContaining({mimeType: "image/png"})
            ));
            expect(mockStart).toHaveBeenCalledTimes(1);
            expect(record.accent).toBe("#C86A3B");
            if (ending === "failure") expect(mockNotify).toHaveBeenCalledWith({
                tone: "error", message: "Could not create this image. Please try again."
            });
        } finally {
            mockCapture.mockReset().mockImplementation(originalCapture!);
        }
    });

    it("warms the live plan toward the displayed identity rather than the stored colour", async () => {
        const choice = {theme: "light", recipeColours: "themed"} as const;
        const appearance = resolveAppearance(choice);
        const ink = appearance.recipe(resolveAccent(mockRecipe)).ink;
        mockPhase = namedPhase("grinding");
        const tree = await renderWithProviders(
            <Providers appearance={choice}><Brew/></Providers>
        );
        // No water samples yet: fit the whole plan breath on the bare chart,
        // including its trough, rather than a water wash which is not drawn.
        const expected = appearance.chartInk(ink, [appearance.palette.base], 3.05, 0.45);
        expect(tree.getByTestId("trace-plan").props.stroke).toEqual(
            expect.objectContaining({payload: processColor(expected)})
        );
    });

    it.each([false, true])("shows the finished grind with mini-player reopening %s", async (reopened) => {
        mockView = reopened ? "1" : undefined;
        if (reopened) mockRecipeJSON = undefined;
        mockRecord = {...record, grinderUsed: true, grindSize: 53, dialAfter: 53,
                      adjustedFromGrind: 48};
        await drawDone();

        const capture = within(screen.getByTestId("brew-capture"));
        expect(capture.getAllByText("GRIND")).toHaveLength(1);
        expect(capture.getByText("53")).toBeOnTheScreen();
        expect(capture.getByText("RECIPE 48")).toBeOnTheScreen();
        expect(capture.queryByTestId("figures-grind-outline")).toBeNull();
        if (reopened) expect(mockStart).not.toHaveBeenCalled();
    });

    it("shows the active owner's recipe and saved inputs when reopened without route data", async () => {
        mockView = "1";
        mockRecipeJSON = undefined;
        mockRecipe.dosage = 16;
        mockRecipe.ratio = 17;
        mockRunQuickEdit = {adjustedFromDose: 15, adjustedFromRatio: 16};

        await renderWithProviders(<Brew />);

        expect(screen.getByLabelText("Recipe dose, 16 grams, saved recipe 15 grams"))
            .toBeOnTheScreen();
        expect(screen.getByLabelText("Recipe ratio, 1 to 17, saved recipe 1 to 16"))
            .toBeOnTheScreen();
        expect(screen.getByText("16 G")).toBeOnTheScreen();
        expect(screen.getByText("1:17")).toBeOnTheScreen();
        expect(screen.getByText("RECIPE 15")).toBeOnTheScreen();
        expect(mockStart).not.toHaveBeenCalled();
    });

    it("captures finished record inputs instead of the run's changed recipe", async () => {
        mockRecord = {...record, dose: 15, ratio: 16};
        mockRecipe.dosage = 20;
        mockRecipe.ratio = 18;
        mockRunQuickEdit = {adjustedFromDose: 19, adjustedFromRatio: 17};
        await drawDone();

        const capture = within(screen.getByTestId("brew-capture"));
        expect(capture.getByLabelText("Recipe dose, 15 grams")).toBeOnTheScreen();
        expect(capture.getByLabelText("Recipe ratio, 1 to 16")).toBeOnTheScreen();
        expect(capture.getByText("15 G")).toBeOnTheScreen();
        expect(capture.getByText("1:16")).toBeOnTheScreen();
        expect(capture.queryByText("20 G")).toBeNull();
        expect(capture.queryByText("1:18")).toBeNull();
        expect(capture.queryByTestId("brew-recipe-dose-comparison")).toBeNull();
        expect(screen.getAllByTestId("brew-recipe-context")).toHaveLength(1);
    });

    it("does not fill a finished record's missing ratio from the active recipe", async () => {
        mockRecord = {...record, dose: 15};
        mockRecipe.dosage = 20;
        mockRecipe.ratio = 18;
        await drawDone();

        const capture = within(screen.getByTestId("brew-capture"));
        expect(capture.getByText("15 G")).toBeOnTheScreen();
        expect(capture.queryByTestId("brew-recipe-ratio")).toBeNull();
        expect(capture.queryByText("1:18")).toBeNull();
    });

    it.each(["pouring", "failed", "done"] as const)(
        "shows planned inputs during %s before a record is published, not measured yield",
        async (name) => {
            mockPhase = namedPhase(name);
            mockRecipe.dosage = 15;
            mockRecipe.ratio = 16;
            mockSamples = [{at: 12_000, water: 120, cup: 90, pour: 1}];

            await renderWithProviders(<Brew />);

            expect(screen.getByText("15 G")).toBeOnTheScreen();
            expect(screen.getByText("1:16")).toBeOnTheScreen();
            expect(screen.getByLabelText("Recipe ratio, 1 to 16")).toBeOnTheScreen();
            expect(screen.getAllByTestId("brew-recipe-context")).toHaveLength(1);
        }
    );

    it("keeps tea leaf dose independent of yield and hides coffee ratio", async () => {
        mockRecipe.cupType = CUP_TYPE.TEA;
        mockRecipe.dosage = 5;
        mockRecipe.ratio = 18;
        mockSamples = [{at: 12_000, water: 45, cup: 40, pour: 1}];

        await renderWithProviders(<Brew />);

        expect(screen.getByText("5 G")).toBeOnTheScreen();
        expect(screen.getByText("LEAF")).toBeOnTheScreen();
        expect(screen.queryByText("1:18")).toBeNull();
        expect(screen.queryByText("DRAWDOWN")).toBeNull();
        expect(screen.queryByText("DELAY")).toBeNull();
    });

    it("uses finished tea identity even when the owner's recipe is coffee", async () => {
        mockRecord = {...record, beverageKind: "tea", dose: 5, ratio: 18,
            grinderUsed: false, drawdownAt: 0};
        await drawDone();
        expect(screen.getByText("LEAF")).toBeOnTheScreen();
        expect(screen.getByText("HOW WAS THE TEA")).toBeOnTheScreen();
        for (const label of ["GRIND", "OFF", "RATIO", "DRAWDOWN", "DELAY"]) {
            expect(screen.queryByText(label)).toBeNull();
        }
        expect(screen.getByLabelText("Save as image")).toBeTruthy();
        expect(screen.getByLabelText("Export the data")).toBeTruthy();
        expect(screen.queryByLabelText(HANDOFF_TARGETS[0].buttonLabel)).toBeNull();
    });

    it.each(["coffee", undefined] as const)(
        "keeps finished %s identity when the current recipe is tea",
        async (beverageKind) => {
            mockRecipe.cupType = CUP_TYPE.TEA;
            mockRecord = {...record, beverageKind, dose: 15, ratio: 16};
            await drawDone();
            expect(screen.getByText("HOW WAS IT")).toBeTruthy();
            expect(screen.getByText("DOSE")).toBeTruthy();
            expect(screen.getByText("1:16")).toBeTruthy();
            expect(screen.queryByText("LEAF")).toBeNull();
        }
    );

    it("retains context rows and spacing from pouring through settling", async () => {
        mockRecipe.dosage = 16;
        mockRecipe.ratio = 17;
        mockRunQuickEdit = {adjustedFromDose: 15, adjustedFromRatio: 16};
        const rendered = await renderWithProviders(<Brew />);
        const rowCount = screen.getAllByTestId("brew-recipe-row").length;
        expect(screen.getByTestId("brew-recipe-context"))
            .toHaveStyle({marginBottom: 8, gap: 6});
        expect(screen.getByTestId("brew-recipe-context").parent)
            .toHaveStyle({flex: 1, gap: 0});
        expect(screen.getByTestId("brew-band-region").parent)
            .toBe(screen.getByTestId("brew-recipe-context").parent);

        mockPhase = {name: "settling"};
        await rendered.rerender(<Brew />);

        expect(screen.getAllByTestId("brew-recipe-row")).toHaveLength(rowCount);
        expect(screen.getByTestId("brew-recipe-context"))
            .toHaveStyle({marginBottom: 8, gap: 6});
        expect(screen.getByText("16 G")).toBeOnTheScreen();
        expect(screen.getByText("1:17")).toBeOnTheScreen();
    });

    it.each([
        "waking", "sending", "readyToStart", "armed", "pressPlay",
        "grinding", "pouring", "bypass", "settling"
    ] as const)("keeps the screen awake during %s", async (phaseName) => {
        mockPhase = namedPhase(phaseName);
        await renderWithProviders(<Brew />);
        expect(mockUseKeepAwake).toHaveBeenCalled();
        expect(mockUseKeepAwake.mock.calls.every((call) => call.length === 0)).toBe(true);
    });

    it.each(["idle", "done", "cancelled", "failed", "lostContact"] as const)(
        "releases the wake lock during %s",
        async (phaseName) => {
            mockPhase = namedPhase(phaseName);
            await renderWithProviders(<Brew />);
            expect(mockUseKeepAwake).not.toHaveBeenCalled();
        }
    );

    it("draws the trace, the figures and the ladder", async () => {
        const {getByLabelText, getAllByText, getByTestId} = await renderWithProviders(<Brew />);
        expect(getByLabelText("Brew trace, 93 degrees")).toBeTruthy();
        // Two of them now: the figures row above and the trace's own legend
        // below it. Pinned at two rather than "at least one", which would also
        // hold if the figures row vanished entirely.
        expect(getAllByText("WATER")).toHaveLength(2);
        expect(getByTestId("ladder")).toBeTruthy();
    });

    it("subtracts the rendered band gap before allocating the brew bands", async () => {
        const {getByTestId} = await renderWithProviders(<Brew />);
        const region = getByTestId("brew-band-region");

        expect(StyleSheet.flatten(region.props.style).gap).toBe(13);

        await fireEvent(region, "layout", {
            nativeEvent: {layout: {height: 400}}
        });

        await waitFor(() =>
            expect(mockBandAllocationArgs.at(-1)?.slice(0, 2))
                .toEqual([387, mockRecipe.pours.length])
        );
    });

    it("clamps the usable band height at zero before allocating", async () => {
        const {getByTestId} = await renderWithProviders(<Brew />);

        await fireEvent(getByTestId("brew-band-region"), "layout", {
            nativeEvent: {layout: {height: 8}}
        });

        await waitFor(() =>
            expect(mockBandAllocationArgs.at(-1)?.slice(0, 2))
                .toEqual([0, mockRecipe.pours.length])
        );
    });

    it("feeds the trace the recipe's own grind speed, not a fixed number", async () => {
        // The whole point of the flicker reading the burr is that it reads
        // *this* recipe's burr. Asserted against the fixture's own value
        // (90, not the 120 default) so a screen that hardcodes 120 fails
        // this test instead of passing by coincidence.
        await renderWithProviders(<Brew />);
        expect(traceAnimationArgs[1]).toBe(mockRecipe.grindRPM);
    });

    it("offers CANCEL while the machine is running", async () => {
        const {getByLabelText} = await renderWithProviders(<Brew />);
        expect(getByLabelText("Cancel")).toBeTruthy();
    });

    it("keeps CANCEL clear of a three-button navigation bar", async () => {
        // Android 15+ draws the app under the navigation bar, and this screen
        // reaches the bottom of the display, so the actions only clear the
        // bar if the screen pads by the inset. 48 is the three-button bar,
        // taller than the 34 the shared providers model an iPhone with.
        const threeButton = {
            frame:  {x: 0, y: 0, width: 412, height: 915},
            insets: {top: 32, left: 0, right: 0, bottom: 48}
        };
        await renderWithProviders(
            <SafeAreaProvider initialMetrics={threeButton}><Brew /></SafeAreaProvider>
        );
        // Presence only: a test renderer has no navigation bar to hide
        // behind. The padding is what keeps CANCEL above it on a phone.
        expect(screen.getByLabelText("Cancel")).toBeOnTheScreen();
        const style = StyleSheet.flatten(screen.getByTestId("brew-screen").props.style);

        expect(style.paddingBottom).toBe(SCREEN_PADDING + 48);
    });

    it("keeps the title and the close chevron clear of the Android status bar", async () => {
        // Owner screenshot, 2026-10-19: on Android the dot-matrix title and
        // the chevron were drawn over the clock. Android's modal is a full
        // page; iOS presents a sheet below the status bar, so it adds nothing.
        const withStatusBar = {
            frame:  {x: 0, y: 0, width: 412, height: 915},
            insets: {top: 32, left: 0, right: 0, bottom: 48}
        };
        await renderWithProviders(
            <SafeAreaProvider initialMetrics={withStatusBar}><Brew /></SafeAreaProvider>
        );
        const style = StyleSheet.flatten(screen.getByTestId("brew-screen").props.style);

        expect(style.paddingTop).toBe(SCREEN_PADDING + (Platform.OS === "android" ? 32 : 0));
    });

    it("shows the refusal in amber, with the recipe's own volume", async () => {
        mockPhase = {name: "failed", reason: "blocked", detail: "The tank is low."} as BrewPhase;
        const {getByText} = await renderWithProviders(<Brew />);
        expect(getByText("NOT ENOUGH WATER FOR THIS BREW")).toBeTruthy();
        expect(getByText(/this recipe's 40 ml/)).toBeTruthy();
        expect(getByText(/No recipe was sent/)).toBeTruthy();
        expect(getByText(/still in the hopper/)).toBeTruthy();
    });

    it("asks for a brew when opened normally", async () => {
        await renderWithProviders(<Brew />);
        expect(mockStart).toHaveBeenCalled();
    });

    it.each([
        ["malformed JSON", "{"],
        ["a non-object payload", "1"],
        ["an array", "[1]"],
        ["a non-integer dose", JSON.stringify({dose: 20.5, ratio: 18})],
        ["a ratio that is not a half point", JSON.stringify({dose: 20, ratio: 18.25})],
        ["an unknown key", JSON.stringify({dose: 20, futureKnob: 1})],
    ])("starts the adjusted recipe without record metadata for %s", async (_name, payload) => {
        const saved = new Recipe();
        saved.uuid = "quick-route";
        saved.dosage = 18;
        saved.ratio = 16;
        saved.autoFixPourVolumes();
        const adjusted = new Recipe();
        adjusted.name = "Quick Ethiopia";
        adjusted.uuid = "quick-route";
        adjusted.dosage = 20;
        adjusted.ratio = 18;
        adjusted.autoFixPourVolumes();
        mockRecipeJSON = JSON.stringify(adjusted);
        mockQuickEditAdjustments = payload;
        mockSavedRecipe = saved;

        await renderWithProviders(<Brew />);

        expect(mockStart).toHaveBeenCalled();
        const [started, recordAdjustments] = mockStart.mock.calls[0];
        expect(started).toBeInstanceOf(Recipe);
        expect(started.name).toBe("Quick Ethiopia");
        expect(started.dosage).toBe(20);
        expect(started.ratio).toBe(18);
        expect(recordAdjustments).toBeUndefined();
    });

    it("starts the adjusted recipe without record metadata when the saved recipe is missing", async () => {
        const adjusted = new Recipe();
        adjusted.name = "Quick Ethiopia";
        adjusted.uuid = "deleted-recipe";
        adjusted.dosage = 20;
        adjusted.ratio = 18;
        adjusted.autoFixPourVolumes();
        mockRecipeJSON = JSON.stringify(adjusted);
        mockQuickEditAdjustments = JSON.stringify({dose: 20});
        mockSavedRecipe = null;

        await renderWithProviders(<Brew />);

        expect(mockStart).toHaveBeenCalled();
        const [started, recordAdjustments] = mockStart.mock.calls[0];
        expect(started).toBeInstanceOf(Recipe);
        expect(started.name).toBe("Quick Ethiopia");
        expect(started.dosage).toBe(20);
        expect(recordAdjustments).toBeUndefined();
    });

    it("records a quick edit that lands on a half-point ratio, or leaves one", async () => {
        const saved = new Recipe();
        saved.uuid = "saved-half";
        saved.dosage = 18;
        saved.ratio = 14.5;
        saved.grindSize = 62;
        saved.autoFixPourVolumes();
        const adjusted = new Recipe(undefined, JSON.stringify(saved));
        adjusted.ratio = 15.5;
        adjusted.autoFixPourVolumes();
        mockRecipeJSON = JSON.stringify(adjusted);
        mockQuickEditAdjustments = JSON.stringify({ratio: 15.5});
        mockSavedRecipe = saved;

        await renderWithProviders(<Brew />);

        expect(mockStart.mock.calls[0][1]).toEqual({adjustedFromRatio: 14.5});
    });

    it("starts a valid quick edit with record metadata from the saved recipe", async () => {
        const saved = new Recipe();
        saved.name = "Quick Ethiopia";
        saved.uuid = "saved-recipe";
        saved.dosage = 18;
        saved.ratio = 16;
        saved.grindSize = 62;
        saved.autoFixPourVolumes();
        const adjusted = new Recipe(undefined, JSON.stringify(saved));
        adjusted.dosage = 20;
        adjusted.ratio = 18;
        adjusted.grindSize = 68;
        adjusted.autoFixPourVolumes();
        mockRecipeJSON = JSON.stringify(adjusted);
        mockQuickEditAdjustments = JSON.stringify({
            dose: 20,
            ratio: 18,
            grind: 68,
            tempOffset: 2
        });
        mockSavedRecipe = saved;

        await renderWithProviders(<Brew />);

        expect(mockStart).toHaveBeenCalled();
        const [started, recordAdjustments] = mockStart.mock.calls[0];
        expect(started).toBeInstanceOf(Recipe);
        expect(started.dosage).toBe(20);
        expect(started.ratio).toBe(18);
        expect(started.grindSize).toBe(68);
        expect(recordAdjustments).toEqual({
            adjustedFromDose: 18,
            adjustedFromRatio: 16,
            adjustedFromGrind: 62,
            adjustedTempOffset: 2
        });
    });

    it("starts the brew but drops quick edit metadata outside the saved recipe bounds", async () => {
        const saved = new Recipe();
        saved.name = "Quick Ethiopia";
        saved.uuid = "saved-recipe";
        saved.dosage = 18;
        saved.ratio = 16;
        saved.grindSize = 62;
        saved.autoFixPourVolumes();
        const adjusted = new Recipe(undefined, JSON.stringify(saved));
        adjusted.dosage = 20;
        adjusted.ratio = 18;
        adjusted.grindSize = 68;
        adjusted.autoFixPourVolumes();
        mockRecipeJSON = JSON.stringify(adjusted);
        mockQuickEditAdjustments = JSON.stringify({
            dose: 20,
            ratio: 18,
            grind: 68,
            tempOffset: 61
        });
        mockSavedRecipe = saved;

        await renderWithProviders(<Brew />);

        expect(mockStart).toHaveBeenCalled();
        const [started, recordAdjustments] = mockStart.mock.calls[0];
        expect(started).toBeInstanceOf(Recipe);
        expect(started.dosage).toBe(20);
        expect(started.ratio).toBe(18);
        expect(started.grindSize).toBe(68);
        expect(recordAdjustments).toBeUndefined();
    });

    it("asks for nothing when opened to watch a run that already exists", async () => {
        // The mini bar opens this screen with view=1. Without the flag, coming
        // back to look at the brew you just made brewed it a second time.
        mockView = "1";
        await renderWithProviders(<Brew />);
        expect(mockStart).not.toHaveBeenCalled();
    });

    it.each([
        ["noBeans", "No beans detected. Fill the hopper and tap TRY AGAIN."],
        ["grindingStopped", "The machine stopped during grinding. Check there are beans in the hopper, then tap TRY AGAIN."]
    ] as const)("distinguishes %s without changing its retry action", async (reason, message) => {
        mockPhase = {name: "failed", reason};
        const {getByText, getByLabelText} = await renderWithProviders(<Brew />);

        expect(getByText(message)).toBeTruthy();
        expect(getByLabelText("Try again")).toBeTruthy();
    });

    it("names a busy machine instead of blaming the water tank", async () => {
        mockPhase = {
            name: "failed", reason: "blocked", block: "busy",
            detail: "The machine is already brewing."
        } as BrewPhase;
        const {getByText, queryByText} = await renderWithProviders(<Brew />);
        expect(getByText("THE MACHINE IS BUSY")).toBeTruthy();
        expect(queryByText("NOT ENOUGH WATER FOR THIS BREW")).toBeNull();
        expect(getByText("The machine is already brewing.")).toBeTruthy();
    });

    it("still blames the water when the refusal says it is the water", async () => {
        mockPhase = {
            name: "failed", reason: "blocked", block: "notEnoughWater",
            detail: "The tank is low."
        } as BrewPhase;
        const {getByText} = await renderWithProviders(<Brew />);
        expect(getByText("NOT ENOUGH WATER FOR THIS BREW")).toBeTruthy();
        expect(getByText(/this recipe's 40 ml/)).toBeTruthy();
    });

    it("names the recipe's real volume when opened from the mini bar", async () => {
        // The mini bar routes to /brew?view=1 with no recipeJSON, because the
        // run already holds the recipe. The total was read off the route's
        // copy regardless, so tapping "TAP TO SEE WHY" on a refused brew
        // reported that the tank would not cover this recipe's 0 ml.
        mockView = "1";
        mockRecipeJSON = undefined;
        mockPhase = {
            name: "failed", reason: "blocked", block: "notEnoughWater",
            detail: "The tank is low."
        } as BrewPhase;
        const {getByText} = await renderWithProviders(<Brew />);
        expect(getByText(/this recipe's 40 ml/)).toBeTruthy();
    });

    it("retries through the provider so the brew is recorded", async () => {
        mockPhase = {name: "failed", reason: "blocked", detail: "The tank is low."} as BrewPhase;
        const {getByLabelText} = await renderWithProviders(<Brew />);
        await fireEvent.press(getByLabelText("Try again"));
        expect(mockStart).toHaveBeenCalled();
    });

    it("offers TRY AGAIN after a refusal", async () => {
        mockPhase = {name: "failed", reason: "blocked", detail: "The tank is low."} as BrewPhase;
        const {getByLabelText} = await renderWithProviders(<Brew />);
        expect(getByLabelText("Try again")).toBeTruthy();
    });

    it("offers no retry after the machine ran dry mid-brew", async () => {
        // The dose is spent. A retry button here would be a lie about what one
        // press costs.
        mockPhase = {name: "failed", reason: "noWater"} as BrewPhase;
        const {queryByLabelText, getByText} = await renderWithProviders(<Brew />);
        expect(getByText("No water detected. Fill the tank before brewing again.")).toBeTruthy();
        expect(queryByLabelText("Try again")).toBeNull();
    });

    it("reports an unconfirmed cancellation without offering another brew", async () => {
        mockPhase = {name: "failed", reason: "cancelUnconfirmed"};
        const {queryByLabelText, getByText} = await renderWithProviders(<Brew />);
        expect(getByText("Couldn't confirm that the brew stopped. Check the machine before brewing again."))
            .toBeTruthy();
        expect(queryByLabelText("Try again")).toBeNull();
    });

    it("offers the diagnostic log on a blocked failure", async () => {
        mockLabsUnlocked = true;
        mockPhase = {name: "failed", reason: "blocked", detail: "The tank is low."} as BrewPhase;
        const {getByLabelText} = await renderWithProviders(<Brew />);
        expect(getByLabelText("Copy diagnostic log")).toBeTruthy();
    });

    it("offers the diagnostic log even with no retry, on a NO_RETRY failure", async () => {
        // The dose is spent and there is no TRY AGAIN button here, but a
        // report of a brew that stopped mid-pour is exactly the case where
        // diagnostics matter most.
        mockLabsUnlocked = true;
        mockPhase = {name: "failed", reason: "noWater"} as BrewPhase;
        const {getByLabelText} = await renderWithProviders(<Brew />);
        expect(getByLabelText("Copy diagnostic log")).toBeTruthy();
    });

    it("does not offer the diagnostic log while a brew is running", async () => {
        mockLabsUnlocked = true;
        mockPhase = {name: "pouring", pour: 1, pours: 1} as BrewPhase;
        const {queryByLabelText} = await renderWithProviders(<Brew />);
        expect(queryByLabelText("Copy diagnostic log")).toBeNull();
    });

    it("offers everybody the connection report when the link is lost mid-brew", async () => {
        mockLabsUnlocked = false;
        mockLinkHistory = [{
            at: Date.parse("2026-12-22T20:00:00.000Z"),
            text: "link dropped by the radio — timed out (CBErrorDomain 6)"
        }];
        mockPhase = {name: "lostContact"} as BrewPhase;
        const {getByLabelText, queryByLabelText} = await renderWithProviders(<Brew />);
        expect(queryByLabelText("Copy diagnostic log")).toBeNull();

        await fireEvent.press(getByLabelText("Copy connection report"));
        await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalled());
        const copied = (Clipboard.setStringAsync as jest.Mock).mock.lastCall?.[0] as string;
        expect(copied).toContain("Error: Lost contact.");
        expect(copied).toContain("CBErrorDomain 6");
    });

    it("asks before a brew that could stop one still running", async () => {
        mockMayStillBeBrewing = true;
        try {
            const {getByLabelText, getByText} = await renderWithProviders(<Brew />);
            expect(mockStart).not.toHaveBeenCalled();
            expect(getByText("The last brew may still be running.")).toBeTruthy();
            await fireEvent.press(getByLabelText("Brew anyway"));
            expect(mockStart).toHaveBeenCalledTimes(1);
        } finally {
            mockMayStillBeBrewing = false;
        }
    });

    it("offers only to stop waiting while it reconnects", async () => {
        mockPhase = {
            name: "outOfContact", was: {name: "pouring", pour: 1, pours: 2}, linked: false
        };
        const {getByLabelText, queryByLabelText} = await renderWithProviders(<Brew />);
        expect(queryByLabelText("Pause")).toBeNull();
        expect(queryByLabelText("Cancel")).toBeNull();
        await fireEvent.press(getByLabelText("Stop waiting"));
        expect(mockStopWaiting).toHaveBeenCalledTimes(1);
    });

    it("offers no pause on a link that only listens", async () => {
        mockPhase = {name: "pouring", pour: 1, pours: 2};
        mockListenOnly = true;
        try {
            const {getByLabelText, queryByLabelText} = await renderWithProviders(<Brew />);
            expect(queryByLabelText("Pause")).toBeNull();
            expect(getByLabelText("Cancel")).toBeTruthy();
        } finally {
            mockListenOnly = false;
        }
    });

    it("asks how a lost brew ended, on its record", async () => {
        const plan = [{pourNumber: 1, volume: 200, temperature: 92, flowRate: 35,
            agitation: 0, pourPattern: 1, pauseTime: 0}] as unknown as StoredBrew["plan"];
        mockPhase = {name: "lostContact"} as BrewPhase;
        mockRecord = {...record, outcome: "lostContact", plan};
        const {getByLabelText} = await renderWithProviders(<Brew />);
        await fireEvent.press(getByLabelText("Did it finish?"));
        expect(mockReplace).toHaveBeenCalledWith("/brewRecord?id=brew-1&finish=1");
    });

    it("copies only this attempt's history, and confirms with a toast", async () => {
        mockLabsUnlocked = true;
        mockStartedAt = Date.parse("2026-10-09T10:00:00.000Z");
        mockLinkHistory = [
            {at: Date.parse("2026-10-09T09:59:00.000Z"), text: "an earlier attempt's line"},
            {at: Date.parse("2026-10-09T10:00:05.000Z"), text: "connecting to AA:BB:CC"}
        ];
        mockPhase = {name: "failed", reason: "blocked", detail: "The tank is low."} as BrewPhase;
        const {getByLabelText} = await renderWithProviders(<Brew />);

        await fireEvent.press(getByLabelText("Copy diagnostic log"));
        await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalled());

        const copied = (Clipboard.setStringAsync as jest.Mock).mock.calls[0][0] as string;
        expect(copied).not.toContain("an earlier attempt's line");
        expect(copied).toContain("connecting to AA:BB:CC");
        expect(copied).toContain("FRAMES SINCE");
        expect(mockFrameLogSince).toHaveBeenCalledWith(mockStartedAt);
        await waitFor(() => expect(mockNotify).toHaveBeenCalledWith({
            tone: "success",
            message: "Diagnostic log copied"
        }));
    });

    it("scopes the diagnostic log to the viewed run's own start, when reopened from the mini bar", async () => {
        mockLabsUnlocked = true;
        // Regression test: the attempt's start time must come from the shared
        // run (stamped once, when the attempt actually began), not from
        // anything this particular mount does — because this mount, opened
        // via view=1 from the mini bar, never calls start() itself. An
        // earlier version of this feature tracked the start time in a local
        // ref that only start() stamped, so reopening an already-failed run
        // this way left the ref at its initial value and scoped the log to
        // everything instead of the attempt. Mounting straight into view=1
        // with mockStartedAt already set (as the provider would have left
        // it from whenever the attempt actually began, well before this
        // mount) reproduces exactly that path.
        mockView = "1";
        mockRecipeJSON = undefined;
        mockStartedAt = Date.parse("2026-10-09T10:00:00.000Z");
        mockLinkHistory = [
            {at: Date.parse("2026-10-09T10:00:05.000Z"), text: "connecting to AA:BB:CC"}
        ];
        mockPhase = {name: "failed", reason: "blocked", detail: "The tank is low."} as BrewPhase;
        const {getByLabelText} = await renderWithProviders(<Brew />);

        expect(mockStart).not.toHaveBeenCalled();

        await fireEvent.press(getByLabelText("Copy diagnostic log"));
        await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalled());

        expect(mockFrameLogSince).toHaveBeenCalledWith(mockStartedAt);
    });

    it("shows the press-play notice without making it look pressable", async () => {
        mockPhase = {name: "pressPlay"} as BrewPhase;
        const {getByText, queryByLabelText} = await renderWithProviders(<Brew />);
        expect(getByText("PRESS ▶ ON THE MACHINE")).toBeTruthy();
        expect(queryByLabelText("Press play")).toBeNull();
    });

    it("says the reminder on a first brew and not after", async () => {
        mockFirstBrewDone = false;
        const first = await renderWithProviders(<Brew />);
        expect(first.getByText(/cup under the spout/)).toBeTruthy();

        mockFirstBrewDone = true;
        const later = await renderWithProviders(<Brew />);
        expect(later.queryByText(/cup under the spout/)).toBeNull();
    });

    it("offers both exports in place when the brew is over, and no second screen", async () => {
        mockPhase = {name: "done"} as BrewPhase;
        mockActiveIndex = 1;
        const {getByLabelText, queryByLabelText} = await renderWithProviders(<Brew />);
        expect(getByLabelText("Save as image")).toBeTruthy();
        expect(getByLabelText("Export the data")).toBeTruthy();
        // The old flow pushed /brewRecord, a second drawing of the same brew.
        expect(mockPush).not.toHaveBeenCalled();
        // A finished brew is not a failed one. Retry would invite a second brew
        // into a full cup, and there is nothing left to cancel.
        expect(queryByLabelText("Try again")).toBeNull();
    });

    it("tells the drinker the finished brew rating can wait", async () => {
        mockPhase = {name: "done"} as BrewPhase;
        mockActiveIndex = 1;
        const {getByText} = await renderWithProviders(<Brew />);
        expect(getByText(RATING_CAN_WAIT)).toBeTruthy();
    });

    it("puts the finished summary in a scroller, so a long ladder can be read", async () => {
        // The summary is drawn at a fixed rung size, so its height grows with
        // the stage count. Unscrolled it simply ran off the bottom of the
        // modal: the last stages, and everything below them, were unreachable.
        mockPhase = {name: "done"} as BrewPhase;
        mockActiveIndex = 1;
        const {getByTestId} = await renderWithProviders(<Brew />);
        expect(within(getByTestId("done-scroll")).getByTestId("ladder"))
            .toBeTruthy();
    });

    /**
     * The summary ends at a hard border, and a long stage list carries on
     * below it with nothing saying so. These three pin the fade that says so.
     *
     * The first is the one that matters: it is the wiring, and without it the
     * fade renders, never moves, and every other test still passes.
     */
    it("tells the fade where the summary has been scrolled to", async () => {
        const {getByTestId} = await drawDone();
        expect(typeof getByTestId("done-scroll").props.onScroll).toBe("function");
        expect(getByTestId("done-scroll").props.scrollEventThrottle).toBe(16);
    });

    /**
     * And how big it is, from both ends. A scroll event is the only thing
     * that carries every number the fade needs, so a fade fed by scrolling
     * alone stays invisible until the reader has already scrolled, which is
     * exactly the reader who did not need telling.
     */
    it("tells the fade how big the summary and its scroller are", async () => {
        const {getByTestId} = await drawDone();
        expect(typeof getByTestId("done-scroll").props.onContentSizeChange)
            .toBe("function");

        // The scroller's own height is measured for the summary as well, so
        // this one has to stay hooked up to both.
        await act(async () => {
            fireEvent(getByTestId("done-scroll"), "layout", {
                nativeEvent: {layout: {height: 640, width: 354, x: 0, y: 0}}
            });
        });
        expect(summaryProps.availableHeight).toBe(640);
    });

    it("draws the fade over the summary", async () => {
        const {getByTestId} = await drawDone();
        expect(getByTestId("done-fade", {includeHiddenElements: true})).toBeTruthy();
    });

    /**
     * The fade is a sibling of the scroller, not a child of it, and so it is
     * outside the ViewShot. A fade inside the capture would bake a hint about
     * scrolling into a picture nobody can scroll, across the last stage of
     * the brew somebody chose to share.
     */
    it("keeps the fade out of the exported card", async () => {
        const {getByTestId} = await drawDone();
        expect(within(getByTestId("done-scroll"))
            .queryByTestId("done-fade", {includeHiddenElements: true})).toBeNull();
    });

    it("gives the summary the height its scroller measured", async () => {        const {getByTestId} = await drawDone();

        await act(async () => {
            fireEvent(getByTestId("done-scroll"), "layout", {
                nativeEvent: {layout: {height: 720, width: 354, x: 0, y: 0}}
            });
        });

        expect(summaryProps.availableHeight).toBe(720);
    });

    it("keeps one layout from connecting to the last drop", async () => {
        // #294. The stage ladder is drawn in what the rest of the screen
        // leaves, so anything that comes or goes during a brew resizes it.
        // Every phase has to give the same rows below the ladder.
        const phases: BrewPhase[] = [
            {name: "idle"}, namedPhase("waking"), namedPhase("sending"),
            namedPhase("readyToStart"), namedPhase("armed"), namedPhase("pressPlay"),
            namedPhase("grinding"), namedPhase("pouring"), namedPhase("bypass"),
            {name: "settling"},
            {name: "paused", pour: 1, pours: 1, was: {name: "pouring", pour: 1, pours: 1}}
        ];
        const {rerender} = await renderWithProviders(<Brew />);
        const layouts: string[] = [];
        for (const phase of phases) {
            mockPhase = phase;
            mockActiveIndex = phase.name === "pouring" ? 0 : null;
            await rerender(<Brew />);
            const rows = screen.getByTestId("brew-screen").children
                .map((row) => typeof row === "string" ? row : row.props.testID ?? "row");
            layouts.push(rows.join(" "));
            expect(screen.getByTestId("brew-actions")).toHaveStyle({flexDirection: "row"});
            // Holds the height whether or not the card has something to say.
            expect(within(screen.getByTestId("brew-now-slot"))
                .getByTestId("brew-now-card", {includeHiddenElements: true})).toBeTruthy();
        }
        expect(layouts[0]).toContain("brew-now-slot brew-actions");
        expect(new Set(layouts).size).toBe(1);
    });

    it("says the phase in the card's place, and never both", async () => {
        mockPhase = {name: "settling"} as BrewPhase;
        mockActiveIndex = 0;
        const {rerender} = await renderWithProviders(<Brew />);
        expect(within(screen.getByTestId("brew-now-slot")).getByText("Drawdown…")).toBeTruthy();
        expect(screen.queryByTestId("brew-now-sentence")).toBeNull();

        mockPhase = namedPhase("pouring");
        await rerender(<Brew />);
        expect(screen.getByTestId("brew-now-sentence")).toBeTruthy();
        expect(screen.queryByTestId("brew-headline")).toBeNull();
    });

    it("keeps the first brew's reminder until that brew is over", async () => {
        // The setting turns true at the first pour. A line that left then
        // would move the ladder.
        mockFirstBrewDone = false;
        mockPhase = namedPhase("grinding");
        const {rerender} = await renderWithProviders(<Brew />);
        expect(screen.getByText(FIRST_BREW_REMINDER)).toBeTruthy();

        mockFirstBrewDone = true;
        mockPhase = namedPhase("pouring");
        await rerender(<Brew />);
        expect(screen.getByText(FIRST_BREW_REMINDER)).toBeTruthy();
    });

    it("gives an ending its own line, with nothing held above it", async () => {
        mockPhase = {name: "cancelled"} as BrewPhase;
        mockActiveIndex = 1;
        const {getByTestId, queryByTestId} = await renderWithProviders(<Brew />);
        expect(getByTestId("brew-headline")).toBeTruthy();
        expect(queryByTestId("brew-now-slot")).toBeNull();
    });

    it("keeps the now card's footprint after the last stage", async () => {
        // No live stage at `settling`, but unmounting the card hands its
        // height back to the ladder and redraws it mid-brew.
        mockPhase = {name: "settling"} as BrewPhase;
        mockActiveIndex = 3;
        const {getByTestId} = await renderWithProviders(<Brew />);
        expect(getByTestId("brew-now-card", {includeHiddenElements: true}))
            .toBeTruthy();
    });

    it("gives the summary the width it actually has, not the whole window", async () => {
        // The done summary renders inside the root YStack's padding="$4" (18),
        // and BrewSummary subtracts only its own capture padding. Handed the
        // full window width it laid the trace out 36 points too wide, which
        // overflowed right and clipped the trace's overrun label.
        mockPhase = {name: "done"} as BrewPhase;
        mockActiveIndex = 1;
        await renderWithProviders(<Brew />);
        expect(summaryProps.width)
            .toBe(Dimensions.get("window").width - SCREEN_PADDING * 2);
    });

    it("gives the finished summary its rate chart and drawdown rate", async () => {
        mockSamples = Array.from({length: 51}, (_, i) => {
            const at = i * 100;
            const seconds = at / 1000;
            return {
                at,
                water: Math.min(seconds * 3, 9),
                cup: seconds * 2,
                pour: 1
            };
        });
        mockElapsed = 5;
        mockPhase = {name: "done"} as BrewPhase;
        mockActiveIndex = 1;
        mockRecord = {
            ...record,
            endedAt: 5_000,
            drawdownAt: 3_000,
            cupAtDrawdown: 6,
            cupTotal: 10
        };

        await renderWithProviders(<Brew />);

        expect(summaryProps.rateSeries).toEqual(expect.arrayContaining([
            expect.objectContaining({cup: expect.any(Number), water: expect.any(Number)})
        ]));
        expect(summaryProps.drawdown).toBeCloseTo(2);
        expect(summaryProps.drawdownRate).toBeCloseTo(2);
    });

    it("hands the finished run's pause intervals to the summary and draws their bands", async () => {
        mockSamples = [
            {at: 0, water: 0, cup: 0, pour: 1},
            {at: 20_000, water: 60, cup: 40, pour: 1}
        ];
        mockPauseIntervals = [{from: 20_000, to: 50_000, pour: 1, reason: "overflow"}];
        mockElapsed = 50;
        mockPhase = {name: "done"} as BrewPhase;
        mockActiveIndex = 1;
        mockRecord = {...record, endedAt: 50_000};

        await renderWithProviders(<Brew />);

        expect(summaryProps.pauseIntervals).toEqual(mockPauseIntervals);
        expect(screen.getByTestId("trace-pause-overflow-0")).toBeTruthy();
    });

    it("captures and shares the brew in place, without pushing /brewRecord", async () => {
        mockPhase = {name: "done"} as BrewPhase;
        mockActiveIndex = 1;
        mockRecord = record;
        (Sharing.shareAsync as jest.Mock).mockClear();
        // The record the provider has just written; export sources it lazily.
        const historyStore = {
            all: () => [record],
            samples: () => [{at: 0, water: 0, cup: 0, pour: 1}]
        };
        const {getByLabelText} = await renderWithProviders(
            <Brew historyStore={historyStore} />
        );
        await fireEvent.press(getByLabelText("Save as image"));
        await waitFor(() =>
            expect(Sharing.shareAsync).toHaveBeenCalledWith(
                "file:///mock/brew.png",
                expect.objectContaining({mimeType: "image/png"})
            )
        );
        expect(mockPush).not.toHaveBeenCalled();
    });

    it("rates the brew the run has just written", async () => {
        mockPhase = {name: "done"} as BrewPhase;
        mockActiveIndex = 1;
        mockRecord = record;
        const judge = jest.fn();
        const historyStore = {
            all: () => [record],
            samples: () => [],
            judge
        };
        const {getByTestId} = await renderWithProviders(
            <Brew historyStore={historyStore} />
        );

        await fireEvent.press(getByTestId("judgement-stars-4"));

        expect(judge).toHaveBeenCalledWith(record.id, {rating: 4});
    });

    it("keeps the rating control out of the picture that gets shared", async () => {
        // The capture is the same node the screen draws. An empty row of stars
        // inside it would be in every shared PNG, inviting somebody to rate a
        // brew that is not theirs.
        mockPhase = {name: "done"} as BrewPhase;
        mockActiveIndex = 1;
        const {getByTestId, queryByTestId} = await renderWithProviders(<Brew />);

        expect(queryByTestId("judgement-stars-1")).not.toBeNull();
        expect(within(getByTestId("viewshot")).queryByTestId("judgement-stars-1"))
            .toBeNull();
    });

    it("writes a note once it is finished with, and not before", async () => {
        mockPhase = {name: "done"} as BrewPhase;
        mockActiveIndex = 1;
        mockRecord = record;
        const judge = jest.fn();
        const historyStore = {all: () => [record], samples: () => [], judge};
        const {getByTestId} = await renderWithProviders(
            <Brew historyStore={historyStore} />
        );

        const field = getByTestId("judgement-note");
        await fireEvent.changeText(field, "Too sour.");
        expect(judge).not.toHaveBeenCalled();

        await fireEvent(field, "endEditing", {nativeEvent: {text: "Too sour."}});
        expect(judge).toHaveBeenCalledWith(record.id, {note: "Too sour."});
    });

    it("does not pin a brew whose note was only tapped into", async () => {
        // A text field commits on blur whether or not it was edited. Without
        // the guard, looking at the note would keep the brew forever.
        mockPhase = {name: "done"} as BrewPhase;
        mockActiveIndex = 1;
        const judge = jest.fn();
        const historyStore = {all: () => [record], samples: () => [], judge};
        const {getByTestId} = await renderWithProviders(
            <Brew historyStore={historyStore} />
        );

        await fireEvent(getByTestId("judgement-note"), "endEditing",
            {nativeEvent: {text: ""}});

        expect(judge).not.toHaveBeenCalled();
    });

    it("offers START when the recipe is loaded but not committed", async () => {
        mockPhase = {name: "readyToStart"} as BrewPhase;
        const {getByLabelText} = await renderWithProviders(<Brew />);
        await fireEvent.press(getByLabelText("Start brewing"));
        expect(mockStartBrew).toHaveBeenCalled();
    });

    it("does not offer START once the brew is running", async () => {
        mockPhase = {name: "grinding"} as BrewPhase;
        const {queryByLabelText} = await renderWithProviders(<Brew />);
        expect(queryByLabelText("Start brewing")).toBeNull();
    });

    it("can still cancel a recipe that is loaded but not started", async () => {
        mockPhase = {name: "readyToStart"} as BrewPhase;
        const {getByLabelText} = await renderWithProviders(<Brew />);
        await fireEvent.press(getByLabelText("Cancel"));
        expect(mockCancelBrew).toHaveBeenCalled();
    });

    it("offers Pause while water is going into the dripper", async () => {
        mockPhase = {name: "pouring", pour: 1, pours: 2} as BrewPhase;
        const {getByLabelText} = await renderWithProviders(<Brew />);
        await fireEvent.press(getByLabelText("Pause"));
        expect(mockPauseBrew).toHaveBeenCalled();
    });

    it("does not offer Pause before a brew is running", async () => {
        // 40518 is inert here, so the button would do nothing while claiming
        // to stop a machine.
        mockPhase = {name: "readyToStart"} as BrewPhase;
        const {queryByLabelText} = await renderWithProviders(<Brew />);
        expect(queryByLabelText("Pause")).toBeNull();
    });

    it("does not offer Pause once the water is off and the bed is draining", async () => {
        mockPhase = {name: "settling"} as BrewPhase;
        const {queryByLabelText} = await renderWithProviders(<Brew />);
        expect(queryByLabelText("Pause")).toBeNull();
    });

    it("offers Resume, and not Pause, on a paused brew", async () => {
        mockPhase = {
            name: "paused", pour: 1, pours: 2, was: {name: "pouring", pour: 1, pours: 2}
        } as BrewPhase;
        const {getByLabelText, queryByLabelText} = await renderWithProviders(<Brew />);
        await fireEvent.press(getByLabelText("Resume"));
        expect(mockResumeBrew).toHaveBeenCalled();
        expect(queryByLabelText("Pause")).toBeNull();
    });

    it("still offers Cancel while paused, because they are opposite answers", async () => {
        mockPhase = {
            name: "paused", pour: 1, pours: 2, was: {name: "pouring", pour: 1, pours: 2}
        } as BrewPhase;
        const {getByLabelText} = await renderWithProviders(<Brew />);
        await fireEvent.press(getByLabelText("Cancel"));
        expect(mockCancelBrew).toHaveBeenCalled();
    });

    it("says the machine's own screen will not mention the pause", async () => {
        // Nothing on the machine knows a brew is paused: its state is ARMED,
        // which is what a brew waiting to start looks like. Somebody who walks
        // over to it needs to have been told.
        mockPhase = {
            name: "paused", pour: 1, pours: 2, was: {name: "pouring", pour: 1, pours: 2}
        } as BrewPhase;
        const {getByText} = await renderWithProviders(<Brew />);
        expect(getByText(PAUSED_NOTE)).toBeTruthy();
    });

    it("says the machine is still brewing when contact is lost", async () => {
        mockPhase = {name: "lostContact"} as BrewPhase;
        const {getByText} = await renderWithProviders(<Brew />);
        expect(getByText(/still brewing/i)).toBeTruthy();
    });

    it("does not offer cancel once the brew is over", async () => {
        mockPhase = {name: "done"} as BrewPhase;
        const {queryByLabelText} = await renderWithProviders(<Brew />);
        expect(queryByLabelText("Cancel")).toBeNull();
    });

    it("does not offer retry while the brew is still going", async () => {
        // pouring is one of the active brew phases
        const {queryByLabelText} = await renderWithProviders(<Brew />);
        expect(queryByLabelText("Try again")).toBeNull();
    });

    it("offers a switch to PRO mode when a send went nowhere on an EASY machine", async () => {
        mockPhase = {name: "failed", reason: "rejected"} as BrewPhase;
        mockCanOfferPro = true;
        const {getByText, getByLabelText} = await renderWithProviders(<Brew />);
        expect(getByText(/easy mode.*switch it to pro/i)).toBeTruthy();
        await fireEvent.press(getByLabelText("Switch to Pro"));
        // Through the provider, so the retry is a new run with a fresh
        // recorder rather than a second brew on a spent one.
        expect(mockStartInPro).toHaveBeenCalled();
    });

    it("does not offer PRO mode when the machine cannot take it", async () => {
        mockPhase = {name: "failed", reason: "rejected"} as BrewPhase;
        mockCanOfferPro = false;
        const {queryByLabelText} = await renderWithProviders(<Brew />);
        expect(queryByLabelText("Switch to Pro")).toBeNull();
    });

});

describe("the brew screen says true things", () => {
    it("never claims to be ready when it has only just been asked", async () => {
        mockPhase = {name: "idle"} as BrewPhase;
        const {queryByText} = await renderWithProviders(<Brew />);

        expect(queryByText("Ready when you are.")).toBeNull();
        expect(queryByText("Connecting to the machine…")).toBeTruthy();
    });

    it("still says ready once the recipe is actually loaded", async () => {
        mockPhase = {name: "readyToStart"} as BrewPhase;
        const {getByText} = await renderWithProviders(<Brew />);

        expect(getByText("Recipe loaded. Ready when you are.")).toBeTruthy();
    });

    it("does not say the same refusal twice", async () => {
        mockPhase = {name: "failed", reason: "blocked", block: "busy",
                     detail: "The machine is busy. Wait for it to finish."} as BrewPhase;
        mockError = "The machine is busy. Wait for it to finish.";
        const {queryAllByText} = await renderWithProviders(<Brew />);

        expect(queryAllByText("The machine is busy. Wait for it to finish."))
            .toHaveLength(1);
    });

    it("still reports a transport error that no phase explains", async () => {
        mockPhase = {name: "pouring", pour: 2, pours: 4} as BrewPhase;
        mockError = "The link dropped.";
        const {getByText} = await renderWithProviders(<Brew />);

        expect(getByText("The link dropped.")).toBeTruthy();
    });

    it("puts the stage counter in the nav row, where there is only one of it", async () => {
        mockPhase = {name: "pouring", pour: 3, pours: 4} as BrewPhase;
        const {getByTestId} = await renderWithProviders(<Brew />);

        expect(getByTestId("brew-stage-counter").props.children).toBe("3/4");
    });

    it("offers a chevron down rather than a DONE button", async () => {
        mockPhase = {name: "done"} as BrewPhase;
        const {getByLabelText, queryByLabelText} = await renderWithProviders(<Brew />);

        expect(getByLabelText("Close")).toBeTruthy();
        expect(queryByLabelText("Done")).toBeNull();
    });

    /**
     * On device the chevron did nothing while dragging the sheet down worked:
     * a 16-point glyph at the top of a modal is a target you miss. The HIG asks
     * for 44. Padding rather than hit slop, because the machine dot is its
     * neighbour and overlapping slop hands the tap to the later sibling.
     */
    it("gives the close chevron a target a finger can find", async () => {
        const {getByLabelText} = await renderWithProviders(<Brew />);
        const style = StyleSheet.flatten(
            getByLabelText("Close").props.style as StyleProp<ViewStyle>
        );
        const padding = Number(style?.padding ?? 0);
        expect(16 + padding * 2).toBeGreaterThanOrEqual(44);
    });

    it("draws the recipe title in the dot-matrix face", async () => {
        const {getByTestId} = await renderWithProviders(<Brew />);

        const style = StyleSheet.flatten(getByTestId("brew-recipe-title").props.style);
        expect(style.fontFamily).toBe("Doto-Bold");
        expect(style.fontSize).toBe(13);
    });

    it("gives a long recipe title a second line before it cuts it off", async () => {
        const {getByTestId} = await renderWithProviders(<Brew />);

        expect(getByTestId("brew-recipe-title").props.numberOfLines).toBe(2);
    });
});

async function renderBrew(overrides: {
    phase?: BrewPhase;
    samples?: BrewSample[];
    bypass?: BypassView;
} = {}) {
    if (overrides.phase !== undefined) mockPhase = overrides.phase;
    if (overrides.samples !== undefined) mockSamples = overrides.samples;
    if (overrides.bypass !== undefined) mockBypass = overrides.bypass;
    return renderWithProviders(<Brew />);
}

function sampleStream(
    seconds: number,
    rates: {water: number; cup: number; pour: number},
    start: {at: number; water: number; cup: number} = {at: 0, water: 0, cup: 0}
): BrewSample[] {
    const out: BrewSample[] = [];
    for (let i = 1; i <= seconds * 10; i++) {
        out.push({
            at: start.at + i * 100,
            water: start.water + rates.water * (i / 10),
            cup: start.cup + rates.cup * (i / 10),
            pour: rates.pour
        });
    }
    return out;
}

function flatDrawdown(
    seconds: number,
    start: {at: number; water: number; cup: number; pour: number},
    cupRate: number
): BrewSample[] {
    const out: BrewSample[] = [];
    for (let i = 1; i <= seconds * 10; i++) {
        out.push({
            at: start.at + i * 100,
            water: start.water,
            cup: start.cup + cupRate * (i / 10),
            pour: start.pour
        });
    }
    return out;
}

describe("live flow and drawdown", () => {
    it.each(["record", "run fallback"] as const)(
        "drawdown pause regression: keeps live and finished capture DELAY at 10 seconds using %s intervals",
        async (source) => {
            const owner = new Recipe();
            owner.pours = [new Pour(1, 120, 93, 40, 0, 0, 0)];
            owner.cupType = CUP_TYPE.OTHER;
            owner.overflowProtection = {retainedGrams: 50, checkSeconds: 15};
            mockOwnerRecipe = owner;
            mockView = "1";
            mockRecipeJSON = undefined;
            mockStartedAt = 1_791_576_000_000;
            const pouringAt = mockStartedAt + 12_000;
            const intervals = [
                {from: 40_700, to: 55_700, pour: 1, reason: "overflow" as const}
            ];
            mockPauseIntervals = intervals;
            mockSamples = [
                {at: 0, water: 0, cup: 0, pour: 1},
                {at: 30_000, water: 90, cup: 70, pour: 1},
                {at: 40_000, water: 120, cup: 100, pour: 1},
                {at: 40_700, water: 120, cup: 100, pour: 1},
                {at: 55_700, water: 120, cup: 110, pour: 1},
                {at: 60_000, water: 120, cup: 115, pour: 1}
            ];
            mockElapsed = 60;
            mockPhase = {name: "settling"};
            const finished: StoredBrew = {
                ...record,
                startedAt: mockStartedAt,
                pouringAt,
                endedAt: pouringAt + 60_000,
                pours: 1,
                waterTotal: 120,
                cupTotal: 115,
                cupAtDrawdown: 100,
                drawdownAt: drawdownFrom(mockSamples, 1),
                pausedSeconds: 15,
                ...(source === "record" ? {pauseIntervals: intervals} : {})
            };
            (Sharing.shareAsync as jest.Mock).mockClear();
            const {rerender} = await renderWithProviders(
                <Brew historyStore={{all: () => [finished], samples: () => mockSamples}} />
            );
            expect(screen.getByLabelText("Drawdown, 20 seconds")).toBeOnTheScreen();
            expect(screen.getByLabelText("Delay, 10 seconds")).toBeOnTheScreen();
            expect(finished.drawdownAt).toBe(40_000);

            mockRecord = finished;
            mockPhase = {name: "done"};
            mockActiveIndex = 1;
            delete owner.overflowProtection;
            // The persisted record wins over a stale run view when it has intervals.
            if (source === "record") {
                mockPauseIntervals = [
                    {from: 10_000, to: 25_000, pour: 1, reason: "manual"}
                ];
            }
            await rerender(
                <Brew historyStore={{all: () => [finished], samples: () => mockSamples}} />
            );
            const capture = within(screen.getByTestId("viewshot"));
            expect(capture.getByLabelText(/^Drawdown, 20 seconds(?:,|$)/)).toBeOnTheScreen();
            expect(capture.getByLabelText("Delay, 10 seconds")).toBeOnTheScreen();
            expect(summaryProps.delay).toBe(10);
            await fireEvent.press(screen.getByLabelText("Save as image"));
            await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledWith(
                "file:///mock/brew.png", expect.objectContaining({mimeType: "image/png"})
            ));
            expect(capture.getByLabelText("Delay, 10 seconds")).toBeOnTheScreen();
            expect(mockStart).not.toHaveBeenCalled();
            expect(mockPush).not.toHaveBeenCalled();
        }
    );

    it.each([["overflow", 0], ["manual", 0], ["overflow", 10]] as const)(
        "excludes a confirmed %s pause from live delay but preserves %i seconds of real delay",
        async (reason, delay) => {
            mockRecipe.pours = [new Pour(1, 120, 93, 40, 0, 0, 0)];
            mockPauseIntervals = [{from: 1700, to: 31_700, pour: 1, reason}];
            const boundary = 60_000 + delay * 1000;
            mockSamples = [
                {at: 0, water: 0, cup: 0, pour: 1},
                {at: 1000, water: 4, cup: 1, pour: 1},
                {at: 1600, water: 6, cup: 2, pour: 1},
                {at: 31_700, water: 6, cup: 4, pour: 1},
                {at: 32_000, water: 7, cup: 4, pour: 1},
                {at: boundary, water: 120, cup: 100, pour: 1},
                {at: boundary + 10_000, water: 120, cup: 110, pour: 1}
            ];
            mockElapsed = boundary / 1000 + 10;
            mockPhase = {name: "settling"};
            await renderWithProviders(<Brew />);
            expect(screen.getByLabelText("Drawdown, 10 seconds")).toBeTruthy();
            if (delay === 0) expect(screen.queryByTestId("figures-delay")).toBeNull();
            else expect(screen.getByLabelText(`Delay, ${delay} seconds`)).toBeTruthy();
        }
    );

    it("shows the flow row once the bed is giving something up", async () => {
        mockSamples = sampleStream(6, {water: 3, cup: 2, pour: 1});
        mockElapsed = 6;

        await renderWithProviders(<Brew />);

        expect(await screen.findByTestId("figures-flow")).toBeTruthy();
        expect(screen.getByText("FLOW")).toBeTruthy();
        expect(screen.getByText("2.0 G/S")).toBeTruthy();
        expect(screen.getByText("POUR 3.0 ML/S")).toBeTruthy();
    });

    it("hides the flow row while the bypass is the only thing on the scale", async () => {
        const brewed = sampleStream(6, {water: 3, cup: 2, pour: 1});
        const lastBrew = brewed[brewed.length - 1];
        mockSamples = [
            ...brewed,
            ...sampleStream(
                4,
                {water: 15, cup: 15, pour: 2},
                {at: lastBrew.at, water: lastBrew.water, cup: lastBrew.cup}
            )
        ];
        mockElapsed = 10;
        mockPhase = {name: "bypass"};
        mockBypass = {volume: 60, temperature: 85, delivered: 60,
                      startedAt: 6, state: "filling"};

        await renderWithProviders(<Brew />);

        expect(screen.queryByTestId("figures-flow")).toBeNull();
        expect(screen.getByTestId("figures-flow-slot")).toBeTruthy();
    });

    it("runs a drawdown clock on the last stage and converges on the record's", async () => {
        const poured = sampleStream(6, {water: 3, cup: 3, pour: 1});
        const lastPour = poured[poured.length - 1];
        mockSamples = [
            ...poured,
            ...flatDrawdown(12, {
                at: lastPour.at,
                water: lastPour.water,
                cup: lastPour.cup,
                pour: 1
            }, 2)
        ];
        mockElapsed = 18;
        mockActiveIndex = 0;
        mockPhase = {name: "settling"} as BrewPhase;

        await renderWithProviders(<Brew />);

        expect(screen.getByText("0:12")).toBeTruthy();
        expect(drawdownSeconds({
            ...record,
            startedAt: 0,
            endedAt: mockSamples[mockSamples.length - 1].at,
            drawdownAt: drawdownFrom(mockSamples, mockRecipe.pours.length)
        })).toBeCloseTo(12, 0);
    });

    it("does not show drawdown while the final pour is still rising", async () => {
        mockSamples = sampleStream(6, {water: 3, cup: 3, pour: 1});
        mockElapsed = 6;
        mockActiveIndex = 0;

        await renderWithProviders(<Brew />);

        expect(screen.queryByTestId("figures-drawdown")).toBeNull();
    });

    it("does not reset the live drawdown on a noisy plateau", async () => {
        const poured = sampleStream(6, {water: 3, cup: 3, pour: 1});
        const lastPour = poured[poured.length - 1];
        const wobble = [0.2, -0.1, 0.4, 0.1, 0.3, -0.2, 0.5, 0];
        const plateau: BrewSample[] = [];
        for (let i = 1; i <= 120; i++) {
            plateau.push({
                at: lastPour.at + i * 100,
                water: lastPour.water + wobble[i % wobble.length],
                cup: lastPour.cup + i * 0.2,
                pour: 1
            });
        }
        mockSamples = [...poured, ...plateau];
        mockElapsed = 18;
        mockActiveIndex = 0;
        mockPhase = {name: "settling"} as BrewPhase;

        await renderWithProviders(<Brew />);

        expect(screen.getByText("0:12")).toBeTruthy();
    });

    it("keeps the drawdown clock while bypass is running inside it, without a second row", async () => {
        const poured = sampleStream(6, {water: 3, cup: 3, pour: 1});
        const lastPour = poured[poured.length - 1];
        mockSamples = [
            ...poured,
            ...flatDrawdown(2, {
                at: lastPour.at,
                water: lastPour.water,
                cup: lastPour.cup,
                pour: 1
            }, 2),
            ...sampleStream(2, {water: 15, cup: 15, pour: 2}, {
                at: lastPour.at + 2000,
                water: lastPour.water,
                cup: lastPour.cup + 4
            })
        ];
        mockElapsed = 10;
        mockActiveIndex = null;
        mockPhase = {name: "bypass"};
        mockBypass = {volume: 60, temperature: 85, delivered: 30,
                      startedAt: 8, state: "filling"};

        await renderWithProviders(<Brew />);

        expect(screen.getByText("0:04")).toBeTruthy();
        expect(screen.queryByTestId("figures-detail-slot")).toBeNull();
    });

    it("shows no drawdown clock during a planned pause between stages", async () => {
        mockRecipe.pours = [
            new Pour(1, 40, 93, 40, 0, 0, 10),
            new Pour(2, 40, 93, 40, 0, 0, 0),
        ];
        const poured = sampleStream(6, {water: 6, cup: 2, pour: 1});
        const lastPour = poured[poured.length - 1];
        mockSamples = [
            ...poured,
            ...flatDrawdown(10, {
                at: lastPour.at,
                water: lastPour.water,
                cup: lastPour.cup,
                pour: 1
            }, 1)
        ];
        mockElapsed = 16;
        mockActiveIndex = 0;

        await renderWithProviders(<Brew />);

        expect(screen.queryByTestId("figures-drawdown")).toBeNull();
    });
});

describe("bypass on the live brew screen", () => {
    it("shows the bypass rung while a bypass brew is running", async () => {
        await renderBrew({
            phase: {name: "pouring", pour: 3, pours: 3},
            bypass: {volume: 5, temperature: 85, delivered: 0,
                     startedAt: null, state: "waiting"}
        });
        expect(screen.getByTestId("rung-bypass")).toBeTruthy();
    });

    it("does not count bypass water into the WATER figure", async () => {
        mockRecipe.dosage = 15;
        mockRecipe.ratio = 16;
        await renderBrew({
            phase: {name: "settling"},
            samples: [{at: 190_000, water: 245, cup: 200, pour: 4}],
            bypass: {volume: 5, temperature: 85, delivered: 5,
                     startedAt: 183, state: "done"}
        });
        expect(screen.getByText("240")).toBeTruthy();
        expect(screen.getByText("+5")).toBeTruthy();
        expect(screen.getByText("1:16")).toBeOnTheScreen();
        expect(screen.getByLabelText("Recipe ratio, 1 to 16")).toBeOnTheScreen();
    });
});

// The handoff shares its plumbing with the record screen; what is tested here
// is that the finished brew screen offers it at all, reads the same gate, and
// asks the same coffee question -- because this, not history, is the screen
// the user is on when the cup is poured.
describe("Beanconqueror handoff on the finished brew", () => {
    const [handoffTarget] = HANDOFF_TARGETS;
    let openURL: jest.SpiedFunction<typeof Linking.openURL>;

    beforeEach(() => {
        mockPhase = {name: "done"} as BrewPhase;
        mockActiveIndex = 1;
        mockHandoffEnabled = true;
        openURL = jest.spyOn(Linking, "openURL");
        openURL.mockReset();
        openURL.mockResolvedValue(undefined);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    const store = (brew: StoredBrew = record) => ({
        all: () => [brew], samples: () => [], markSent: jest.fn()
    });

    const pod = (id: string, startedAt: number): StoredBrew => ({
        ...record, id, startedAt, endedAt: startedAt + 228_000, coffee: {name: "Kenya Sakami"}
    });

    it("sends this run's brew when a newer one is in the history (#325)", async () => {
        mockRecord = pod("this-run", 1_000);
        const history = {
            all: () => [pod("other-machine", 90_000), pod("this-run", 1_000)],
            samples: () => [], markSent: jest.fn()
        };
        await renderWithProviders(<Brew historyStore={history} />);

        await fireEvent.press(screen.getByLabelText(handoffTarget.buttonLabel));

        await waitFor(() => expect(history.markSent)
            .toHaveBeenCalledWith("this-run", expect.any(Number)));
        expect(openURL).toHaveBeenCalledTimes(1);
    });

    it("sends nothing when this run's brew was not saved, rather than the last one (#325)", async () => {
        mockRecord = pod("this-run", 90_000);
        const history = store(pod("yesterday", 1_000));
        await renderWithProviders(<Brew historyStore={history} />);

        await fireEvent.press(screen.getByLabelText(handoffTarget.buttonLabel));

        expect(mockNotify).toHaveBeenCalledWith({tone: "error", message: HANDOFF_BREW_NOT_SAVED});
        expect(screen.queryByTestId("bean-name-field")).toBeNull();
        expect(openURL).not.toHaveBeenCalled();
        expect(history.markSent).not.toHaveBeenCalled();
    });

    it("never offers tea handoff or bean naming when the live run finishes", async () => {
        mockRecipe.cupType = CUP_TYPE.TEA;
        mockPhase = {name: "pouring"} as BrewPhase;
        const history = store({...record, beverageKind: "tea"});
        const {rerender} = await renderWithProviders(<Brew historyStore={history} />);
        mockPhase = {name: "done"} as BrewPhase;
        await rerender(<Brew historyStore={history} />);
        expect(screen.queryByLabelText(handoffTarget.buttonLabel)).toBeNull();
        expect(screen.queryByTestId("bean-name-field")).toBeNull();
        expect(screen.getByLabelText("Export the data")).toBeTruthy();
        expect(screen.getByLabelText("Save as image")).toBeTruthy();
        expect(openURL).not.toHaveBeenCalled();
        expect(history.markSent).not.toHaveBeenCalled();
    });

    it("uses a known tea record to gate handoff even if the active recipe says coffee", async () => {
        mockRecord = {...record, beverageKind: "tea"};
        await renderWithProviders(<Brew historyStore={store(mockRecord)} />);
        expect(screen.queryByLabelText(handoffTarget.buttonLabel)).toBeNull();
        expect(screen.queryByTestId("bean-name-field")).toBeNull();
        expect(openURL).not.toHaveBeenCalled();
    });

    it.each(["coffee", undefined] as const)(
        "hands off a finished %s record even if the current recipe says tea",
        async (beverageKind) => {
            mockRecord = {...record, beverageKind, coffee: {name: "Kenya Sakami"}};
            mockRecipe.cupType = CUP_TYPE.TEA;
            const history = store(mockRecord);
            await renderWithProviders(<Brew historyStore={history} />);

            await fireEvent.press(screen.getByLabelText(handoffTarget.buttonLabel));

            await waitFor(() => expect(openURL).toHaveBeenCalledTimes(1));
            expect(history.markSent).toHaveBeenCalledWith(record.id, expect.any(Number));
            expect(screen.queryByTestId("bean-name-field")).toBeNull();
        }
    );

    it("rechecks the current recipe on press while no finished snapshot exists", async () => {
        const history = store({...record, coffee: {name: "Kenya Sakami"}});
        await renderWithProviders(<Brew historyStore={history} />);
        mockRecipe.cupType = CUP_TYPE.TEA;

        await fireEvent.press(screen.getByLabelText(handoffTarget.buttonLabel));

        expect(screen.queryByTestId("bean-name-field")).toBeNull();
        expect(openURL).not.toHaveBeenCalled();
        expect(history.markSent).not.toHaveBeenCalled();
    });

    it("offers the handoff on a default install without needing a gate", async () => {
        const {getByLabelText} = await renderWithProviders(
            <Brew historyStore={store()} />
        );

        expect(getByLabelText(handoffTarget.buttonLabel)).toBeTruthy();
    });

    it("asks what the coffee was before handing over a brew from beans", async () => {
        mockRecord = record;
        const {getByLabelText} = await renderWithProviders(
            <Brew historyStore={store()} />
        );

        await fireEvent.press(getByLabelText(handoffTarget.buttonLabel));

        expect(screen.getByTestId("bean-name-field")).toBeTruthy();
        expect(openURL).not.toHaveBeenCalled();
    });

    it("opens Beanconqueror once the coffee question is answered", async () => {
        mockRecord = record;
        const {getByLabelText, getByTestId} = await renderWithProviders(
            <Brew historyStore={store()} />
        );

        await fireEvent.press(getByLabelText(handoffTarget.buttonLabel));
        // The sheet gates its own open on a frame, so during the entrance the
        // button is findable but its press goes nowhere. Retrying the press
        // inside waitFor is the only honest wait for it.
        await waitFor(async () => {
            await fireEvent.press(getByTestId("bean-name-send"));
            expect(openURL).toHaveBeenCalledTimes(1);
        }, {timeout: SHEET_PRESS_TIMEOUT});
    });

    it("opens Beanconqueror straight away for a pod brew, which knows its coffee", async () => {
        mockRecord = {...record, coffee: {name: "Kenya Sakami"}};
        const {getByLabelText} = await renderWithProviders(
            <Brew historyStore={store({...record, coffee: {name: "Kenya Sakami"}})} />
        );

        await fireEvent.press(getByLabelText(handoffTarget.buttonLabel));

        await waitFor(() => expect(openURL).toHaveBeenCalledTimes(1));
        expect(screen.queryByTestId("bean-name-field")).toBeNull();
    });
});

describe("brew route custom overflow protection", () => {
    const armed: OverflowSnapshot = {
        mode: "armed", retainedGrams: null, nextCheckAt: null, telemetryAvailable: false
    };
    const holding: OverflowSnapshot = {
        mode: "holding", retainedGrams: 60, nextCheckAt: 20_000, telemetryAvailable: true
    };

    function protect(recipe: Recipe = mockRecipe) {
        recipe.cupType = CUP_TYPE.OTHER;
        recipe.overflowProtection = {retainedGrams: 50, checkSeconds: 15};
    }

    it("draws no status and no caution for an unconfigured recipe", async () => {
        await renderWithProviders(<Brew />);
        expect(screen.queryByTestId("overflow-status")).toBeNull();
        expect(screen.queryByText(OVERFLOW_FOREGROUND_CAUTION)).toBeNull();
    });

    it("draws none for an Omni recipe that kept a config, and its snapshot is ignored", async () => {
        protect();
        mockRecipe.cupType = CUP_TYPE.OMNI;
        await renderWithProviders(<Brew />);
        expect(screen.queryByTestId("overflow-status")).toBeNull();
    });

    it.each(["waking", "sending", "readyToStart"] as const)(
        "shows the caution at once in %s, before any snapshot and with no first crossing",
        async (phaseName) => {
            protect();
            mockPhase = namedPhase(phaseName);
            await renderWithProviders(<Brew />);
            expect(screen.getByText(OVERFLOW_FOREGROUND_CAUTION)).toBeOnTheScreen();
        }
    );

    it("takes the owner's recipe over the route's", async () => {
        // The route's recipe carries nothing; the run's owner is protected.
        mockOwnerRecipe = new Recipe(undefined, JSON.stringify(mockRecipe));
        protect(mockOwnerRecipe);
        mockPhase = namedPhase("readyToStart");
        await renderWithProviders(<Brew />);
        expect(screen.getByText(OVERFLOW_FOREGROUND_CAUTION)).toBeOnTheScreen();
    });

    it("adds no control and no modal to a protected brew", async () => {
        const labels = () => screen.getAllByRole("button").map((b) => b.props.accessibilityLabel);
        const plain = await renderWithProviders(<Brew />);
        const unprotected = labels();
        await plain.unmount();

        protect();
        mockOverflow = armed;
        await renderWithProviders(<Brew />);

        expect(labels()).toEqual(unprotected);
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("keeps the existing RESUME and CANCEL beside a distinct automatic pause label", async () => {
        protect();
        mockPhase = {name: "paused", pour: 1, pours: 1, was: {name: "pouring", pour: 1, pours: 1},
                     pauseKind: "overflow"};
        mockOverflow = holding;
        mockOverflowNow = 15_000;
        await renderWithProviders(<Brew />);

        expect(screen.getByLabelText("Resume")).toBeOnTheScreen();
        expect(screen.getByLabelText("Cancel")).toBeOnTheScreen();
        expect(screen.getByText("Paused for the dripper to drain.")).toBeOnTheScreen();
        expect(screen.getByText(/Next check in 5 s/)).toBeOnTheScreen();
        expect(screen.getByText("Paused for overflow.")).toBeOnTheScreen();
    });

    it("leaves a manual pause's own note alone", async () => {
        protect();
        mockPhase = {name: "paused", pour: 1, pours: 1, was: {name: "pouring", pour: 1, pours: 1}};
        mockOverflow = armed;
        await renderWithProviders(<Brew />);
        expect(screen.getByText(PAUSED_NOTE)).toBeOnTheScreen();
        expect(screen.getByTestId("brew-now-heading")).toHaveTextContent("PAUSED");
    });

    it.each([
        [{mode: "disabled", disabledReason: "background"}, /left the foreground/],
        [{mode: "disabled", disabledReason: "manualOverride"}, new RegExp(OVERFLOW_MANUAL_OVERRIDE)],
        [{mode: "error", error: "Could not pause the brew for protection. Pause the machine manually."},
         /Could not pause the brew/]
    ] as const)("shows %j without the caution", async (partial, pattern) => {
        protect();
        mockOverflow = {...armed, ...partial} as OverflowSnapshot;
        await renderWithProviders(<Brew />);
        expect(screen.getByText(pattern)).toBeOnTheScreen();
        expect(screen.queryByText(OVERFLOW_FOREGROUND_CAUTION)).toBeNull();
    });

    it.each(["requesting", "holding", "resuming"] as const)(
        "keeps the caution while %s",
        async (mode) => {
            protect();
            mockOverflow = {...holding, mode};
            await renderWithProviders(<Brew />);
            expect(screen.getByText(OVERFLOW_FOREGROUND_CAUTION)).toBeOnTheScreen();
        }
    );

    it("keeps the caution while holding without a fresh reading", async () => {
        protect();
        mockOverflow = {mode: "holding", retainedGrams: null, nextCheckAt: 20_000, telemetryAvailable: false};
        await renderWithProviders(<Brew />);
        expect(screen.getByText(OVERFLOW_FOREGROUND_CAUTION)).toBeOnTheScreen();
        expect(screen.getByText(/Waiting for fresh scale readings/)).toBeOnTheScreen();
    });

    it("shows the lost-contact reason on the stopped run, owner recipe taking precedence", async () => {
        mockOwnerRecipe = new Recipe(undefined, JSON.stringify(mockRecipe));
        protect(mockOwnerRecipe);
        mockPhase = {name: "lostContact"} as BrewPhase;
        mockOverflow = {...armed, mode: "disabled", disabledReason: "lostContact"};
        await renderWithProviders(<Brew />);
        expect(screen.getByText(/contact with the machine was lost/)).toBeOnTheScreen();
        expect(screen.queryByText(OVERFLOW_FOREGROUND_CAUTION)).toBeNull();
    });

    it("shows nothing on a lost-contact run that was never protected", async () => {
        mockPhase = {name: "lostContact"} as BrewPhase;
        mockOverflow = {...armed, mode: "disabled", disabledReason: "lostContact"};
        await renderWithProviders(<Brew />);
        expect(screen.queryByTestId("overflow-status")).toBeNull();
    });

    it("shows no active status once the run has ended", async () => {
        protect();
        mockPhase = {name: "cancelled"} as BrewPhase;
        mockOverflow = {...armed, mode: "ended"};
        await renderWithProviders(<Brew />);
        expect(screen.queryByTestId("overflow-status")).toBeNull();
    });

    it("budgets the status outside the band region and bounds its height on a small screen", async () => {
        protect();
        mockOverflow = armed;
        const spy = jest.spyOn(Dimensions, "get").mockReturnValue(
            {width: 320, height: 568, scale: 2, fontScale: 2}
        );
        await renderWithProviders(<Brew />);

        const region = screen.getByTestId("overflow-status-region");
        const band = screen.getByTestId("brew-band-region");
        expect(within(band).queryByTestId("overflow-status")).toBeNull();
        expect(region.parent).toBe(band.parent?.parent);
        const style = StyleSheet.flatten(region.props.style);
        expect(style.flexGrow).toBe(0);
        expect(style.maxHeight).toBeLessThanOrEqual(568 * 0.25);
        spy.mockRestore();
    });
});

describe("on an unfolded phone", () => {
    beforeEach(() => setWindow(UNFOLDED));
    afterEach(restoreWindow);

    it("stands the ladder beside the trace, with each stage's detail", async () => {
        await renderWithProviders(<Brew/>);
        expect(within(screen.getByTestId("brew-ladder-pane")).getByTestId("ladder")).toBeTruthy();
        expect(within(screen.getByTestId("brew-band-region")).queryByTestId("ladder")).toBeNull();
        expect(screen.getByTestId("rung-detail-0", {includeHiddenElements: true}))
            .toHaveTextContent("THEN 20 S", {exact: false});
    });

    it("puts the ladder under the hinge when standing half folded, and sends nothing", async () => {
        mockView = "1";
        setWindow(UPRIGHT);
        await renderWithProviders(<Brew/>);
        expect(screen.queryByTestId("brew-ladder-pane")).toBeNull();
        await halfFold(true);
        const pane = StyleSheet.flatten(screen.getByTestId("brew-ladder-pane").props.style);
        expect(pane.top).toBeGreaterThan(UPRIGHT.height / 2);
        await halfFold(false);
        expect(screen.queryByTestId("brew-ladder-pane")).toBeNull();
        for (const command of [mockStart, mockStartInPro, mockBrew, mockStartBrew,
            mockCancelBrew, mockPauseBrew, mockResumeBrew]) {
            expect(command).not.toHaveBeenCalled();
        }
    });

    it("gives a finished brew's chart the whole width, and the rating back", async () => {
        mockPhase = {name: "done"} as BrewPhase;
        await renderWithProviders(<Brew/>);
        expect(screen.getByTestId("brew-ending")).toBeTruthy();
        await fireEvent.press(screen.getByLabelText("Show the chart across the whole width"));
        expect(screen.queryByTestId("brew-ending")).toBeNull();
        await fireEvent.press(screen.getByLabelText(/^Show the rating/));
        expect(screen.getByTestId("brew-ending")).toBeTruthy();
    });

    it("sends the machine nothing when it is folded and unfolded", async () => {
        mockView = "1";
        await renderWithProviders(<Brew/>);
        await fold(FOLDED);
        expect(screen.queryByTestId("brew-ladder-pane")).toBeNull();
        expect(within(screen.getByTestId("brew-band-region")).getByTestId("ladder")).toBeTruthy();
        await fold(UNFOLDED);
        expect(screen.getByTestId("brew-ladder-pane")).toBeTruthy();
        for (const command of [mockStart, mockStartInPro, mockBrew, mockStartBrew,
            mockCancelBrew, mockPauseBrew, mockResumeBrew]) {
            expect(command).not.toHaveBeenCalled();
        }
    });

    it("starts a new brew once, however often it is folded", async () => {
        await renderWithProviders(<Brew/>);
        await fold(FOLDED);
        await fold(UNFOLDED);
        expect(mockStart).toHaveBeenCalledTimes(1);
    });

    it("puts Stop waiting under the ladder while it reconnects", async () => {
        mockPhase = {
            name: "outOfContact", was: {name: "pouring", pour: 1, pours: 2}, linked: false
        };
        await renderWithProviders(<Brew/>);
        expect(screen.getByTestId("brew-ladder-pane")).toBeTruthy();
        const actions = screen.getByTestId("brew-actions");
        expect(StyleSheet.flatten(actions.props.style).position).toBe("absolute");
        expect(within(actions).getByLabelText("Stop waiting")).toBeTruthy();
        expect(within(actions).queryByLabelText("Cancel")).toBeNull();
    });

    it("still asks before a brew that could stop one running, folded or not", async () => {
        mockMayStillBeBrewing = true;
        try {
            await renderWithProviders(<Brew/>);
            await fold(FOLDED);
            await fold(UNFOLDED);
            expect(mockStart).not.toHaveBeenCalled();
            await fireEvent.press(within(screen.getByTestId("brew-ending"))
                .getByLabelText("Brew anyway"));
            expect(mockStart).toHaveBeenCalledTimes(1);
        } finally {
            mockMayStillBeBrewing = false;
        }
    });

    it("measures its own sheet rather than the window", async () => {
        await renderWithProviders(<Brew/>);
        await fireEvent(screen.getByTestId("brew-screen"), "layout",
            {nativeEvent: {layout: {x: 0, y: 0, width: 580, height: 620}}});
        expect(screen.queryByTestId("brew-ladder-pane")).toBeNull();
    });

    it("draws a finished brew as one summary, with its rating beside it", async () => {
        mockPhase = {name: "done"};
        await renderWithProviders(<Brew/>);
        expect(screen.queryByTestId("brew-ladder-pane")).toBeNull();
        expect(screen.getByTestId("done-scroll")).toBeTruthy();
        const ending = screen.getByTestId("brew-ending");
        expect(StyleSheet.flatten(ending.props.style).position).toBe("absolute");
        expect(within(ending).getByTestId("brew-headline")).toBeTruthy();
        expect(within(ending).getByText("SAVE AS IMAGE")).toBeTruthy();

        await fold(FOLDED);
        expect(StyleSheet.flatten(screen.getByTestId("brew-ending").props.style).position)
            .not.toBe("absolute");
        expect(screen.getAllByTestId("brew-headline")).toHaveLength(1);
    });
});

describe("in the lowest window of an iPad", () => {
    const layOut = (id: string, height: number) => fireEvent(screen.getByTestId(id), "layout",
        {nativeEvent: {layout: {x: 0, y: 0, width: 560, height}}});
    const chart = () => screen.queryByLabelText(/^Brew trace/);
    const figures = () => screen.queryByTestId("brew-figures-slot");

    it("shows the figures or the chart, never one over the other", async () => {
        await renderWithProviders(<Brew/>);
        await layOut("brew-figures-slot", 70);
        await layOut("brew-band-region", 40);
        expect(figures()).toBeTruthy();
        expect(chart()).toBeNull();

        await fireEvent.press(screen.getByLabelText("Show the chart instead of the figures"));
        // Without the figures the region grows, and the choice has to stand.
        await layOut("brew-band-region", 123);
        expect(chart()).toBeTruthy();
        expect(figures()).toBeNull();

        await fireEvent.press(screen.getByLabelText("Show the figures instead of the chart"));
        await layOut("brew-band-region", 40);
        expect(figures()).toBeTruthy();
        expect(chart()).toBeNull();
    });

    it("shows both again once there is room", async () => {
        await renderWithProviders(<Brew/>);
        await layOut("brew-figures-slot", 70);
        await layOut("brew-band-region", 40);
        await layOut("brew-band-region", 400);
        expect(figures()).toBeTruthy();
        expect(chart()).toBeTruthy();
        expect(screen.queryByLabelText(/instead of the/)).toBeNull();
    });
});

it("keeps a finished brew on an upright iPad as one page", async () => {
    setWindow(PAD_UPRIGHT);
    try {
        mockPhase = {name: "pouring", pour: 1, pours: 2} as BrewPhase;
        const {rerender} = await renderWithProviders(<Brew/>);
        expect(screen.getByTestId("brew-ladder-pane")).toBeTruthy();
        mockPhase = {name: "done"} as BrewPhase;
        await rerender(<Brew/>);
        expect(screen.getByTestId("done-scroll")).toBeTruthy();
        expect(StyleSheet.flatten(screen.getByTestId("brew-screen").props.style).paddingBottom)
            .toBeLessThan(100);
    } finally {
        restoreWindow();
    }
});
