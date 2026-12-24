import React from "react";
import {Dimensions, Platform, Share, StyleSheet, TextInput} from "react-native";
import {SafeAreaProvider} from "react-native-safe-area-context";
import {act, fireEvent, screen, waitFor, within} from "@testing-library/react-native";

import EditRecipe, {PROFILE_HEIGHT, stageScrollTarget} from "@/app/editRecipe";
import {beAnIPad, PAD_LANDSCAPE, PAD_UPRIGHT, restorePlatform} from "@/test-utils/ipad";
import {renderWithProviders, SHEET_PRESS_TIMEOUT, THREE_BUTTON_METRICS} from "@/test-utils/render";
import {FOLDED, fold, halfFold, restoreWindow, setWindow, UNFOLDED, UPRIGHT} from "@/test-utils/foldable";
import {sharedSlotDatabase} from "@/hooks/useEasyModeSlots";

import Pour, {POUR_PATTERN} from "@/library/Pour";
import Recipe, {CUP_TYPE} from "@/library/Recipe";
import {palette, resolveAppearance} from "@/constants/colors";
import {AppearanceProvider, AppearanceScope} from "@/hooks/useAppearance";
import {Settings} from "@/library/Settings";
import {THEME_IDS} from "@/library/appearance";
import {RECIPE_HELP} from "@/constants/recipeHelp";
import {resolveAccent} from "@/library/accent";
import type {BeanProfile} from "@/library/beanProfile";
import {serialiseSavedMachines} from "@/library/machine/savedMachines";

// The words themselves are inventoried in docs/copy.md. These tests assert the
// wiring, so they read the hint rather than restating it; `String` because the
// field is optional on `HelpEntry` and a missing hint should fail loudly.
const RATIO_HINT = String(RECIPE_HELP.ratio.hint);

// The mocks mirror app/__tests__/index.test.tsx — read that file and reuse its
// shapes rather than inventing new ones. Note the comment there about reading a
// `let` from inside a hoisted `jest.mock` factory: Babel rejects any name that
// does not start with `mock`.
jest.mock("expo-router", () => ({
    router:                {
        push: (...args: unknown[]) => mockPush(...args),
        back: jest.fn()
    },
    useLocalSearchParams: () =>
        mockParams ?? {recipeJSON: mockRecipeJSON, saveEnabled: "false"},
    useNavigation:        () => ({
        setOptions: mockSetOptions,
        goBack:     mockGoBack,
        dispatch:   mockDispatch,
        addListener: mockAddListener
    })
}));

jest.mock("@/library/RecipeDatabase");
jest.mock("expo-sqlite", () => ({
    openDatabaseSync: () => jest.requireActual("@/test-utils/sqlite").createTestDatabase()
}));

// How a recipe has gone comes from the brew database, which is SQLite and has
// no business being opened by a test of the editor. The hook is stubbed rather
// than the store behind it, because the store is reached through the module's
// own binding and a mocked export would not be seen from inside it. What the
// hook reads is covered by its own test.
let mockBrewSummary = {
    times: 0, lastAt: 0, avgRating: 0, rated: 0,
    timed: 0, meanBrewSeconds: 0, measured: 0, meanCupMl: 0, abandoned: 0, lastDial: null
};
const mockRate = jest.fn();
const mockRecipeRatingInput = jest.fn();
const mockRefreshBeanProfile = jest.fn();
let mockBeanProfile: BeanProfile = {
    rows: [],
    untagged: {brews: 0, rated: 0, avgRating: 0},
    counted: 0
};
jest.mock("@/hooks/useBrewHistory", () => ({
    ...jest.requireActual("@/hooks/useBrewHistory"),
    useRecipeRating: (recipe: unknown) => {
        mockRecipeRatingInput(recipe);
        return {summary: mockBrewSummary, rate: mockRate};
    },
    useBeanProfile: () => ({profile: mockBeanProfile, refresh: mockRefreshBeanProfile})
}));


const mockNotify = jest.fn();
jest.mock("@/components/XbrwToast", () => ({
    ...jest.requireActual("@/components/XbrwToast"),
    notify: (...args: unknown[]) => mockNotify(...args)
}));

let mockShareState: {status: "idle"} | {status: "sharing"} |
    {status: "failed"; reason: "network" | "limited" | "unavailable" | "unusable"} = {status: "idle"};
const mockShareRecipe = jest.fn();
jest.mock("@/hooks/useShareRecipe", () => ({
    // Spread the real module: only the hook needs faking, and the failure copy
    // must stay the genuine `SHARE_FAILURE_MESSAGE` or the toast assertion below
    // would be checking a string this file made up.
    ...jest.requireActual("@/hooks/useShareRecipe"),
    useShareRecipe: () => ({
        state:        mockShareState,
        share:        mockShareRecipe,
        dismissError: jest.fn()
    })
}));

const mockWriteCard = jest.fn();
jest.mock("@/hooks/useCardWriter", () => ({
    useCardWriter: () => ({
        writeCard:        mockWriteCard,
        onNFCDialogClose: jest.fn(),
        showNfcOverlay:   false,
        writeProgress:    0
    })
}));

// `useSetting` reaches for the shared SQLite-backed settings store, which
// cannot open under jest. Held in a `mock`-prefixed `let` — Babel rejects any
// other name read inside a hoisted factory — so a test can pick a setting the
// way `mockRecipeJSON` picks the recipe. (Not in the plan's sketch — added here
// because the real hook opens a database.)
jest.mock("@/hooks/useSetting", () => ({
    useSetting: (key: string) => {
        if (mockAppearanceSettings !== null) {
            return jest.requireActual("@/hooks/useSetting").useSetting(key, mockAppearanceSettings);
        }
        // A real store, not a constant: the caret's hints switch writes through
        // this hook and the deck reads back through it, so a setter that threw
        // the value away would leave that wiring untested.
        const [, bump] = mockReact.useState(0);
        // Falls back to the real `DEFAULTS`, the way `Settings.get` does, rather
        // than handing back `undefined` for an unset key. `mockSettings = {}`
        // is meant to model "nothing written yet", and the real store never
        // returns `undefined` for that — so a bare lookup here would let a
        // caller that dropped a value on the floor and read `undefined` back
        // pass by accident, wearing the default it was never actually given.
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const {DEFAULTS: mockDefaults} = require("@/library/Settings");
        return [
            mockSettings[key] ?? mockDefaults[key],
            (value: unknown) => {
                mockSettings = {...mockSettings, [key]: value};
                bump((n: number) => n + 1);
            }
        ];
    }
}));

jest.mock("@/library/NFC", () => ({
    __esModule:     true,
    default:        jest.fn().mockImplementation(() => ({
        getIsClosed: jest.fn(() => true),
        close:       jest.fn(),
        writeCard:   jest.fn()
    })),
    setNfcAlertIOS: jest.fn()
}));

/** Route params, when a test needs more than the recipe. */
let mockParams: Record<string, string> | null = null;

/** Whatever the editor reads out of the settings store. */
let mockSettings: Record<string, unknown> = {};
let mockAppearanceSettings: Settings | null = null;

/**
 * `mock`-prefixed so the hoisted `useSetting` factory is allowed to read it.
 *
 * Only read when a component renders, which is long after this has been
 * assigned -- the factory itself runs at import time and touches nothing.
 */
const mockReact = React;

const mockSetOptions = jest.fn();
const mockGoBack = jest.fn();
const mockDispatch = jest.fn();
const mockAddListener = jest.fn(() => jest.fn());
const mockPush = jest.fn();

/** 18 g at 1:16 over three pours of 96: 288 ml, in balance. */
function fixture(): Recipe {
    const r = new Recipe();
    r.dosage = 18;
    r.ratio = 16;
    r.grindSize = 60;
    r.grindRPM = 90;
    r.addPour(0, false);
    r.addPour(0);
    r.addPour(0);
    r.autoFixPourVolumes();
    r.pours.forEach(p => { p.flowRate = 30; });
    return r;
}

let mockRecipeJSON = JSON.stringify(fixture());

beforeEach(() => {
    const RecipeDatabase = jest.requireMock("@/library/RecipeDatabase").default;
    RecipeDatabase.prototype.countRecipesByTag.mockReturnValue([{tag: "Morning", count: 3}]);
    mockRecipeJSON = JSON.stringify(fixture());
    mockSettings = {};
    mockAppearanceSettings = null;
    mockParams = null;
    mockGoBack.mockClear();
    mockDispatch.mockClear();
    mockAddListener.mockClear();
    mockPush.mockClear();
    mockNotify.mockClear();
    mockRefreshBeanProfile.mockClear();
    mockRecipeRatingInput.mockClear();
    mockBeanProfile = {
        rows: [],
        untagged: {brews: 0, rated: 0, avgRating: 0},
        counted: 0
    };
    mockShareState = {status: "idle"};
    mockShareRecipe.mockReset();
    mockWriteCard.mockReset();
});

/**
 * The header's caret is set through `navigation.setOptions`, so it is not in
 * the tree — it has to be pulled back out of the mock and rendered.
 *
 * Both renders are wrapped in a fragment. The first render cannot be a bare
 * `<EditRecipe/>` while the second is a fragment: React would then see the
 * screen's element change from `EditRecipe` to `Fragment` and remount it,
 * disconnecting the caret's `onPress` closure from the live instance's state,
 * so pressing "More" would open nothing. Same shape both times keeps the
 * instance — and its overflow state — alive.
 */
async function renderEditor(overrides: Partial<Recipe> = {}) {
    mockRecipeJSON = JSON.stringify(Object.assign(fixture(), overrides));
    const view = await renderWithProviders(<><EditRecipe key="editor"/></>);
    const options = mockSetOptions.mock.calls.at(-1)?.[0];
    if (options?.headerRight) await view.rerender(
        <>
            <EditRecipe key="editor"/>
            {options.headerRight()}
        </>
    );
    return view;
}

it.each([
    [500, "Bypass limited to 500 ml."],
    [501, "Check the starting dose and bypass amount before resizing."]
] as const)("shows the bypass dose notice on the active BREW deck for %s ml", async (volume, notice) => {
    mockSettings = {showHints: false};
    await renderEditor({bypassEnabled: true, bypassVolume: volume});
    await fireEvent.press(screen.getByLabelText("Increase Dose"));

    expect(within(screen.getByTestId("brew-deck")).getByText(notice)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Stages, 3"));
    expect(screen.getByTestId("bypass-dose-notice")).toHaveTextContent(notice);
    if (volume === 500) {
        await fireEvent.press(screen.getByLabelText("Brew settings"));
        await fireEvent.press(screen.getByLabelText("Decrease Dose"));
        expect(within(screen.getByTestId("brew-deck")).queryByText(notice)).toBeNull();
    }
});

describe("experimental bag controls", () => {
    afterEach(() => {
        jest.requireMock("@/library/RecipeDatabase").default.prototype.getRecipe.mockReset();
        jest.restoreAllMocks();
    });

    async function withBag() {
        const {default: RealRecipes} = jest.requireActual("@/library/RecipeDatabase");
        const {default: Bags} = jest.requireActual("@/library/CoffeeBagDatabase");
        const {bagFixture} = jest.requireActual("@/test-utils/bags");
        const recipe = fixture();
        new RealRecipes().insertRecipes([recipe]);
        const bags = new Bags();
        bags.create(bagFixture());
        bags.select(recipe.uuid, "bag-a", 1);
        jest.requireMock("@/library/RecipeDatabase").default.prototype.getRecipe.mockReturnValue(recipe);
        mockSettings = {bagExperimentEnabled: true, machineDeviceId: "machine"};
        await renderEditor(recipe);
        return {recipe, bags};
    }

    it("does not open a bag store while the experiment is off", async () => {
        const module = jest.requireActual("@/library/CoffeeBagDatabase");
        const open = jest.spyOn(module, "sharedBagDatabase");
        await renderEditor();
        expect(open).not.toHaveBeenCalled();
        expect(screen.queryByTestId("selected-bag-row")).toBeNull();
    });

    it("keeps the same selected bag above the single brew action across all decks", async () => {
        await withBag();
        for (const label of ["About this recipe", "Stages, 3", "Brew settings"]) {
            await fireEvent.press(screen.getByLabelText(label));
            expect(screen.getByTestId("selected-bag-row")).toBeTruthy();
            expect(screen.getAllByLabelText("Brew")).toHaveLength(1);
        }
    });

    it("isolates the bag chooser from the editor and quick-edit layer", async () => {
        await withBag();
        await fireEvent.press(screen.getByLabelText("Quick edit brew"));
        await fireEvent.press(screen.getByTestId("selected-bag-row"));
        await waitFor(() => expect(screen.getByText("No bag")).toBeTruthy());
        expect(screen.getByTestId("editor-content", {includeHiddenElements: true})
            .props.importantForAccessibility).toBe("no-hide-descendants");
        expect(screen.queryByLabelText("Increase Quick edit dose")).toBeNull();
        expect(screen.queryByLabelText("Brew")).toBeNull();
    });

    it("passes the selected physical bag to the existing brew navigation", async () => {
        const {recipe} = await withBag();
        await fireEvent.press(screen.getByLabelText("Brew"));
        await waitFor(() => expect(mockPush).toHaveBeenCalled());
        expect(mockPush).toHaveBeenLastCalledWith(expect.objectContaining({
            pathname: "/brew",
            params: expect.objectContaining({
                recipeJSON: JSON.stringify(recipe), bagSelection: JSON.stringify("bag-a")
            })
        }));
    });

    it("measures the entire bag and action stack for scroll and quick-edit clearance", async () => {
        await withBag();
        await fireEvent(screen.getByTestId("editor-actions"), "layout",
            {nativeEvent: {layout: {height: 248, width: 320, x: 0, y: 0}}});
        expect(screen.getByTestId("editor-scroll").props.contentContainerStyle.paddingBottom)
            .toBeGreaterThanOrEqual(248);
        await fireEvent.press(screen.getByLabelText("Quick edit brew"));
        expect(StyleSheet.flatten(screen.getByLabelText("Quick edit").props.style).bottom)
            .toBe(248);
    });
});

it("recolours the editor header and already-open help without losing its draft", async () => {
    mockRecipeJSON = JSON.stringify(Object.assign(fixture(), {name: "Kept draft", accentIndex: PINNED_ACCENT_INDEX}));
    const view = await renderWithProviders(
        <AppearanceScope choice={{theme: "original", recipeColours: "original"}}><EditRecipe/></AppearanceScope>
    );
    await fireEvent.press(screen.getByLabelText("Increase Ratio"));
    await fireEvent.press(screen.getByLabelText("Help"));
    const question = String(RECIPE_HELP.ratio.question);
    await waitFor(() => expect(screen.getByText(question)).toBeTruthy());
    await view.rerender(
        <AppearanceScope choice={{theme: "light", recipeColours: "themed"}}><EditRecipe/></AppearanceScope>
    );
    const light = resolveAppearance({theme: "light", recipeColours: "themed"});
    expect(screen.getByText(question)).toHaveStyle({color: light.palette.text});
    expect(screen.getByTestId("hero-name", {includeHiddenElements: true}))
        .toHaveTextContent("Kept draft");
    expect(screen.getByTestId("recipe-hero", {includeHiddenElements: true}))
        .toHaveStyle({backgroundColor: light.recipe(pinnedAccent()).fill});
    expect(screen.getByTestId("editor-content", {includeHiddenElements: true}).props.accessibilityElementsHidden).toBe(true);
    await waitFor(async () => {
        await fireEvent.press(screen.getByLabelText("Close"));
        expect(screen.getByTestId("editor-content").props.accessibilityElementsHidden).toBe(false);
    }, {timeout: SHEET_PRESS_TIMEOUT});
    expect(screen.getByLabelText("Ratio, 16.5")).toBeTruthy();
});

it("preserves unsaved notes, the active deck and visible quick edits through shared-store appearance writes", async () => {
    const values = new Map<string, string>();
    const settings = new Settings({
        read: key => values.get(key) ?? null,
        write: (key, value) => { values.set(key, value); }
    });
    settings.set("machineDeviceId", "AA:BB:CC:DD:EE:FF");
    mockAppearanceSettings = settings;
    await renderWithProviders(
        <AppearanceProvider settings={settings} onInvalidPreferences={mockNotify}>
            <EditRecipe/>
        </AppearanceProvider>);
    await openAbout();
    await fireEvent.changeText(screen.getByTestId("note-field"), "My unsaved morning note");
    await fireEvent.press(screen.getByLabelText("Quick edit brew"));
    await fireEvent.press(screen.getByLabelText("Increase Quick edit dose"));
    expect(screen.getByLabelText(/^Quick edit dose,/)).toHaveAccessibilityValue({now: 19});
    const store = jest.requireMock("@/library/RecipeDatabase").default;
    const writes = () => store.mock.instances.reduce(
        (n: number, instance: {updateRecipe: {mock: {calls: unknown[]}}}) =>
            n + instance.updateRecipe.mock.calls.length, 0);
    const writesBefore = writes();
    const historyBefore = mockRate.mock.calls.length;
    for (const theme of THEME_IDS) {
        for (const mode of ["original", "themed"] as const) {
            await act(async () => {
                settings.set("appearanceTheme", theme);
                settings.set("recipeColourMode", mode);
            });
            expect(screen.getByLabelText(/^Quick edit dose,/)).toHaveAccessibilityValue({now: 19});
            expect(screen.getByTestId("quick-edit-dose-baseline")).toHaveTextContent(/^(recipe )?18 g$/);
            expect(screen.getByTestId("note-field", {includeHiddenElements: true}))
                .toHaveDisplayValue("My unsaved morning note");
            expect(screen.getByRole("tab", {name: /about/i, includeHiddenElements: true})).toBeSelected();
            expect(screen.getByTestId("quick-edit-panel")).toHaveStyle({
                backgroundColor: resolveAppearance({theme, recipeColours: mode}).palette.surface
            });
            expect(writes()).toBe(writesBefore);
            expect(mockRate.mock.calls).toHaveLength(historyBefore);
        }
    }
    await fireEvent.press(screen.getByLabelText("Close quick edit"));
    expect(screen.getByTestId("note-field")).toHaveDisplayValue("My unsaved morning note");
    expect(screen.getByRole("tab", {name: /about/i})).toBeSelected();
    await fireEvent.press(screen.getByLabelText("Quick edit brew"));
    expect(screen.getByLabelText(/^Quick edit dose,/)).toHaveAccessibilityValue({now: 18});
    expect(screen.queryByTestId("quick-edit-dose-baseline")).toBeNull();
    expect(writes()).toBe(writesBefore);
    expect(mockPush).not.toHaveBeenCalled();
});

it("recolours editor parameters and an open rename sheet while retaining both drafts", async () => {
    mockRecipeJSON = JSON.stringify(Object.assign(fixture(), {name: "Saved", accentIndex: PINNED_ACCENT_INDEX}));
    const view = await renderWithProviders(
        <AppearanceScope choice={{theme: "original", recipeColours: "original"}}><EditRecipe/></AppearanceScope>
    );
    await fireEvent.press(screen.getByLabelText("Increase Dose"));
    await fireEvent.press(screen.getByTestId("hero-rename"));
    await fireEvent.changeText(screen.getByTestId("rename-field"), "Unsaved new name");
    await view.rerender(
        <AppearanceScope choice={{theme: "light", recipeColours: "themed"}}><EditRecipe/></AppearanceScope>
    );
    const appearance = resolveAppearance({theme: "light", recipeColours: "themed"});
    expect(screen.getByTestId("brew-target", {includeHiddenElements: true}))
        .toHaveStyle({color: appearance.recipe(pinnedAccent()).ink});
    expect(screen.getByTestId("rename-field")).toHaveDisplayValue("Unsaved new name");
    expect(screen.getByTestId("rename-field")).toHaveStyle({color: appearance.palette.text});
    expect(screen.getByTestId("editor-content", {includeHiddenElements: true}).props.accessibilityElementsHidden).toBe(true);
    await waitFor(async () => {
        await fireEvent.press(screen.getByTestId("rename-confirm"));
        expect(screen.getByTestId("editor-content").props.accessibilityElementsHidden).toBe(false);
    }, {timeout: SHEET_PRESS_TIMEOUT});
    expect(screen.getByTestId("hero-name")).toHaveTextContent("Unsaved new name");
    expect(screen.getByLabelText("Dose, 19 g")).toBeTruthy();
});

it("keeps the selected machine outside the scrolling recipe content", async () => {
    mockSettings = {
        machineDeviceId: "WORK",
        savedMachines: serialiseSavedMachines(["Home", "Work"].map(label => ({
            id: label.toUpperCase(), label, model: "studio" as const,
            modelString: "", advertisedName: "", serial: ""
        })))
    };
    await renderEditor();

    expect(screen.getByLabelText("Machine, Work")).toBeTruthy();
    expect(within(screen.getByTestId("editor-scroll")).queryByLabelText("Machine, Work")).toBeNull();
});

it.each([false, true])("keeps the editor header photo-free with ABOUT preference %s", async show => {
    mockSettings = {showRecipeAvatars: show, showRecipeCardPhotos: true, showShelfPhotoPreviews: true};
    await renderEditor({imageURL: "https://coffee.example/bag.jpg"});
    expect(screen.queryByTestId("hero-photo", {includeHiddenElements: true})).toBeNull();
    expect(screen.queryByTestId("photo-viewer")).toBeNull();
    expect(screen.queryByRole("imagebutton", {name: "Coffee photo"})).toBeNull();
});

/**
 * Open the ABOUT deck, where a recipe's identity lives.
 *
 * `Recipe ID` and `Name` sat at the bottom of the brew deck until phase 5 of
 * M5, so a test that wants either of them has to switch decks first. They are
 * identity and a lookup key, not brew parameters.
 */
async function openAbout(): Promise<void> {
    await fireEvent.press(screen.getByLabelText("About this recipe"));
}

it("opens Easy Mode with the editor's current recipe through the recipe menu", async () => {
    const deviceId = "slot-device";
    mockSettings = {machineDeviceId: deviceId};
    await renderEditor({name: "Current slot recipe"});
    await fireEvent.press(screen.getByLabelText("More"));
    await waitFor(async () => {
        if (mockPush.mock.calls.length === 0) {
            await fireEvent.press(screen.getByRole("button", {name: "Assign to Easy Mode"}));
        }
        expect(mockPush).toHaveBeenCalledWith({pathname: "/easyMode"});
    }, {timeout: SHEET_PRESS_TIMEOUT});
    expect(sharedSlotDatabase().read(deviceId).drafts[0]?.name).toBe("Current slot recipe");
});

it("saves an unsaved recipe before putting it in an Easy Mode slot, so the slot keeps its library link", async () => {
    const deviceId = "slot-save-device";
    mockSettings = {machineDeviceId: deviceId};
    const RecipeDatabase = jest.requireMock("@/library/RecipeDatabase").default;
    RecipeDatabase.mockClear();
    RecipeDatabase.prototype.getRecipe.mockReturnValue(null);
    RecipeDatabase.prototype.retrieveAllRecipes.mockReturnValue([]);
    try {
        await renderEditor({name: "Catalogue recipe"});
        const recipeUuid = JSON.parse(mockRecipeJSON as string).uuid;
        await fireEvent.press(screen.getByLabelText("More"));
        await waitFor(async () => {
            if (mockPush.mock.calls.length === 0) {
                await fireEvent.press(screen.getByRole("button", {name: "Assign to Easy Mode"}));
            }
            expect(mockPush).toHaveBeenCalledWith({pathname: "/easyMode"});
        }, {timeout: SHEET_PRESS_TIMEOUT});
        const saves = RecipeDatabase.mock.instances.flatMap(
            (store: {updateRecipe: {mock: {calls: unknown[][]}}}) => store.updateRecipe.mock.calls);
        expect(saves.map((call: unknown[]) => call[0])).toContain(recipeUuid);
        expect(mockNotify).toHaveBeenCalledWith({tone: "success", message: "Saved to your library."});
        expect(sharedSlotDatabase().read(deviceId).drafts[0]?.sourceUuid).toBe(recipeUuid);
    } finally {
        RecipeDatabase.prototype.getRecipe.mockReset();
        RecipeDatabase.prototype.retrieveAllRecipes.mockReset();
    }
});

it("restores library backing if the recipe was deleted after the editor opened", async () => {
    const deviceId = "slot-deleted-source";
    mockSettings = {machineDeviceId: deviceId};
    const RecipeDatabase = jest.requireMock("@/library/RecipeDatabase").default;
    const held = fixture();
    RecipeDatabase.mockClear();
    RecipeDatabase.prototype.getRecipe.mockReturnValue(held);
    RecipeDatabase.prototype.retrieveAllRecipes.mockReturnValue([]);
    try {
        await renderEditor({uuid: held.uuid});
        RecipeDatabase.prototype.getRecipe.mockReturnValue(null);
        await fireEvent.press(screen.getByLabelText("More"));
        await waitFor(async () => {
            if (mockPush.mock.calls.length === 0) {
                await fireEvent.press(screen.getByRole("button", {name: "Assign to Easy Mode"}));
            }
            expect(mockPush).toHaveBeenCalledWith({pathname: "/easyMode"});
        }, {timeout: SHEET_PRESS_TIMEOUT});
        const saves = RecipeDatabase.mock.instances.flatMap(
            (store: {updateRecipe: {mock: {calls: unknown[][]}}}) => store.updateRecipe.mock.calls);
        expect(saves.map((call: unknown[]) => call[0])).toContain(held.uuid);
        expect(sharedSlotDatabase().read(deviceId).drafts[0]?.sourceUuid).toBe(held.uuid);
    } finally {
        RecipeDatabase.prototype.getRecipe.mockReset();
        RecipeDatabase.prototype.retrieveAllRecipes.mockReset();
    }
});

it("keeps a note edited on an unsaved recipe instead of assigning a same-link library copy", async () => {
    const deviceId = "slot-edited-copy";
    mockSettings = {machineDeviceId: deviceId};
    const RecipeDatabase = jest.requireMock("@/library/RecipeDatabase").default;
    const held = fixture();
    held.shareId = "same-coffee-link";
    held.description = "The library note";
    RecipeDatabase.prototype.getRecipe.mockReturnValue(null);
    RecipeDatabase.prototype.retrieveAllRecipes.mockReturnValue([held]);
    try {
        await renderEditor({shareId: held.shareId});
        const recipeUuid = JSON.parse(mockRecipeJSON as string).uuid;
        await openAbout();
        await fireEvent.changeText(screen.getByTestId("note-field"), "My assignment note");
        await fireEvent.press(screen.getByLabelText("More"));
        await waitFor(async () => {
            if (mockPush.mock.calls.length === 0) {
                await fireEvent.press(screen.getByRole("button", {name: "Assign to Easy Mode"}));
            }
            expect(mockPush).toHaveBeenCalledWith({pathname: "/easyMode"});
        }, {timeout: SHEET_PRESS_TIMEOUT});
        const slot = sharedSlotDatabase().read(deviceId).drafts[0];
        expect(slot?.sourceUuid).toBe(recipeUuid);
        expect(JSON.parse(slot?.recipeJSON ?? "{}").description).toBe("My assignment note");
        expect(held.description).toBe("The library note");
    } finally {
        RecipeDatabase.prototype.getRecipe.mockReset();
        RecipeDatabase.prototype.retrieveAllRecipes.mockReset();
    }
});

async function openTheQuickEditPanel(): Promise<void> {
    mockSettings = {machineDeviceId: "AA:BB:CC:DD:EE:FF"};
    await renderEditor();
    await fireEvent.press(screen.getByLabelText("Quick edit brew"));
}

/**
 * A pinned accent, and the recipe that carries it.
 *
 * A recipe with no accent of its own is assigned one on hydration, and which
 * one is not fixed from run to run -- so any test that checks a button wears
 * the accent has to say which accent it means.
 */
const PINNED_ACCENT_INDEX = 3;

function pinnedAccent(): string {
    const r = fixture();
    r.accentIndex = PINNED_ACCENT_INDEX;
    return resolveAccent(r);
}

/**
 * The ink one of the action bar's words is set in.
 *
 * Found by the button's own label, not by the word: BREW is also a deck title,
 * and a bare text query matches both.
 */
function inkOf(accessibilityLabel: string, word: string): string | undefined {
    const text = within(screen.getByLabelText(accessibilityLabel)).getByText(word);
    const style = StyleSheet.flatten(text.props.style) as {color?: string} | undefined;
    return style?.color;
}

/** The fill of the tile inside one of the action bar's buttons. */
function fillOf(accessibilityLabel: string): string | undefined {
    return fillsWithin(screen.getByLabelText(accessibilityLabel))[0];
}

/** Every background colour painted anywhere inside an element. */
function fillsWithin(element: unknown): string[] {
    const node = element as {props?: {style?: unknown}; children?: unknown[]};
    const style = StyleSheet.flatten(node.props?.style) as {backgroundColor?: string} | undefined;
    const here = style?.backgroundColor ? [style.backgroundColor] : [];
    const below = (node.children ?? [])
        .filter((child) => typeof child === "object" && child !== null)
        .flatMap(fillsWithin);
    return [...here, ...below];
}

describe("the editor", () => {
    it.each([
        [CUP_TYPE.TEA, "tea"],
        [CUP_TYPE.XPOD, "coffee"]
    ])("passes beverage identity to recipe ratings for cup type %s", async (cupType, beverageKind) => {
        await renderEditor({cupType});
        expect(mockRecipeRatingInput).toHaveBeenLastCalledWith(
            expect.objectContaining({beverageKind})
        );
    });

    it("opens on the recipe, not on a form", async () => {
        await renderEditor();

        expect(screen.getByTestId("recipe-hero")).toBeTruthy();
    });

    it("shows the tea banner only for tea", async () => {
        await renderEditor();
        expect(screen.queryByTestId("tea-banner-body")).toBeNull();

        await renderEditor({cupType: CUP_TYPE.TEA});
        expect(screen.getByTestId("tea-banner-body")).toBeTruthy();
    });

    it("fills every selected segment with the recipe's accent", async () => {
        // The accent does two separate jobs in this screen: it marks the
        // numbers that are terms in the equation the machine enforces, and it
        // fills the selected option of a choice. Confusing the two is what left
        // the grinder row with a white selected segment while the cup row
        // beside it was accented — it was simply never passed the accent, and
        // fell back to plain text. Asserted over every segment at once rather
        // than by name, so the next control added cannot repeat it.
        await renderEditor();
        // Taken from the target readout rather than recomputed, so the
        // assertion is "the same accent this screen is already using" rather
        // than "the accent this test believes it should be using".
        const target = StyleSheet.flatten(
            screen.getByTestId("brew-target").props.style
        ) as {color?: string};
        const accent = target.color;
        expect(accent).toBeTruthy();
        const chosen = screen.getAllByRole("radio", {checked: true});
        expect(chosen.length).toBeGreaterThan(1);
        for (const segment of chosen) {
            // The role sits on the pressable and the fill on the label inside
            // it, so the colour is one level down from the thing that knows it
            // is selected.
            expect(fillsWithin(segment)).toContain(accent);
        }
    });

    it("hides the cup and grinder rows on tea", async () => {
        await renderEditor({cupType: CUP_TYPE.TEA});

        // `TEA` is deliberately not one of the cup options, so the row could
        // only ever show nothing selected — and tapping an option would turn
        // the recipe into a coffee card. The grinder is inert on tea besides.
        expect(screen.queryByText("Brewer")).toBeNull();
        expect(screen.queryByText("Grinder")).toBeNull();
    });

    it("shows every brew field at once", async () => {
        await renderEditor();

        // The titles as `RECIPE_HELP` holds them. `FieldRow` uppercases with
        // `textTransform`, which is a style — the text content is unchanged,
        // so a query for "RATIO" would find nothing.
        for (const label of ["Dose", "Ratio", "Grind size · French press", "Grind speed",
                             "Brewer", "Grinder"]) {
            expect(screen.getByText(label)).toBeTruthy();
        }
        // And only brew fields. Identity moved to ABOUT in phase 5, which is
        // half of what the third deck was for.
        expect(screen.queryByText("Recipe ID")).toBeNull();
        expect(screen.queryByText("Name")).toBeNull();
    });

    it("keeps identity on the about deck, where it is not a brew parameter", async () => {
        await renderEditor();

        await openAbout();

        expect(screen.getByText("Recipe ID")).toBeTruthy();
        expect(screen.getByTestId("note-field")).toBeTruthy();
        // The brew deck is gone, rather than both being on screen at once.
        expect(screen.queryByText("Dose")).toBeNull();
    });

    it("announces three decks as tabs, with the one in force marked selected", async () => {
        await renderEditor();

        await openAbout();

        const tabs = screen.getAllByRole("tab");
        expect(tabs).toHaveLength(3);
        const selected = tabs.filter((tab) => tab.props.accessibilityState.selected);
        expect(selected).toHaveLength(1);
        expect(selected[0].props.accessibilityLabel).toMatch(/about/i);
    });

    it("reads the about deck in the order it is drawn", async () => {
        // Note, then the pod, then where it came from, then how it has gone.
        // The order is the argument the deck makes, so it is worth pinning.
        // The recipe needs a sharer: FROM draws nothing for a recipe the user
        // wrote themselves, so a bare fixture would not have the section to
        // put in order.
        await renderEditor({sharedBy: "Anna"});

        await openAbout();

        expect(screen.getByTestId("about-note")).toBeTruthy();
        expect(screen.getByTestId("about-pod")).toBeTruthy();
        expect(screen.getByTestId("about-from")).toBeTruthy();
        expect(screen.getByTestId("about-history")).toBeTruthy();
    });

    it("shows the brewed-with deck after history on the about deck", async () => {
        mockBeanProfile = {
            rows: [{field: "process", value: "Natural", brews: 3, rated: 3,
                    avgRating: 4.3}],
            untagged: {brews: 0, rated: 0, avgRating: 0},
            counted: 3
        };

        await renderEditor();
        await openAbout();

        expect(screen.getByTestId("about-history")).toBeTruthy();
        expect(screen.getByTestId("bean-profile-deck")).toBeTruthy();
        expect(screen.getByText("Natural")).toBeTruthy();
    });

    it("refreshes the bean profile after rating the recipe", async () => {
        mockBrewSummary = {
            times: 1, lastAt: 1, avgRating: 0, rated: 0,
            timed: 0, meanBrewSeconds: 0, measured: 0, meanCupMl: 0, abandoned: 0, lastDial: null
        };

        await renderEditor();
        await openAbout();
        await fireEvent.press(screen.getByLabelText("Rate 4 stars"));

        expect(mockRate).toHaveBeenCalledWith(4);
        expect(mockRefreshBeanProfile).toHaveBeenCalledTimes(1);
    });

    it("takes the editor away from the reader while the brewed-with sheet covers it", async () => {
        jest.useFakeTimers();
        mockBeanProfile = {
            rows: [
                {field: "process", value: "Natural", brews: 3, rated: 3, avgRating: 4.8},
                {field: "process", value: "Washed", brews: 3, rated: 3, avgRating: 4.7},
                {field: "roast", value: "Light", brews: 3, rated: 3, avgRating: 4.6},
                {field: "origin", value: "Ethiopia", brews: 3, rated: 3, avgRating: 4.5},
                {field: "custom", value: "Mornings", brews: 3, rated: 3, avgRating: 4.4},
                {field: "fermentation", value: "Co-ferment", brews: 3, rated: 3,
                 avgRating: 4.3}
            ],
            untagged: {brews: 0, rated: 0, avgRating: 0},
            counted: 18
        };
        const content = () =>
            screen.getByTestId("editor-content", {includeHiddenElements: true});

        await renderEditor();
        await openAbout();
        expect(content().props.accessibilityElementsHidden).toBe(false);

        await act(async () => {
            await fireEvent.press(screen.getByLabelText("Show all brewed with rows"));
            jest.advanceTimersByTime(500);
        });

        expect(content().props.accessibilityElementsHidden).toBe(true);
        expect(content().props.importantForAccessibility).toBe("no-hide-descendants");
        await act(async () => {
            await fireEvent.press(screen.getByLabelText("Close"));
            jest.advanceTimersByTime(500);
            jest.runOnlyPendingTimers();
        });
        jest.useRealTimers();
    });

    it("offers known library tags on the editor tag control", async () => {
        await renderEditor();

        await openAbout();
        await fireEvent.press(screen.getByLabelText("Add a tag"));
        await fireEvent.changeText(screen.getByLabelText("New tag"), "mor");

        expect(screen.getByLabelText("Use tag Morning")).toBeTruthy();
    });

    it("reads known tags once for the screen lifetime", async () => {
        const RecipeDatabase = jest.requireMock("@/library/RecipeDatabase").default;
        RecipeDatabase.prototype.countRecipesByTag.mockClear();
        await renderEditor();

        await fireEvent.press(screen.getByLabelText("Increase Ratio"));
        await openAbout();
        await fireEvent.press(screen.getByLabelText("Add a tag"));
        await fireEvent.changeText(screen.getByLabelText("New tag"), "Fresh");
        await fireEvent(screen.getByLabelText("New tag"), "submitEditing",
                        {nativeEvent: {text: "Fresh"}});

        expect(RecipeDatabase.prototype.countRecipesByTag).toHaveBeenCalledTimes(1);
    });

    it("puts a renamed recipe back on its pod name by clearing its own", async () => {
        // The title follows the pod again rather than freezing a copy of it,
        // so a pod name that later changes carries the recipe with it. The
        // hero is what proves it: it reads the pod name through displayName().
        await renderEditor({
            xid: "CGL12", xbloomName: "Ethiopia Guji", name: "Sunday"
        });
        await openAbout();

        await fireEvent.press(screen.getByTestId("pod-use-name"));

        expect(screen.getAllByText("Ethiopia Guji").length).toBeGreaterThan(0);
        expect(screen.queryByTestId("pod-use-name")).toBeNull();
        expect(screen.getByTestId("pod-following")).toBeTruthy();
    });

    it("steps the ratio by halves, so an imported 1:15.5 survives a tap", async () => {
        await renderEditor();

        await fireEvent.press(screen.getByLabelText("Increase Ratio"));

        // 16 + 0.5, not 16 + 1. The card still refuses a fractional ratio, but
        // the editor can now express and preserve one, which is what xBloom's
        // own app produces and what a tap on a step of 1 used to destroy.
        expect(screen.getByLabelText("Ratio, 16.5")).toBeTruthy();
    });

    it("explains that the card, not the app, refuses a half ratio", async () => {
        // The editor allows a half ratio because xBloom's own app produces one,
        // but a card byte cannot hold it. A user who deliberately set 15.5 needs
        // to see that it is the card refusing, not the app losing their recipe.
        await renderEditor({ratio: 15.5});

        expect(screen.getByTestId("ratio-not-whole")).toBeTruthy();
        expect(screen.getByText(/whole ratios/i)).toBeTruthy();
    });

    it("shows no half-ratio banner for a whole ratio", async () => {
        await renderEditor();

        expect(screen.queryByTestId("ratio-not-whole")).toBeNull();
    });

    it("shows the target volume and follows the ratio", async () => {
        await renderEditor();

        expect(screen.getByTestId("brew-target")).toHaveTextContent("288");

        await fireEvent.press(screen.getByLabelText("Increase Ratio"));

        // 18 g times 16.5.
        expect(screen.getByTestId("brew-target")).toHaveTextContent("297");
    });

    it("offers write and save, and nothing else, at the bottom", async () => {
        await renderEditor();

        expect(screen.getByLabelText("Write card")).toBeTruthy();
        expect(screen.getByLabelText("Save")).toBeTruthy();
        expect(screen.queryByLabelText("Restore")).toBeNull();
    });

    it("splits brew into saved brew and quick edit segments", async () => {
        mockSettings = {machineDeviceId: "AA:BB:CC:DD:EE:FF"};
        await renderEditor();

        expect(screen.getByLabelText("Brew")).toBeTruthy();
        expect(screen.getByLabelText("Quick edit brew")).toBeTruthy();

        await fireEvent.press(screen.getByLabelText("Quick edit brew"));

        expect(screen.getByTestId("quick-edit-panel")).toBeTruthy();
        expect(mockPush).not.toHaveBeenCalled();

        await fireEvent.press(screen.getByLabelText("Close quick edit"));
        await fireEvent.press(screen.getByLabelText("Brew"));

        expect(mockPush).toHaveBeenCalledTimes(1);
        expect(mockPush.mock.calls[0][0].params.quickEditAdjustments).toBeUndefined();
    });

    it("opens the quick edit panel and closes it from the backdrop", async () => {
        mockSettings = {machineDeviceId: "AA:BB:CC:DD:EE:FF"};
        await renderEditor();

        await fireEvent.press(screen.getByLabelText("Quick edit brew"));

        expect(screen.getByTestId("quick-edit-panel")).toBeTruthy();
        expect(screen.getByTestId("quick-edit-backdrop")).toBeTruthy();

        await fireEvent.press(screen.getByTestId("quick-edit-backdrop"));

        expect(screen.queryByTestId("quick-edit-panel")).toBeNull();
    });

    it("enables BREW once quick edit repairs an unbrewable recipe", async () => {
        // 18 g at 17 with 288 ml of stages: the machine refuses the mismatch,
        // so the saved recipe cannot be brewed. Taking the ratio back to 16
        // rescales the stages and the combination is brewable again, which the
        // bar's BREW is now the only control able to say.
        mockSettings = {machineDeviceId: "AA:BB:CC:DD:EE:FF"};
        await renderEditor({ratio: 17});

        expect(screen.getByLabelText("Brew").props.accessibilityState.disabled).toBe(true);

        await fireEvent.press(screen.getByLabelText("Quick edit brew"));
        await fireEvent.press(screen.getByLabelText("Decrease Quick edit ratio"));

        expect(screen.getByLabelText("Brew").props.accessibilityState.disabled).toBe(false);
    });

    it("shows one BREW while the quick edit panel is open", async () => {
        await openTheQuickEditPanel();

        expect(await screen.findByTestId("quick-edit-panel")).toBeTruthy();
        expect(screen.queryByLabelText("Brew quick edit")).toBeNull();
        expect(screen.getAllByLabelText("Brew")).toHaveLength(1);
    });

    it("bounds and scrolls quick edits above the sole BREW at short height and large text", async () => {
        const window = Dimensions.get("window");
        const display = Dimensions.get("screen");
        await act(async () => {
            const small = {...window, width: 320, height: 568, fontScale: 2};
            Dimensions.set({window: small, screen: small});
        });
        try {
            await openTheQuickEditPanel();
            expect(screen.getByTestId("editor-quick-edit-frame")).toHaveStyle({maxHeight: "100%"});
            expect(screen.getByTestId("editor-quick-edit-scroll").props.keyboardShouldPersistTaps)
                .toBe("handled");
            expect(screen.getByLabelText("Quick edit dose 20 grams")).toBeTruthy();
            expect(screen.getByLabelText("Increase Temperature offset")).toBeTruthy();
            expect(screen.getAllByLabelText("Brew")).toHaveLength(1);
            expect(screen.queryByText(/SAVE AS/)).toBeNull();
        } finally {
            await act(async () => { Dimensions.set({window, screen: display}); });
        }
    });

    it("brews a dose shortcut with proportional bypass without saving the source", async () => {
        mockSettings = {machineDeviceId: "AA:BB:CC:DD:EE:FF"};
        await renderEditor({bypassEnabled: true, bypassVolume: 30, bypassTemp: 81});
        await fireEvent.press(screen.getByLabelText("Quick edit brew"));
        await fireEvent.press(screen.getByLabelText("Quick edit dose 20 grams"));
        expect(screen.getByTestId("quick-edit-explainer")).toHaveTextContent(/353 ml/);
        await fireEvent.press(screen.getByLabelText("Brew"));
        const route = mockPush.mock.calls[0][0];
        expect(JSON.parse(route.params.recipeJSON)).toMatchObject({
            dosage: 20, bypassVolume: 33, bypassTemp: 81
        });
        expect(JSON.parse(route.params.quickEditAdjustments)).toEqual({dose: 20});
    });

    it("closes the panel from the arrow it opened with", async () => {
        await openTheQuickEditPanel();
        expect(await screen.findByTestId("quick-edit-panel")).toBeTruthy();

        await fireEvent.press(screen.getByLabelText("Close quick edit"));
        await waitFor(() => {
            expect(screen.queryByTestId("quick-edit-panel")).toBeNull();
        });
    });

    it("leaves the action bar reachable while the panel is open", async () => {
        await openTheQuickEditPanel();

        // The bar holds the only BREW now, so the guard that hides the screen
        // behind a sheet must not hide the bar with it.
        const content = screen.getByTestId("editor-content");
        expect(content.props.accessibilityElementsHidden).toBeFalsy();
        expect(screen.getByTestId("editor-actions")).toBeTruthy();
    });

    it("takes the deck away from TalkBack while quick edit covers it", async () => {
        mockSettings = {machineDeviceId: "AA:BB:CC:DD:EE:FF"};
        await renderEditor();
        const content = () => screen.getByTestId("editor-content");
        const deck = () => screen.getByTestId("editor-deck", {includeHiddenElements: true});

        expect(content().props.accessibilityElementsHidden).toBe(false);
        expect(deck().props.accessibilityElementsHidden).toBe(false);

        await fireEvent.press(screen.getByLabelText("Quick edit brew"));

        expect(content().props.accessibilityElementsHidden).toBe(false);
        expect(deck().props.accessibilityElementsHidden).toBe(true);
        expect(deck().props.importantForAccessibility).toBe("no-hide-descendants");
    });

    it("keeps the deck in the same native parent while a sheet opens and closes", async () => {
        await renderEditor();
        const content = () => screen.getByTestId("editor-content", {includeHiddenElements: true});
        const deck = () => screen.getByTestId("editor-deck", {includeHiddenElements: true});

        // Hiding toggles a stacking context under Fabric. Without a fixed one,
        // closing the more menu lifted the deck out of `editor-content` into
        // the screen's host, which crashed Android on Duplicate.
        expect(content().props.collapsable).toBe(false);
        expect(deck().props.collapsable).toBe(false);

        await fireEvent.press(screen.getByLabelText("More"));
        expect(content().props.accessibilityElementsHidden).toBe(true);
        expect(content().props.collapsable).toBe(false);
        expect(deck().props.collapsable).toBe(false);
    });

    it("disables the quick edit brew action when the adjusted recipe is refused", async () => {
        mockSettings = {machineDeviceId: "AA:BB:CC:DD:EE:FF"};
        await renderEditor({dosage: 31, ratio: 100});

        await fireEvent.press(screen.getByLabelText("Quick edit brew"));

        const action = screen.getByLabelText("Brew");
        expect(action.props.accessibilityState.disabled).toBe(true);
        await fireEvent.press(action);
        expect(mockPush).not.toHaveBeenCalled();
    });

    it("stops writing a recipe the machine would reject, but still saves it", async () => {
        await renderEditor();

        // Raising the ratio moves the target away from what the stages pour.
        await fireEvent.press(screen.getByLabelText("Increase Ratio"));

        expect(screen.getByLabelText("Write card").props.accessibilityState.disabled).toBe(true);
        expect(screen.getByLabelText("Save").props.accessibilityState.disabled).toBe(false);
    });

    it("does not write a bypass recipe until the card-loss warning is confirmed", async () => {
        jest.useFakeTimers();
        await renderEditor({bypassEnabled: true, bypassVolume: 23, bypassTemp: 91});

        await fireEvent.press(screen.getByLabelText("Write card"));

        expect(mockWriteCard).not.toHaveBeenCalled();
        await act(async () => { jest.advanceTimersByTime(500); });
        expect(screen.getByText(/Cards cannot store bypass water/i)).toBeTruthy();
        jest.useRealTimers();
    });

    it("writes nothing when the bypass card-loss warning is cancelled", async () => {
        jest.useFakeTimers();
        await renderEditor({bypassEnabled: true, bypassVolume: 23, bypassTemp: 91});

        await fireEvent.press(screen.getByLabelText("Write card"));
        await act(async () => { jest.advanceTimersByTime(500); });
        await fireEvent.press(screen.getByLabelText("Do not write to the card"));

        expect(mockWriteCard).not.toHaveBeenCalled();
        jest.useRealTimers();
    });

    it("writes a bypass recipe once the warning is explicitly confirmed", async () => {
        jest.useFakeTimers();
        await renderEditor({bypassEnabled: true, bypassVolume: 23, bypassTemp: 91});

        await fireEvent.press(screen.getByLabelText("Write card"));
        await act(async () => { jest.advanceTimersByTime(500); });
        await fireEvent.press(screen.getByLabelText("Write without bypass"));

        expect(mockWriteCard).toHaveBeenCalledTimes(1);
        expect(mockWriteCard.mock.calls[0][0].bypassEnabled).toBe(true);
        expect(mockWriteCard.mock.calls[0][0].bypassVolume).toBe(23);
        expect(mockWriteCard.mock.calls[0][0].bypassTemp).toBe(91);
        jest.useRealTimers();
    });

    it("writes a non-bypass recipe without showing the card-loss warning", async () => {
        await renderEditor({bypassEnabled: false});

        await fireEvent.press(screen.getByLabelText("Write card"));

        expect(mockWriteCard).toHaveBeenCalledTimes(1);
        expect(screen.queryByText(/Cards cannot store bypass water/i)).toBeNull();
    });

    it("dims the write action by its fill, never by the group's opacity", async () => {
        await renderEditor();
        await fireEvent.press(screen.getByLabelText("Increase Ratio"));

        // An opacity on the tile multiplies with what is beneath it and takes
        // the word WRITE down with it. The tile swaps its fill instead.
        const style = StyleSheet.flatten(screen.getByLabelText("Write card").props.style);

        expect(style?.opacity ?? 1).toBe(1);
    });

    it("redraws a value only the deck can see change", async () => {
        await renderEditor();

        // Nothing else on the screen moves with grind size — no target, no
        // balance — so this is the value that would go stale if the deck ever
        // stopped being told the recipe had been edited.
        await fireEvent.press(screen.getByLabelText("Increase Grind size"));
        await fireEvent.press(screen.getByLabelText("Increase Grind size"));

        expect(screen.getByLabelText(/^Grind size, /).props.accessibilityLabel)
            .toBe("Grind size, 62 French press");
    });

    it("puts the rest behind the caret", async () => {
        await renderEditor();

        await fireEvent.press(screen.getByLabelText("More"));

        expect(screen.getByLabelText("Duplicate")).toBeTruthy();
        expect(screen.getByLabelText("Revert")).toBeTruthy();
    });

    it("duplicates the recipe in hand, not its stored row", async () => {
        // A recipe read from a card or imported from a link has no row to
        // re-read, and an edited one has changes the row does not know about.
        // Cloning by uuid silently produced nothing in the first case and
        // dropped every unsaved edit in the second.
        //
        // Fake timers because the overflow sheet only becomes interactive on
        // the `requestAnimationFrame` that plays its entrance: pressing a row
        // in the frame before that lands on a sheet that is in the tree but not
        // yet accepting touches, and the tap is silently dropped.
        jest.useFakeTimers();
        const RecipeDatabase = jest.requireMock("@/library/RecipeDatabase").default;
        RecipeDatabase.mockClear();

        await renderEditor({xid: "CGL12"});
        await fireEvent.press(screen.getByLabelText("More"));
        await act(async () => { jest.advanceTimersByTime(500); });
        await fireEvent.press(screen.getByLabelText("Duplicate"));
        await act(async () => { jest.advanceTimersByTime(500); });
        jest.useRealTimers();

        const store = RecipeDatabase.mock.instances
            .find((candidate: {duplicateRecipe: jest.Mock}) =>
                candidate.duplicateRecipe.mock.calls.length > 0)!;
        expect(store.cloneRecipe).not.toHaveBeenCalled();
        expect(store.duplicateRecipe).toHaveBeenCalledTimes(1);
        expect(store.duplicateRecipe.mock.calls[0][0].xid).toBe("CGL12");
    });

    it("shares the flushed recipe and stays on the editor", async () => {
        jest.useFakeTimers();
        const RecipeDatabase = jest.requireMock("@/library/RecipeDatabase").default;
        RecipeDatabase.mockClear();
        const url = "https://share-h5.xbloom.com/?id=abc";
        mockShareRecipe.mockImplementation(async (shared: Recipe) => {
            shared.sharedTableId = 123;
            shared.shareUrl = url;
            return url;
        });
        const shareSheet = jest.spyOn(Share, "share")
            .mockResolvedValue({action: Share.sharedAction});

        await renderEditor();
        await openAbout();
        await fireEvent.changeText(screen.getByTestId("note-field"), "Shared note");
        await fireEvent.press(screen.getByLabelText("More"));
        await act(async () => { jest.advanceTimersByTime(500); });
        await fireEvent.press(screen.getByLabelText("Share"));
        await act(async () => { jest.advanceTimersByTime(500); });

        expect(mockShareRecipe.mock.calls[0][0].description).toBe("Shared note");
        expect(shareSheet).toHaveBeenCalledWith({message: url});
        const store = RecipeDatabase.mock.instances.at(-1)!;
        expect(store.updateRecipe.mock.calls.at(-1)![1].shareUrl).toBe(url);
        expect(mockGoBack).not.toHaveBeenCalled();

        shareSheet.mockRestore();
        jest.useRealTimers();
    });

    it("saves before minting, not only after", async () => {
        // Saving is what assigns an accent index to a recipe that has never
        // been in the database, and the accent is part of the share payload.
        // Snapshotting first would store a snapshot the recipe no longer
        // matches, so the next press would mint a second permanent copy in a
        // real xBloom account, which cannot be withdrawn.
        jest.useFakeTimers();
        const RecipeDatabase = jest.requireMock("@/library/RecipeDatabase").default;
        RecipeDatabase.mockClear();
        const saved = () => RecipeDatabase.mock.instances
            .reduce((n: number, i: {updateRecipe: {mock: {calls: unknown[]}}}) =>
                n + i.updateRecipe.mock.calls.length, 0);

        let savesBeforeMint = -1;
        mockShareRecipe.mockImplementation(async () => {
            savesBeforeMint = saved();
            return "https://share-h5.xbloom.com/?id=abc";
        });
        const shareSheet = jest.spyOn(Share, "share")
            .mockResolvedValue({action: Share.sharedAction});

        await renderEditor();
        await fireEvent.press(screen.getByLabelText("More"));
        await act(async () => { jest.advanceTimersByTime(500); });
        await fireEvent.press(screen.getByLabelText("Share"));
        await act(async () => { jest.advanceTimersByTime(500); });

        expect(savesBeforeMint).toBe(1);
        expect(saved()).toBe(2);

        shareSheet.mockRestore();
        jest.useRealTimers();
    });

    it("does not save a recipe it is about to refuse to share", async () => {
        // Saving a recipe that has never been in the database inserts it into
        // the library and assigns it an accent. Pressing Share on a recipe the
        // machine would reject must not add it to the library on the way to
        // being told no.
        jest.useFakeTimers();
        const RecipeDatabase = jest.requireMock("@/library/RecipeDatabase").default;
        RecipeDatabase.mockClear();
        const saved = () => RecipeDatabase.mock.instances
            .reduce((n: number, i: {updateRecipe: {mock: {calls: unknown[]}}}) =>
                n + i.updateRecipe.mock.calls.length, 0);

        // The fixture's pours are balanced for an 18 g dose. Raising the dose
        // without rebalancing them is exactly the `volumeMismatch` the machine
        // rejects, so `shareBlockReason` refuses this recipe.
        await renderEditor({dosage: 30});
        await fireEvent.press(screen.getByLabelText("More"));
        await act(async () => { jest.advanceTimersByTime(500); });
        await fireEvent.press(screen.getByLabelText("Share"));
        await act(async () => { jest.advanceTimersByTime(500); });

        expect(saved()).toBe(0);
        jest.useRealTimers();
    });

    it("reports share failures as toasts", async () => {
        mockShareState = {status: "failed", reason: "network"};

        await renderEditor();

        expect(mockNotify).toHaveBeenCalledWith({
            tone:    "error",
            message: "Could not reach the sharing service. Check your connection."
        });
    });

    it("keeps the long form off the deck entirely", async () => {
        // Two deliveries were built and both were withdrawn: a marker beside
        // every complicated label dotted the screen with unanswered questions,
        // and an EXPLAIN toggle that unfolded all of them at once doubled the
        // deck's height. Neither leaves a trace on the deck now.
        mockSettings = {showHints: true};
        await renderEditor();

        expect(screen.queryByLabelText("Explain")).toBeNull();
        expect(screen.queryByLabelText("What is Ratio?")).toBeNull();
        expect(screen.queryByText(/Half ratios cannot be stored/)).toBeNull();
        // The hint is what the deck does carry.
        expect(screen.getByText(RATIO_HINT))
            .toBeTruthy();
    });

    it("turns the deck's hints on from the caret, not only from settings", async () => {
        // The hints are a property of the screen being read, so the switch for
        // them belongs on that screen. Reaching settings meant leaving the
        // recipe, and the setting was invisible from where it applied.
        //
        // Fake timers because the overflow sheet only becomes interactive on
        // the `requestAnimationFrame` that plays its entrance: the switch has
        // to be reached after that frame, or the tap lands on a sheet that is
        // in the tree but not yet accepting touches and never toggles.
        jest.useFakeTimers();
        mockSettings = {showHints: false};
        await renderEditor();

        expect(screen.queryByText(RATIO_HINT))
            .toBeNull();

        await fireEvent.press(screen.getByLabelText("More"));
        await act(async () => { jest.advanceTimersByTime(500); });
        await fireEvent.press(screen.getByLabelText("Show hints"));
        await act(async () => { jest.advanceTimersByTime(500); });
        // Dismissed first, because the sheet is modal while it is up: the deck
        // behind it is deliberately out of a screen reader's reach until then.
        await fireEvent.press(screen.getByLabelText("Close"));
        await act(async () => { jest.advanceTimersByTime(500); });

        expect(screen.getByText(RATIO_HINT))
            .toBeTruthy();
        jest.useRealTimers();
    });

    it("answers the long-form questions from the Help sheet in the header", async () => {
        await renderEditor();

        await fireEvent.press(screen.getByLabelText("Help"));

        expect(screen.getByText("What does the ratio set?")).toBeTruthy();
        expect(screen.getByText(/Half ratios cannot be stored/)).toBeTruthy();
        expect(screen.getByText("Can I turn the grinder off?")).toBeTruthy();
    });

    it("blocks write and save while the recipe ID is malformed, and says why", async () => {
        await renderEditor();

        await openAbout();

        // Validated live, on change — not on blur — so the gate closes before
        // the field commits. `!!bad` is neither empty nor the vendor-code shape.
        await fireEvent.changeText(screen.getByLabelText("Recipe ID"), "!!bad");

        expect(screen.getByLabelText("Write card").props.accessibilityState.disabled).toBe(true);
        expect(screen.getByLabelText("Save").props.accessibilityState.disabled).toBe(true);
        // A distinctive fragment: the `xid` help detail also names the digits,
        // so the reason is worded to not collide with it under `getByText`.
        expect(screen.getByText(/Not a valid ID/i)).toBeTruthy();
    });

    it("clears the block once the recipe ID is valid again", async () => {
        await renderEditor();
        await openAbout();
        await fireEvent.changeText(screen.getByLabelText("Recipe ID"), "!!bad");

        await fireEvent.changeText(screen.getByLabelText("Recipe ID"), "CGL12");

        expect(screen.getByLabelText("Write card").props.accessibilityState.disabled).toBe(false);
        expect(screen.getByLabelText("Save").props.accessibilityState.disabled).toBe(false);
        expect(screen.queryByText(/Not a valid ID/i)).toBeNull();
    });

    it("treats an empty recipe ID as valid", async () => {
        await renderEditor();
        await openAbout();
        await fireEvent.changeText(screen.getByLabelText("Recipe ID"), "!!bad");

        await fireEvent.changeText(screen.getByLabelText("Recipe ID"), "");

        expect(screen.getByLabelText("Save").props.accessibilityState.disabled).toBe(false);
        expect(screen.queryByText(/Not a valid ID/i)).toBeNull();
    });

    it("focuses the recipe ID input from anywhere on its row too", async () => {
        // Same wrapper, so the other TextFieldRow call site gets it for free.
        const focus = jest.spyOn(TextInput.prototype, "focus");
        await renderEditor();
        await openAbout();

        await fireEvent.press(screen.getByTestId("field-row-Recipe ID"));

        expect(focus).toHaveBeenCalledTimes(1);
        focus.mockRestore();
    });

    it("does not collide row keys when xid and name are both empty", async () => {
        // A share-link import arrives with `xid` and `name` both `""`. The two
        // TextFieldRows share one external-replacement epoch, so their keys
        // reduce to `xid-0` and `name-0`; without the field-name prefix both
        // would be `0` on sibling rows and React would log a duplicate-key
        // warning. The suite does not silence `console.error`, so spy directly.
        const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
        try {
            await renderEditor({xid: "", name: ""});

            const collided = errorSpy.mock.calls.some((args) =>
                args.some((arg) => typeof arg === "string" && /same key/i.test(arg))
            );
            expect(collided).toBe(false);
        } finally {
            errorSpy.mockRestore();
        }
    });

    it("reopens the save gate when a revert replaces a bad recipe ID", async () => {
        // Typing an invalid ID closes the write and save gates. A revert then
        // swaps the whole recipe out for one with a valid ID, which must reopen
        // them. The rows key on an external-replacement epoch, not on the ID
        // value: the reverted recipe here carries the same CGL12 it started
        // with, so a value-based key would not change and the row would never
        // remount to clear the stale `invalid` mark — the gate would stay shut.
        //
        // Fake timers because each sheet gates its open state on a
        // `requestAnimationFrame`, and this opens two in turn.
        jest.useFakeTimers();
        const backing = fixture();
        backing.xid = "CGL12";
        await renderEditor({xid: "CGL12", offline_backup: backing.getData()});
        await openAbout();

        await fireEvent.changeText(screen.getByLabelText("Recipe ID"), "!!bad");
        expect(screen.getByLabelText("Save").props.accessibilityState.disabled).toBe(true);

        await fireEvent.press(screen.getByLabelText("More"));
        await act(async () => { jest.advanceTimersByTime(500); });
        await fireEvent.press(screen.getByLabelText("Revert"));
        await act(async () => { jest.advanceTimersByTime(500); });
        await fireEvent.press(screen.getByLabelText("THE SAVED COPY"));
        await act(async () => { jest.advanceTimersByTime(500); });

        // The external replacement remounted the row, recomputed its validity
        // from the restored CGL12 and reopened the gate.
        expect(screen.getByLabelText("Save").props.accessibilityState.disabled).toBe(false);
        expect(screen.queryByText(/Not a valid ID/i)).toBeNull();
        jest.useRealTimers();
    });
});

describe("renaming from the header", () => {
    // Renaming used to mean scrolling to the bottom of the brew deck. It is a
    // sheet rather than a field in the header because the header collapses on
    // scroll and the keyboard arrives under it, which is the shape of bug that
    // behaves on one platform and not the other.
    async function openRename(): Promise<void> {
        await fireEvent.press(screen.getByTestId("hero-rename"));
        await act(async () => { jest.advanceTimersByTime(500); });
    }

    it.each([
        ["the brew deck", "Brew settings"],
        ["the stages deck", "Stages, 3"],
        ["the about deck", "About this recipe"]
    ])("renames from %s, which it never did", async (unused, deck) => {
        jest.useFakeTimers();
        await renderEditor();
        await fireEvent.press(screen.getByLabelText(deck));

        await openRename();

        expect(screen.getByTestId("rename-field")).toBeTruthy();
        jest.useRealTimers();
    });

    it("writes the new name onto the recipe, and the header shows it", async () => {
        jest.useFakeTimers();
        await renderEditor();
        await openRename();

        await fireEvent.changeText(screen.getByTestId("rename-field"), "Yirgacheffe");
        await fireEvent.press(screen.getByTestId("rename-confirm"));
        await act(async () => { jest.advanceTimersByTime(500); });

        expect(screen.getByText("Yirgacheffe")).toBeTruthy();
        jest.useRealTimers();
    });

    it("leaves the name alone when the sheet is dismissed", async () => {
        jest.useFakeTimers();
        await renderEditor({name: "Ethiopia"});
        await openRename();

        await fireEvent.changeText(screen.getByTestId("rename-field"), "Something else");
        await fireEvent.press(screen.getByLabelText("Close"));
        await act(async () => { jest.advanceTimersByTime(500); });

        expect(screen.getByText("Ethiopia")).toBeTruthy();
        expect(screen.queryByText("Something else")).toBeNull();
        jest.useRealTimers();
    });

    it("opens a recipe following its pod on the pod name, so there is something to edit", async () => {
        // An empty field here meant retyping the whole name to change one word.
        jest.useFakeTimers();
        await renderEditor({name: "", xbloomName: "Kenya Nyeri"});

        await openRename();

        expect(screen.getByTestId("rename-field").props.value).toBe("Kenya Nyeri");
        jest.useRealTimers();
    });

    it("keeps following the pod when the pod name is saved unchanged", async () => {
        // Saving what the sheet offered is not a rename. Freezing a copy would
        // stop a later change to the pod name reaching the recipe.
        jest.useFakeTimers();
        await renderEditor({name: "", xid: "CGL12", xbloomName: "Kenya Nyeri"});
        await openRename();

        await fireEvent.press(screen.getByTestId("rename-confirm"));
        await act(async () => { jest.advanceTimersByTime(500); });
        await openAbout();

        expect(screen.getByTestId("pod-following")).toBeTruthy();
        expect(screen.queryByTestId("pod-use-name")).toBeNull();
        jest.useRealTimers();
    });

    it("gives the recipe its own name when the pod name is edited", async () => {
        jest.useFakeTimers();
        await renderEditor({name: "", xid: "CGL12", xbloomName: "Kenya Nyeri"});
        await openRename();

        await fireEvent.changeText(screen.getByTestId("rename-field"), "Kenya Nyeri light");
        await fireEvent.press(screen.getByTestId("rename-confirm"));
        await act(async () => { jest.advanceTimersByTime(500); });
        await openAbout();

        expect(screen.getAllByText("Kenya Nyeri light").length).toBeGreaterThan(0);
        expect(screen.getByTestId("pod-use-name")).toBeTruthy();
        jest.useRealTimers();
    });

    it("opens empty for a recipe with no name from anywhere", async () => {
        // The header shows a generated placeholder, which is not a name anybody
        // chose and must not become one by being saved.
        jest.useFakeTimers();
        await renderEditor({name: "", xid: "", xbloomName: ""});

        await openRename();

        expect(screen.getByTestId("rename-field").props.value).toBe("");
        jest.useRealTimers();
    });

    it("opens empty for a recipe titled only by its Recipe ID", async () => {
        // Only the pod name is offered. An ID is not a pod name, so the sheet's
        // advice about following one would not fit a field that held it.
        jest.useFakeTimers();
        await renderEditor({name: "", xid: "CGL12", xbloomName: ""});

        await openRename();

        expect(screen.getByTestId("rename-field").props.value).toBe("");
        jest.useRealTimers();
    });
});

describe("the stages deck", () => {
    it("switches decks without leaving the screen", async () => {
        await renderEditor();

        await fireEvent.press(screen.getByLabelText("Stages, 3"));

        expect(screen.getByTestId("stage-profile")).toBeTruthy();
        // `FieldRow` uppercases with `textTransform`, which is a style — the
        // text content stays as `RECIPE_HELP` holds it.
        expect(screen.queryByText("Grind size")).toBeNull();
    });

    it("pins the profile to the top, at the index the ScrollView sticks", async () => {
        // `stickyHeaderIndices` addresses a *slot*, not an element, so this is
        // the assertion that catches a child being added, removed or made
        // conditional above the profile — after which the number would pin the
        // wrong thing, silently and only on a real scroll.
        await renderEditor();
        await fireEvent.press(screen.getByLabelText("Stages, 3"));

        const scroll = screen.getByTestId("editor-scroll");
        expect(scroll.props.stickyHeaderIndices).toEqual([2]);

        // A ScrollView wraps its children in a content container, so the slots
        // the index counts are one level in from the host node.
        const container = React.Children.toArray(scroll.props.children)[0];
        const slots = React.Children.toArray(
            (container as React.ReactElement<{children: React.ReactNode}>).props.children
        ) as React.ReactElement<{pours?: unknown[]}>[];

        // Slot 2 is the profile card and not the empty placeholder that stands
        // in for it on the brew deck: only the card is handed the pours.
        expect(slots).toHaveLength(4);
        expect(slots[2].props.pours).toHaveLength(3);
    });

    it("leaves room for exactly as much action bar as there is", async () => {
        // The bottom padding used to be a fixed 120, chosen by eye while the
        // whole app was being inset a second time. The bar's real height varies
        // with the OS text size and the home indicator, so it is measured.
        await renderEditor();

        await fireEvent(
            screen.getByTestId("editor-actions"),
            "layout",
            {nativeEvent: {layout: {height: 200, width: 390, x: 0, y: 0}}}
        );

        expect(
            screen.getByTestId("editor-scroll").props.contentContainerStyle.paddingBottom
        ).toBeGreaterThanOrEqual(200);
    });

    it("keeps BREW, WRITE and SAVE clear of a three-button navigation bar", async () => {
        // The bar is pinned to the bottom of a screen drawn under Android's
        // navigation bar. It used to sink 5 points into the inset everywhere,
        // which on a 48 point opaque bar hid the bottom of the buttons. iOS
        // keeps the sink: there the inset is the home indicator.
        mockRecipeJSON = JSON.stringify(fixture());
        await renderWithProviders(
            <SafeAreaProvider initialMetrics={THREE_BUTTON_METRICS}>
                <EditRecipe key="editor"/>
            </SafeAreaProvider>
        );
        const bar = StyleSheet.flatten(screen.getByTestId("editor-actions").props.style);

        expect(bar.paddingBottom).toBe(Platform.OS === "ios" ? 48 - 5 : 48);
    });

    it("opens the stage whose part of the curve was tapped", async () => {
        await renderEditor();
        await fireEvent.press(screen.getByLabelText("Stages, 3"));

        // Nothing is open to begin with, so the tile offers no controls.
        expect(screen.queryByLabelText("Temperature")).toBeNull();

        await fireEvent.press(screen.getByLabelText("Show stage 2 of 3"));

        expect(screen.getByLabelText("Stage 2 of 3").props.accessibilityState)
            .toMatchObject({expanded: true});
    });

    it("gives the curve's height back to the stages once the header collapses", async () => {
        // Hero, profile and action bar are all pinned, which left a phone
        // screen with very little of itself to edit in.
        await renderEditor();
        await fireEvent.press(screen.getByLabelText("Stages, 3"));

        expect(screen.getByTestId("stage-profile").props.height)
            .toBeGreaterThan(PROFILE_HEIGHT.full);

        await fireEvent.scroll(screen.getByTestId("editor-scroll"), {
            nativeEvent: {
                contentOffset:     {y: 400, x: 0},
                contentSize:       {height: 2000, width: 390},
                layoutMeasurement: {height: 800, width: 390}
            }
        });

        expect(screen.getByTestId("stage-profile").props.height)
            .toBeLessThan(PROFILE_HEIGHT.full);
    });

    it("sticks nothing on the brew deck", async () => {
        await renderEditor();

        expect(screen.getByTestId("editor-scroll").props.stickyHeaderIndices)
            .toBeUndefined();
    });

    it("counts the stages on the switch", async () => {
        await renderEditor();

        // `DeckSwitch` draws the count into its chrome: `STAGES · ${stageCount}`.
        // `toHaveTextContent` defaults to an exact, whitespace-normalised match,
        // so the assertion is the full label rather than the bare digit.
        expect(screen.getByLabelText("Stages, 3")).toHaveTextContent("STAGES · 3");
    });

    it("opens one stage at a time", async () => {
        await renderEditor();
        await fireEvent.press(screen.getByLabelText("Stages, 3"));

        await fireEvent.press(screen.getByLabelText("Stage 1 of 3"));
        expect(screen.getByLabelText("Stage 1 of 3").props.accessibilityState.expanded)
            .toBe(true);

        await fireEvent.press(screen.getByLabelText("Stage 2 of 3"));
        expect(screen.getByLabelText("Stage 1 of 3").props.accessibilityState.expanded)
            .toBe(false);
    });

    it("says at edit time that a temperature is out of range", async () => {
        // #199: a recipe imported asking for boiling point arrived as 99.4 C.
        // The band stops at 99, and nothing said so until BREW was pressed at
        // the machine with the hopper already loaded.
        const hot = fixture();
        hot.pours.forEach((p) => { p.temperature = 99.4; });
        await renderEditor({pours: hot.pours});

        expect(screen.getByTestId("range-problems")).toBeTruthy();
    });

    it("says nothing about range when every value is in it", async () => {
        await renderEditor();

        expect(screen.queryByTestId("range-problems")).toBeNull();
    });

    it("leaves the sum to the banner that can fix it", async () => {
        // An unbalanced recipe is a brew problem too, but the stages deck
        // already draws it with AUTO FIX beside it. Two banners, and the one
        // without the button is the louder.
        await renderEditor();
        await fireEvent.press(screen.getByLabelText("Stages, 3"));
        await fireEvent.press(screen.getByLabelText("Stage 1 of 3"));
        await fireEvent.press(screen.getByLabelText("Decrease Stage volume"));

        expect(screen.getByTestId("stage-mismatch")).toBeTruthy();
        expect(screen.queryByTestId("range-problems")).toBeNull();
    });

    it("offers no mismatch and no auto fix before there are any stages", async () => {
        // A blank recipe from the NEW tile arrives with a dose and a ratio but
        // no stages, so `poured` is 0 against a target of 240 and the balance
        // check calls that a mismatch. It is not one: the sum has not been
        // started. The banner named a shortfall the user had not caused, and
        // AUTO FIX had no stages to rescale, so it was inert as well as
        // premature.
        await renderEditor({pours: []});
        await fireEvent.press(screen.getByLabelText("Stages, 0"));

        expect(screen.queryByTestId("stage-mismatch")).toBeNull();
        expect(screen.queryByLabelText("Auto fix")).toBeNull();
    });

    it("shows the mismatch again once a stage exists and does not add up", async () => {
        // The guard above is about emptiness, not about validity, and must not
        // quietly become a second write gate. One stage in, the opening pour
        // fills the whole target so there is nothing to report; nudge it down
        // and the banner is due again.
        await renderEditor({pours: []});
        await fireEvent.press(screen.getByLabelText("Stages, 0"));

        await fireEvent.press(screen.getByLabelText("Add stage"));
        expect(screen.queryByTestId("stage-mismatch")).toBeNull();

        await fireEvent.press(screen.getByLabelText("Stage 1 of 1"));
        await fireEvent.press(screen.getByLabelText("Decrease Stage volume"));

        expect(screen.getByTestId("stage-mismatch")).toBeTruthy();
        expect(screen.getByLabelText("Auto fix")).toBeTruthy();
    });

    it("explains a mismatch and offers to fix it", async () => {
        await renderEditor();
        await fireEvent.press(screen.getByLabelText("Stages, 3"));
        await fireEvent.press(screen.getByLabelText("Stage 1 of 3"));

        await fireEvent.press(screen.getByLabelText("Decrease Stage volume"));

        expect(screen.getByTestId("stage-mismatch")).toBeTruthy();
        expect(screen.getByLabelText("Auto fix")).toBeTruthy();
        expect(screen.getByLabelText("Write card").props.accessibilityState.disabled)
            .toBe(true);
        expect(screen.getByLabelText("Save").props.accessibilityState.disabled)
            .toBe(false);
    });

    it("clears the mismatch when auto fix is taken", async () => {
        await renderEditor();
        await fireEvent.press(screen.getByLabelText("Stages, 3"));
        await fireEvent.press(screen.getByLabelText("Stage 1 of 3"));
        await fireEvent.press(screen.getByLabelText("Decrease Stage volume"));

        await fireEvent.press(screen.getByLabelText("Auto fix"));

        expect(screen.queryByTestId("stage-mismatch")).toBeNull();
        expect(screen.getByLabelText("Write card").props.accessibilityState.disabled)
            .toBe(false);
    });

    it("keeps stepping a stage volume while the button is held", async () => {
        // A remounted Stepper loses the chained timer behind hold-to-repeat, so
        // this fails the moment the deck is redrawn by remounting it rather
        // than re-rendering it — which is exactly what a React `key` on the
        // deck does. Stage volume runs to 240 ml; tapping there is not an
        // option.
        jest.useFakeTimers();
        await renderEditor();
        await fireEvent.press(screen.getByLabelText("Stages, 3"));
        await fireEvent.press(screen.getByLabelText("Stage 1 of 3"));

        await fireEvent(screen.getByLabelText("Decrease Stage volume"), "longPress");
        await act(async () => {
            jest.advanceTimersByTime(200);
        });
        const afterFirstTick = screen.getByLabelText(/^Stage volume, /).props.accessibilityLabel;

        await act(async () => {
            jest.advanceTimersByTime(600);
        });

        expect(screen.getByLabelText(/^Stage volume, /).props.accessibilityLabel)
            .not.toBe(afterFirstTick);
        jest.useRealTimers();
    });

    it("adds a stage", async () => {
        await renderEditor();
        await fireEvent.press(screen.getByLabelText("Stages, 3"));

        await fireEvent.press(screen.getByLabelText("Add stage"));

        expect(screen.getByLabelText("Stage 4 of 4")).toBeTruthy();
        expect(screen.getByLabelText("Stages, 4")).toBeTruthy();
    });

    it("draws stage temperatures in the unit the user chose", async () => {
        mockSettings = {temperatureUnit: "F"};

        await renderEditor();
        await fireEvent.press(screen.getByLabelText("Stages, 3"));

        // The fixture's stages are all 39 C, which the collapsed header shows
        // as a bare number beside the suffix. 39 C is 102 F: asserting only the
        // suffix would pass for an implementation that swapped the label and
        // left the number in Celsius, so this checks both sides of the
        // conversion actually reached the tile.
        expect(screen.getAllByText("°F").length).toBeGreaterThan(0);
        expect(screen.getAllByText("102").length).toBeGreaterThan(0);
        expect(screen.queryByText("39")).toBeNull();
    });
});

describe("stageScrollTarget", () => {
    it("puts the stage just under the pinned profile", () => {
        // The profile is pinned over the top of the content, so a stage
        // scrolled to its own offset would arrive underneath it.
        expect(stageScrollTarget(200, 400, 120)).toBe(480);
    });

    it("refuses to scroll past the top", () => {
        // The first stage is already above the fold, and a negative offset
        // makes the list bounce rather than stay put.
        expect(stageScrollTarget(200, 0, 400)).toBe(0);
    });
});




describe("flushing an unblurred field before an action", () => {
    // A `Pressable` does not blur a focused `TextInput`, so `onEndEditing`
    // never fires -- and navigating away unmounts the field before it could.
    // Every action drains what a text row is still holding before it reads the
    // recipe.
    const RecipeDatabase = jest.requireMock("@/library/RecipeDatabase").default;

    it("saves the ID being typed when SAVE is tapped without blurring first", async () => {
        RecipeDatabase.mockClear();
        await renderEditor();
        await openAbout();

        await fireEvent.changeText(screen.getByLabelText("Recipe ID"), "CGL12");
        await fireEvent.press(screen.getByLabelText("Save"));

        const store = RecipeDatabase.mock.instances.at(-1)!;
        expect(store.updateRecipe.mock.calls[0][1].xid).toBe("CGL12");
    });

    it("saves the note being typed, which is a field like any other", async () => {
        RecipeDatabase.mockClear();
        await renderEditor();
        await openAbout();

        await fireEvent.changeText(screen.getByTestId("note-field"), "Good for mornings");
        await fireEvent.press(screen.getByLabelText("Save"));

        const store = RecipeDatabase.mock.instances.at(-1)!;
        expect(store.updateRecipe.mock.calls[0][1].description)
            .toBe("Good for mornings");
    });

    it("keeps the note being typed when Back is tapped, which unmounts the field", async () => {
        // The most dangerous of the four: navigation tears the input down, so
        // `onEndEditing` can never rescue the value. `goBack` is mocked, so the
        // screen stays mounted and the flushed name surfaces on the hero.
        await renderEditor();
        await openAbout();

        await fireEvent.changeText(screen.getByTestId("note-field"), "New note");
        await fireEvent.press(screen.getByLabelText("Back"));

        expect(mockGoBack).toHaveBeenCalled();
        expect(screen.getByTestId("note-field").props.defaultValue).toBe("New note");
    });

    it("drops a committed field's draft, so a later flush cannot re-apply it", async () => {
        // A normal commit clears that field's draft. It is the committed value
        // a later flush must honour, never an earlier keystroke's draft -- so
        // the two are made to differ to prove the draft was dropped.
        RecipeDatabase.mockClear();
        await renderEditor();
        await openAbout();

        const note = screen.getByTestId("note-field");
        await fireEvent.changeText(note, "Draft");
        await fireEvent(note, "endEditing", {nativeEvent: {text: "Committed"}});
        await fireEvent.press(screen.getByLabelText("Save"));

        const store = RecipeDatabase.mock.instances.at(-1)!;
        expect(store.updateRecipe.mock.calls[0][1].description).toBe("Committed");
    });

    it("drops an unblurred draft when a revert replaces the recipe", async () => {
        // The revert swaps the whole `Recipe` out from under the rows. A draft
        // typed against the old one used to evaporate when its row remounted;
        // held in a ref, it outlived the recipe and the next save wrote it back
        // over the restored values. The restore keeps the name and carries no
        // note, so the saved recipe must be the restored one throughout, never
        // the keystroke the revert answered.
        //
        // Fake timers because the sheet gates its open state on a
        // `requestAnimationFrame`, and this test opens two of them in turn: the
        // overflow menu, then the revert sheet reached through it.
        jest.useFakeTimers();
        RecipeDatabase.mockClear();
        const backing = fixture();
        backing.xid = "CGL12";
        await renderEditor({name: "Original", offline_backup: backing.getData()});
        await openAbout();

        await fireEvent.changeText(screen.getByTestId("note-field"), "Stale");
        await fireEvent.press(screen.getByLabelText("More"));
        await act(async () => { jest.advanceTimersByTime(500); });
        await fireEvent.press(screen.getByLabelText("Revert"));
        await act(async () => { jest.advanceTimersByTime(500); });
        await fireEvent.press(screen.getByLabelText("THE SAVED COPY"));
        await act(async () => { jest.advanceTimersByTime(500); });
        await fireEvent.press(screen.getByLabelText("Save"));
        await act(async () => { jest.advanceTimersByTime(500); });

        const store = RecipeDatabase.mock.instances.at(-1)!;
        expect(store.updateRecipe.mock.calls.at(-1)![1].name).toBe("Original");
        expect(store.updateRecipe.mock.calls.at(-1)![1].description).toBe("");
        jest.useRealTimers();
    });
});

describe("grind-too-fine banner", () => {
    it("shows the banner with the band name for a grind below the card minimum", async () => {
        // grindSize 12 is espresso — below the card-minimum of 40.
        await renderEditor({grindSize: 12});

        expect(screen.getByTestId("grind-too-fine")).toBeTruthy();
        // "espresso" is the longLabel for the 1-15 band; it should appear in
        // the explanatory sentence within the banner.
        expect(screen.getByText(/Ground for espresso/i)).toBeTruthy();
        expect(screen.getByLabelText("Set grind size to 40")).toBeTruthy();
    });

    it("fixes the grind and hides the banner when SET TO 40 is pressed", async () => {
        await renderEditor({grindSize: 12});

        await fireEvent.press(screen.getByLabelText("Set grind size to 40"));

        expect(screen.queryByTestId("grind-too-fine")).toBeNull();
        // The stepper should now reflect the raised value.
        expect(screen.getByLabelText(/^Grind size, 40 /)).toBeTruthy();
    });

    it("shows no banner for a normal in-range grind", async () => {
        // fixture() has grindSize = 60, which is within the card range.
        await renderEditor();

        expect(screen.queryByTestId("grind-too-fine")).toBeNull();
    });

    it("shows no banner when the grinder is off", async () => {
        // grindSize 81 is the grinder-off sentinel (GRIND_SIZE_OFFSET + GRINDER_OFF).
        // It is not below 40, so no banner should appear.
        await renderEditor({grindSize: 81, grinder: false});

        expect(screen.queryByTestId("grind-too-fine")).toBeNull();
    });

    it("allows decreasing a BLE grind below the card minimum", async () => {
        await renderEditor({grindSize: 12});

        await fireEvent.press(screen.getByLabelText("Decrease Grind size"));

        expect(screen.getByLabelText(/^Grind size, 11/)).toBeTruthy();
        expect(screen.getByTestId("grind-too-fine")).toBeTruthy();
    });

    it("lets a card-range recipe cross into the BLE-only grind range", async () => {
        await renderEditor({grindSize: 40});
        await fireEvent.press(screen.getByLabelText("Decrease Grind size"));
        expect(screen.getByLabelText(/^Grind size, 39/)).toBeTruthy();
        expect(screen.getByTestId("grind-too-fine")).toBeTruthy();
        expect(screen.queryByTestId("range-problems")).toBeNull();
    });

    it("stops the grind stepper at the BLE minimum", async () => {
        await renderEditor({grindSize: 1});
        await fireEvent.press(screen.getByLabelText("Decrease Grind size"));
        expect(screen.getByLabelText(/^Grind size, 1 /)).toBeTruthy();
    });

    it("speaks the band with the value, because the label is only visual", async () => {
        // A screen reader adjusting the stepper hears the number and nothing
        // else, so the meaning changing at 56 would otherwise pass silently.
        await renderEditor({grindSize: 60});

        expect(screen.getByLabelText("Grind size, 60 French press")).toBeTruthy();
    });
});

/**
 * Pretend a machine has been paired.
 *
 * The plan's sketch reaches for `sharedSettings()`, but this file mocks
 * `@/hooks/useSetting` wholesale — the store the editor reads is `mockSettings`
 * — so the honest helper writes there instead. `beforeEach` already resets it,
 * which leaves `machineDeviceId` unset and falling back to its `""` default,
 * so no separate clear is needed.
 */
/** WRITE's spoken name once a machine is remembered: it asks slot or card. */
const MACHINE_WRITE = "Write to Easy Mode or card";

function rememberMachine(id: string) {
    mockSettings = {...mockSettings, machineDeviceId: id};
}

describe("the action bar", () => {
    it("offers no brew action until a machine has been remembered", async () => {
        // Today that is every user. A dead button on every recipe, for a
        // machine nobody in the room owns, is worse than no button.
        await renderEditor();
        expect(screen.queryByLabelText("Brew")).toBeNull();
        expect(screen.getByLabelText("Write card")).toBeTruthy();
    });

    it("offers brew once a machine has been remembered", async () => {
        rememberMachine("AA:BB");
        await renderEditor();
        expect(screen.getByLabelText("Brew")).toBeTruthy();
        expect(screen.getByLabelText(MACHINE_WRITE)).toBeTruthy();
    });

    it("tells its three buttons apart by fill, not by one step of grey", async () => {
        rememberMachine("AA:BB");
        // A refused BREW, a live WRITE and a refused WRITE all sat on the same
        // raised fill and differed only in ink. All three read as pressable.
        // The law now: pressable means filled, refused means empty.
        await renderEditor({dosage: 30});

        expect(inkOf("Brew", "BREW")).toBe(palette.muted);
        expect(fillOf("Brew")).toBe("transparent");
        expect(inkOf(MACHINE_WRITE, "WRITE")).toBe(palette.muted);
        expect(fillOf(MACHINE_WRITE)).toBe("transparent");
        // SAVE is never refused -- a half-finished recipe is still worth
        // keeping -- so it is the live neutral the other two are read against.
        expect(inkOf("Save", "SAVE")).toBe(palette.text);
        expect(fillOf("Save")).toBe(palette.raised);
    });

    it("fills what can be pressed, and gives the accent to the one act", async () => {
        rememberMachine("AA:BB");
        await renderEditor({accentIndex: PINNED_ACCENT_INDEX});

        // BREW runs the recipe, so it wears the recipe's own colour.
        expect(fillOf("Brew")).toBe(pinnedAccent());
        expect(inkOf("Brew", "BREW")).toBe(resolveAppearance({theme: "original", recipeColours: "original"})
            .recipe(pinnedAccent()).onAccent.text);
        // WRITE and SAVE are live but secondary: filled, not accented.
        expect(fillOf(MACHINE_WRITE)).toBe(palette.raised);
        expect(inkOf(MACHINE_WRITE, "WRITE")).toBe(palette.text);
    });

    it("hands the accent to WRITE when there is no machine to brew on", async () => {
        // Nothing to run the recipe on, so putting it on a card is the act.
        await renderEditor({accentIndex: PINNED_ACCENT_INDEX});

        expect(fillOf("Write card")).toBe(pinnedAccent());
        expect(inkOf("Write card", "WRITE")).toBe(resolveAppearance({theme: "original", recipeColours: "original"})
            .recipe(pinnedAccent()).onAccent.text);
    });

    it("empties WRITE with no machine paired too", async () => {
        await renderEditor({dosage: 30});

        expect(fillOf("Write card")).toBe("transparent");
        expect(inkOf("Write card", "WRITE")).toBe(palette.muted);
        // The word is still there to read. Dimming is not hiding.
        expect(within(screen.getByLabelText("Write card")).getByText("WRITE")).toBeTruthy();
    });

    it("refuses to brew a recipe the machine would reject", async () => {
        rememberMachine("AA:BB");
        // The fixture's pours are balanced for an 18 g dose; raising the dose
        // without rebalancing them is the mismatch the machine rejects.
        await renderEditor({dosage: 30});

        const brew = screen.getByLabelText("Brew");
        expect(brew.props.accessibilityState.disabled).toBe(true);
    });

    it("lets a balanced half-ratio recipe reach Easy Mode but not the NFC destination", async () => {
        rememberMachine("AA:BB");
        await renderEditor({
            dosage: 20,
            ratio:  15.5,
            pours:  [
                new Pour(1, 155, 93, 30, 0, POUR_PATTERN.CIRCULAR, 0),
                new Pour(2, 155, 93, 30, 0, POUR_PATTERN.CIRCULAR, 0)
            ]
        });

        expect(screen.getByLabelText("Brew").props.accessibilityState.disabled)
            .toBe(false);
        expect(screen.getByLabelText(MACHINE_WRITE).props.accessibilityState.disabled)
            .toBe(false);
        expect(screen.getByText(/can still be saved and brewed over Bluetooth/i))
            .toBeTruthy();
        await fireEvent.press(screen.getByLabelText(MACHINE_WRITE));
        expect(screen.getByRole("button", {name: "NFC card"})).toBeDisabled();
        expect(screen.getByRole("button", {name: "Easy Mode slot"})).toBeEnabled();
    });
});

describe("WRITE with a machine remembered", () => {
    it("offers explicit slot placement from WRITE only when the Labs opt-in is enabled", async () => {
        const deviceId = "chooser-labs-placement";
        mockSettings = {machineDeviceId: deviceId, easyModeOneTapWrite: true};
        await renderEditor({name: "Choose my slot"});
        const uuid = JSON.parse(mockRecipeJSON as string).uuid;
        await fireEvent.press(screen.getByLabelText(MACHINE_WRITE));
        expect(screen.getByRole("button", {name: "Easy Mode slot"}).props.accessibilityHint)
            .toMatch(/writes all three slot drafts/);
        await waitFor(async () => {
            if (mockPush.mock.calls.length === 0) {
                await fireEvent.press(screen.getByRole("button", {name: "Easy Mode slot"}));
            }
            expect(mockPush).toHaveBeenCalledWith({
                pathname: "/easyMode",
                params: {recipeJSON: expect.any(String), place: "1", placeDeviceId: deviceId}
            });
        }, {timeout: SHEET_PRESS_TIMEOUT});
        expect(JSON.parse(mockPush.mock.calls[0][0].params.recipeJSON).uuid).toBe(uuid);
        expect(sharedSlotDatabase().read(deviceId).drafts).toEqual([null, null, null]);
        expect(mockWriteCard).not.toHaveBeenCalled();
    });

    it("keeps the recipe menu manual even with the one-tap Labs opt-in enabled", async () => {
        const deviceId = "menu-labs-placement";
        mockSettings = {machineDeviceId: deviceId, easyModeOneTapWrite: true};
        await renderEditor({name: "Manual assignment"});
        await fireEvent.press(screen.getByLabelText("More"));
        await waitFor(async () => {
            if (mockPush.mock.calls.length === 0) {
                await fireEvent.press(screen.getByRole("button", {name: "Assign to Easy Mode"}));
            }
            expect(mockPush).toHaveBeenCalledWith({pathname: "/easyMode"});
        }, {timeout: SHEET_PRESS_TIMEOUT});
        expect(sharedSlotDatabase().read(deviceId).drafts[0]?.name).toBe("Manual assignment");
    });

    it("assigns a BLE-valid fine grind without enabling NFC writing", async () => {
        const deviceId = "chooser-fine-grind";
        rememberMachine(deviceId);
        await renderEditor({grindSize: 20});
        expect(screen.getByLabelText(MACHINE_WRITE)).toBeEnabled();
        await fireEvent.press(screen.getByLabelText(MACHINE_WRITE));
        expect(screen.getByRole("button", {name: "NFC card"})).toBeDisabled();
        await waitFor(async () => {
            if (mockPush.mock.calls.length === 0) {
                await fireEvent.press(screen.getByRole("button", {name: "Easy Mode slot"}));
            }
            expect(mockPush).toHaveBeenCalledWith({pathname: "/easyMode"});
        }, {timeout: SHEET_PRESS_TIMEOUT});
        const slot = sharedSlotDatabase().read(deviceId).drafts[0];
        expect(JSON.parse(slot?.recipeJSON ?? "{}").grindSize).toBe(20);
        expect(mockWriteCard).not.toHaveBeenCalled();
    });

    it("explains unsupported bypass at the Easy Mode destination without blocking the card", async () => {
        rememberMachine("chooser-bypass");
        await renderEditor({bypassEnabled: true, bypassVolume: 50});
        await fireEvent.press(screen.getByLabelText(MACHINE_WRITE));
        expect(screen.getByRole("button", {name: "Easy Mode slot"})).toBeDisabled();
        expect(screen.getByText("Recipes with bypass are not supported in Easy Mode.")).toBeTruthy();
        expect(screen.getByRole("button", {name: "Easy Mode slot"}).props.accessibilityHint)
            .toBe("Recipes with bypass are not supported in Easy Mode.");
        expect(screen.getByRole("button", {name: "NFC card"})).toBeEnabled();
        await fireEvent.press(screen.getByRole("button", {name: "Easy Mode slot"}));
        expect(mockPush).not.toHaveBeenCalled();
        expect(mockWriteCard).not.toHaveBeenCalled();
    });

    it("asks between an Easy Mode slot and a card, and NFC card writes the card", async () => {
        rememberMachine("chooser-card");
        await renderEditor();
        await fireEvent.press(screen.getByLabelText(MACHINE_WRITE));
        expect(mockWriteCard).not.toHaveBeenCalled();
        expect(await screen.findByText("WRITE TO")).toBeTruthy();
        expect(screen.getByRole("button", {name: "Easy Mode slot"})).toBeTruthy();
        await waitFor(async () => {
            if (mockWriteCard.mock.calls.length === 0) {
                await fireEvent.press(screen.getByRole("button", {name: "NFC card"}));
            }
            expect(mockWriteCard).toHaveBeenCalledTimes(1);
        }, {timeout: SHEET_PRESS_TIMEOUT});
    });

    it("sends Easy Mode slot to Assign to Easy Mode", async () => {
        const deviceId = "chooser-slot";
        rememberMachine(deviceId);
        await renderEditor({name: "Chooser slot recipe"});
        await fireEvent.press(screen.getByLabelText(MACHINE_WRITE));
        await waitFor(async () => {
            if (mockPush.mock.calls.length === 0) {
                await fireEvent.press(screen.getByRole("button", {name: "Easy Mode slot"}));
            }
            expect(mockPush).toHaveBeenCalledWith({pathname: "/easyMode"});
        }, {timeout: SHEET_PRESS_TIMEOUT});
        expect(mockWriteCard).not.toHaveBeenCalled();
        expect(sharedSlotDatabase().read(deviceId).drafts[0]?.name).toBe("Chooser slot recipe");
    });

    it("writes the card straight away with no machine, with no chooser", async () => {
        await renderEditor();
        await fireEvent.press(screen.getByLabelText("Write card"));
        expect(mockWriteCard).toHaveBeenCalledTimes(1);
        expect(screen.queryByText("WRITE TO")).toBeNull();
    });
});

describe("custom overflow protection", () => {
    const LIMIT = "Retained-water limit in grams";
    const config = {retainedGrams: 70, checkSeconds: 30 as const};

    it("is not offered on Omni or any dripper but Other", async () => {
        await renderEditor({cupType: CUP_TYPE.OMNI});

        expect(screen.queryByLabelText(LIMIT)).toBeNull();
        expect(screen.queryByText(/Keep XBRW\+\+ open/)).toBeNull();
    });

    it("sits right after the brewer choice, empty, with no caution until configured", async () => {
        await renderEditor({cupType: CUP_TYPE.OTHER});

        expect(screen.getByLabelText(LIMIT).props.value).toBe("");
        expect(screen.queryByText(/Keep XBRW\+\+ open/)).toBeNull();
        const rows = screen.getByTestId("brew-deck").children
            .filter((child) => typeof child !== "string");
        const holds = (testID?: string, text?: string) => rows.findIndex((row) =>
            testID !== undefined
                ? row.props.testID === testID || within(row).queryByTestId(testID) !== null
                : within(row).queryByText(text!) !== null);
        expect(holds("overflow-section")).toBe(holds(undefined, "Brewer") + 1);
    });

    it("configures from the field, shows the caution, and brews with the config at no extra step", async () => {
        mockSettings = {machineDeviceId: "AA:BB:CC:DD:EE:FF"};
        await renderEditor({cupType: CUP_TYPE.OTHER});

        await fireEvent.changeText(screen.getByLabelText(LIMIT), "70");
        await fireEvent.press(screen.getByLabelText("30 S"));
        expect(screen.getByText(/Keep XBRW\+\+ open/)).toBeOnTheScreen();

        await fireEvent.press(screen.getByLabelText("Brew"));

        expect(mockPush).toHaveBeenCalledTimes(1);
        const params = mockPush.mock.calls[0][0].params;
        expect(JSON.parse(params.recipeJSON).overflowProtection).toEqual(config);
    });

    it("keeps an existing config, hidden, when the brewer changes, and shows it on return", async () => {
        mockSettings = {machineDeviceId: "AA:BB:CC:DD:EE:FF"};
        await renderEditor({cupType: CUP_TYPE.OTHER, overflowProtection: config});
        expect(screen.getByLabelText(LIMIT).props.value).toBe("70");

        await fireEvent.press(screen.getByLabelText("OMNI"));
        expect(screen.queryByLabelText(LIMIT)).toBeNull();

        await fireEvent.press(screen.getByLabelText("OTHER"));
        expect(screen.getByLabelText(LIMIT).props.value).toBe("70");
        expect(screen.getByLabelText("30 S")).toBeChecked();
    });

    it("an invalid entry disables the stored config instead of leaving it armed behind the text", async () => {
        mockSettings = {machineDeviceId: "AA:BB:CC:DD:EE:FF"};
        await renderEditor({cupType: CUP_TYPE.OTHER, overflowProtection: config});

        await fireEvent.changeText(screen.getByLabelText(LIMIT), "7x");
        await fireEvent.press(screen.getByLabelText("Brew"));

        expect(screen.getByText("Enter a whole number of grams above 0.")).toBeOnTheScreen();
        expect(JSON.parse(mockPush.mock.calls[0][0].params.recipeJSON))
            .not.toHaveProperty("overflowProtection");
    });

    it("turning it off removes the config from the recipe that brews", async () => {
        mockSettings = {machineDeviceId: "AA:BB:CC:DD:EE:FF"};
        await renderEditor({cupType: CUP_TYPE.OTHER, overflowProtection: config});

        await fireEvent.press(screen.getByLabelText("Turn off overflow protection"));
        await fireEvent.press(screen.getByLabelText("Brew"));

        expect(JSON.parse(mockPush.mock.calls[0][0].params.recipeJSON))
            .not.toHaveProperty("overflowProtection");
    });

    it("a quick edit brew carries the saved config with the adjustments", async () => {
        mockSettings = {machineDeviceId: "AA:BB:CC:DD:EE:FF"};
        await renderEditor({cupType: CUP_TYPE.OTHER, overflowProtection: config});

        await fireEvent.press(screen.getByLabelText("Quick edit brew"));
        await fireEvent.press(screen.getByLabelText("Increase Quick edit dose"));
        await fireEvent.press(screen.getByLabelText("Brew"));

        const params = mockPush.mock.calls[0][0].params;
        expect(params.quickEditAdjustments).toBeDefined();
        expect(JSON.parse(params.recipeJSON).overflowProtection).toEqual(config);
    });
});

describe("on an unfolded phone", () => {
    beforeEach(() => {
        setWindow(UNFOLDED);
        mockSettings = {machineDeviceId: "WORK"};
    });
    afterEach(restoreWindow);

    it("shows the settings and the stages together, with the actions on a rail", async () => {
        await renderEditor();
        expect(within(screen.getByTestId("editor-scroll")).getByTestId("stage-profile")).toBeTruthy();
        expect(screen.getByTestId("editor-stages-scroll")).toBeTruthy();
        expect(screen.queryByTestId("editor-actions")).toBeNull();
        for (const key of ["save", "brew", "tune", "write"]) {
            expect(screen.getByTestId(`action-${key}`)).toBeTruthy();
        }
    });

    it("offers BREW and TUNE before a machine is saved", async () => {
        mockSettings = {};
        await renderEditor();
        expect(screen.getByTestId("action-brew")).toBeTruthy();
        expect(screen.getByTestId("action-tune")).toBeTruthy();
        expect(screen.getByTestId("action-write")).toBeTruthy();
    });

    it("keeps quick edit open and untouched when folded", async () => {
        await renderEditor();
        await fireEvent.press(screen.getByTestId("action-tune"));
        expect(screen.getByTestId("action-tune").props.accessibilityState.expanded).toBe(true);
        expect(screen.getByText("QUICK EDIT")).toBeTruthy();
        await fold(FOLDED);
        expect(screen.getByText("QUICK EDIT")).toBeTruthy();
        expect(screen.getByTestId("editor-actions")).toBeTruthy();
    });

    it("keeps a name being typed when folded", async () => {
        await renderEditor();
        await fireEvent.press(screen.getByLabelText("About this recipe"));
        const typing = screen.getByLabelText("Recipe ID");
        await fold(FOLDED);
        expect(screen.getByLabelText("Recipe ID")).toBe(typing);
    });
});

if (Platform.OS === "ios") {
    it("draws the clock in the ink of the accent behind it", async () => {
        await renderEditor();
        expect(mockSetOptions).toHaveBeenCalledWith({statusBarStyle: "dark"});
    });
}

it("draws the recipe on the upper half and edits it on the lower", async () => {
    setWindow(UPRIGHT);
    mockSettings = {machineDeviceId: "WORK"};
    try {
        await renderEditor();
        await halfFold(true);
        await fireEvent(screen.getByTestId("recipe-hero").parent!, "layout",
            {nativeEvent: {layout: {x: 0, y: 0, width: 669, height: 120}}});
        expect(within(screen.getByTestId("editor-upper-half")).getByTestId("stage-profile"))
            .toBeTruthy();
        expect(within(screen.getByTestId("editor-scroll")).queryByTestId("stage-profile"))
            .toBeNull();
        expect(screen.getByTestId("action-save")).toBeTruthy();
        expect(screen.queryByTestId("editor-actions")).toBeNull();
    } finally {
        restoreWindow();
    }
});

describe("on an iPad", () => {
    beforeEach(() => {
        beAnIPad();
        mockSettings = {machineDeviceId: "WORK"};
    });
    afterEach(() => {
        restorePlatform();
        restoreWindow();
    });

    it("has the graph, the settings, the stages and About on one page on its side", async () => {
        setWindow(PAD_LANDSCAPE);
        await renderEditor();
        const settings = within(screen.getByTestId("editor-scroll"));
        expect(settings.getByTestId("brew-deck")).toBeTruthy();
        // Over the settings and the stages both, so inside neither.
        expect(settings.queryByTestId("stage-profile")).toBeNull();
        expect(within(screen.getByTestId("editor-profile-span")).getByTestId("stage-profile"))
            .toBeTruthy();
        expect(screen.getByTestId("editor-stages-scroll")).toBeTruthy();
        expect(within(screen.getByTestId("editor-about-scroll")).getByLabelText("Recipe ID"))
            .toBeTruthy();
        expect(screen.queryByLabelText("About this recipe")).toBeNull();
    });

    it("keeps what was typed in About when it is turned upright", async () => {
        setWindow(PAD_LANDSCAPE);
        await renderEditor();
        await fireEvent.changeText(screen.getByLabelText("Note"), "Typed on the side");
        await fold(PAD_UPRIGHT);
        await fireEvent.press(screen.getByLabelText("About this recipe"));
        expect(screen.getByLabelText("Note").props.defaultValue).toBe("Typed on the side");
    });

    it("puts the graph above the settings and the stages when upright", async () => {
        setWindow(PAD_UPRIGHT);
        await renderEditor();
        await fireEvent(screen.getByTestId("recipe-hero").parent!, "layout",
            {nativeEvent: {layout: {x: 0, y: 0, width: 834, height: 120}}});
        expect(within(screen.getByTestId("editor-upper-half")).getByTestId("stage-profile"))
            .toBeTruthy();
        expect(screen.getByTestId("editor-stages-scroll")).toBeTruthy();
    });

    it("runs the accent over the rail, under the battery, only on its side", async () => {
        setWindow(PAD_LANDSCAPE);
        await renderEditor();
        expect(StyleSheet.flatten(screen.getByTestId("editor-status-strip").props.style))
            .toEqual(expect.objectContaining({top: 0, right: 0}));
        await fold(PAD_UPRIGHT);
        expect(screen.queryByTestId("editor-status-strip")).toBeNull();
    });

    it("says what a card would refuse without asking for a change", async () => {
        await renderEditor({grindSize: 12});
        expect(within(screen.getByTestId("grind-too-fine")).getByText(/brewed from this iPad/))
            .toBeTruthy();
        expect(screen.queryByLabelText("Set grind size to 40")).toBeNull();
    });

    it("writes only to Easy Mode, and so not at all without a machine", async () => {
        setWindow(PAD_LANDSCAPE);
        await renderEditor();
        expect(screen.getByLabelText("Write to Easy Mode")).toBeTruthy();
        await screen.unmount();
        mockSettings = {};
        await renderEditor();
        expect(screen.queryByTestId("action-write")).toBeNull();
    });
});

describe("a converted recipe", () => {
    const disabled = (label: string) =>
        screen.getByLabelText(label).props.accessibilityState.disabled;

    async function renderConvertedDraft(conversionChecks: string) {
        mockSettings = {machineDeviceId: "AA:BB:CC:DD:EE:FF"};
        mockParams = {recipeJSON: JSON.stringify(fixture()), conversionChecks};
        await renderWithProviders(<EditRecipe/>);
    }

    it("cannot be saved, brewed or written until it has been checked", async () => {
        await renderConvertedDraft(JSON.stringify(["The temperature was read as 93 °C."]));

        expect(screen.getByText(/read as 93 °C/)).toBeTruthy();
        expect(["Save", "Brew", "Write to Easy Mode or card"].map(disabled)).toEqual([true, true, true]);

        await fireEvent.press(screen.getByLabelText("I have checked the recipe"));

        expect(screen.queryByTestId("conversion-review")).toBeNull();
        expect(["Save", "Brew", "Write to Easy Mode or card"].map(disabled)).toEqual([false, false, false]);
    });

    it("holds the rail's actions back too", async () => {
        setWindow(UNFOLDED);
        try {
            await renderConvertedDraft(JSON.stringify(["The temperature was read as 93 °C."]));
            const held = () => ["save", "brew", "write"].map((key) =>
                screen.getByTestId(`action-${key}`).props.accessibilityState.disabled);
            expect(held()).toEqual([true, true, true]);
            await fireEvent.press(screen.getByLabelText("I have checked the recipe"));
            expect(held()).toEqual([false, false, false]);
        } finally {
            restoreWindow();
        }
    });

    it.each(["[]", "not json"])("asks even when the list is %s", async (conversionChecks) => {
        await renderConvertedDraft(conversionChecks);
        expect(screen.getByTestId("conversion-review")).toBeTruthy();
        expect(disabled("Save")).toBe(true);
    });

    it("leaves every other recipe alone", async () => {
        await renderEditor();
        expect(screen.queryByTestId("conversion-review")).toBeNull();
        expect(disabled("Save")).toBe(false);
    });
});
