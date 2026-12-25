import React from "react";
import {AccessibilityInfo, StyleSheet} from "react-native";
import {act, fireEvent, screen, waitFor, within} from "@testing-library/react-native";

import HomeScreen from "@/app/index";
import {noteArrival} from "@/library/arrivals";
import Recipe from "@/library/Recipe";
import {beanFilterId, parseBeanFilterId} from "@/library/beanFilters";
import type {ProfileField} from "@/library/beanProfile";
import type {LibraryQuery} from "@/library/libraryQuery";
import type {SettingsStorage} from "@/library/Settings";
import {Settings} from "@/library/Settings";
import {beAnIPad, PAD_LANDSCAPE, PAD_UPRIGHT, restorePlatform} from "@/test-utils/ipad";
import {renderWithProviders, SHEET_PRESS_TIMEOUT} from "@/test-utils/render";
import type {StoredBrew} from "@/library/BrewDatabase";
import {brewRecordFixture} from "@/test-utils/brewRecordMocks";
import {FOLDED, halfFold, UPRIGHT, fold, restoreWindow, setWindow, UNFOLDED} from "@/test-utils/foldable";

const mockPush = jest.fn();

jest.mock("expo-router", () => {
    const actualReact = jest.requireActual("react");
    return {
        useRouter:     () => ({push: mockPush}),
        useNavigation: () => ({setOptions: jest.fn()}),
        useFocusEffect: (cb: () => void) => {
            actualReact.useEffect(() => {
                cb();
            }, [cb]);
        }
    };
});

let mockShareIntentState: {
    hasShareIntent:   boolean;
    shareIntent:      Record<string, unknown>;
    resetShareIntent: jest.Mock;
};

jest.mock("expo-share-intent", () => ({
    useShareIntentContext: () => mockShareIntentState
}));

jest.mock("@/library/RecipeDatabase");
jest.mock("@/hooks/useSetting", () =>
    jest.requireActual("@/test-utils/settingsMock").settingsMock());
jest.mock("@/library/XBloomRecipe", () => ({
    XBloomRecipe: jest.fn().mockImplementation(() => ({
        fetchRecipeDetail: jest.fn(),
        getImageURL:       () => "",
        getName:           () => "Imported",
        getSubtitle:       () => "",
        getRecipe:         () => undefined
    }))
}));
jest.mock("expo-clipboard", () => ({
    hasStringAsync:         jest.fn(async () => false),
    getStringAsync:         jest.fn(async () => ""),
    isPasteButtonAvailable: false,
    ClipboardPasteButton:   () => null
}));
jest.mock("@/components/XbrwToast", () => ({
    notify: jest.fn()
}));
jest.mock("@/hooks/useShareRecipe", () => ({
    ...jest.requireActual("@/hooks/useShareRecipe"),
    useShareRecipe: () => ({
        state:        {status: "idle"},
        share:        jest.fn(),
        dismissError: jest.fn()
    })
}));
jest.mock("@/hooks/useMachine", () => ({
    __esModule: true,
    useMachine: () => ({
        machine: {
            get info() { return null; },
            isConnected:     () => false,
            onLink:          () => () => undefined,
            askHowItIsDoing: jest.fn(async () => false)
        },
        status:     "disconnected",
        error:      null,
        remembered: "",
        connect:    jest.fn(),
        forget:     jest.fn()
    })
}));
jest.mock("@/hooks/useLiveBrew", () => ({
    __esModule:  true,
    useLiveBrews: () => [],
    useLiveBrew: () => ({
        run:     null,
        start:   jest.fn(),
        dismiss: jest.fn(),
        watch:   () => () => {},
        brew:    jest.fn(),
        error:   null
    })
}));
jest.mock("@/library/NFC", () => ({
    __esModule: true,
    default:    jest.fn().mockImplementation(() => ({
        getIsClosed:  jest.fn(() => true),
        wasCancelled: jest.fn(() => false),
        close:        jest.fn(),
        cancel:       jest.fn(),
        readCard:     jest.fn()
    })),
    setNfcAlertIOS: jest.fn()
}));

let mockBeanVocabulary = [
    {field: "process" as ProfileField, value: "Natural", recipes: 1}
];

const mockVocabularyRead = jest.fn();
let mockBrews: StoredBrew[] = [];

jest.mock("@/library/BrewDatabase", () => ({
    __esModule: true,
    default:    jest.fn().mockImplementation(() => ({
        beanVocabulary: () => {
            mockVocabularyRead();
            return mockBeanVocabulary;
        },
        brewsFor: () => mockBrews
    }))
}));

function memoryStorage(raw: Record<string, unknown> = {}): SettingsStorage {
    const values = new Map<string, string>(
        Object.entries(raw).map(([key, value]) => [key, JSON.stringify(value)])
    );
    return {
        read:  (key) => values.get(key) ?? null,
        write: (key, value) => {
            values.set(key, value);
        }
    };
}

function named(name: string): Recipe {
    const recipe = new Recipe();
    recipe.name = name;
    return recipe;
}

function id(field: ProfileField, value: string, rated = false): string {
    return beanFilterId({field, value, rated});
}

function store(recipes: Recipe[]) {
    function queried(query: LibraryQuery): Recipe[] {
        let result = recipes;
        const term = query.search.trim().toLocaleLowerCase();
        if (term.length > 0) {
            result = result.filter((recipe) =>
                recipe.displayName().toLocaleLowerCase().includes(term)
            );
        }
        for (const filter of query.filters) {
            const bean = parseBeanFilterId(filter);
            if (bean !== null && bean.field === "process" && bean.value === "Natural") {
                result = result.filter((recipe) => recipe.displayName().includes("Natural"));
            }
        }
        return result;
    }

    return {
        queryRecipes:         jest.fn((query: LibraryQuery) => queried(query)),
        retrieveAllRecipes:   jest.fn(() => recipes),
        countRecipes:         jest.fn(() => recipes.length),
        countRecipesByFilter: jest.fn((ids: readonly string[]) =>
            Object.fromEntries(ids.map((filter) => [filter, 0]))
        ),
        countRecipesByTag:    jest.fn(() => []),
        countRecipesByAuthor: jest.fn(() => []),
        countRecipesByRoaster: jest.fn(() => []),
        shelfMembers:         jest.fn(() => ({})),
        deleteRecipe:         jest.fn(),
        cloneRecipe:          jest.fn(),
        updateRecipe:         jest.fn()
    };
}

async function settleSheet(): Promise<void> {
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
    });
}

async function pressOnSheet(label: string, landed: () => boolean): Promise<void> {
    await waitFor(async () => {
        await fireEvent.press(screen.getByLabelText(label));
        expect(landed()).toBe(true);
    }, {timeout: SHEET_PRESS_TIMEOUT});
}

async function openBeanSheet(database = store([
    named("Natural Ethiopia"),
    named("Washed Kenya")
])) {
    await renderWithProviders(
        <HomeScreen db={database} settings={new Settings(memoryStorage())}/>
    );
    await fireEvent.press(screen.getByLabelText("No filters applied. Tap to show the filter row."));
    await fireEvent.press(screen.getByTestId("rail-filter-picker:beans"));
    await settleSheet();
    return database;
}

describe("HomeScreen bean filters", () => {
    beforeEach(() => {
        mockPush.mockClear();
        mockBeanVocabulary = [
            {field: "process", value: "Natural", recipes: 1}
        ];
        mockShareIntentState = {
            hasShareIntent:   false,
            shareIntent:      {},
            resetShareIntent: jest.fn()
        };
        jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(false);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it("renders the BEANS chip in the rail with a caret", async () => {
        await renderWithProviders(
            <HomeScreen
                db={store([named("Natural Ethiopia"), named("Washed Kenya")])}
                settings={new Settings(memoryStorage())}/>
        );

        await fireEvent.press(screen.getByLabelText("No filters applied. Tap to show the filter row."));

        const chip = screen.getByTestId("rail-filter-picker:beans");
        expect(chip).toHaveTextContent("BEANS");
        expect(within(chip).getByTestId("rail-chip-caret")).toBeTruthy();
    });

    it("opens the sheet instead of applying a filter and covers the screen", async () => {
        const database = await openBeanSheet();

        expect(screen.getByText("Average 4★ or better.")).toBeTruthy();
        expect(database.queryRecipes).toHaveBeenLastCalledWith(
            expect.objectContaining({filters: []}),
            expect.any(Function)
        );
        expect(screen.queryByLabelText("Settings")).toBeNull();
        expect(screen.queryByLabelText("Settings", {includeHiddenElements: true}))
            .toBeTruthy();
    });

    it("applies a chosen value, narrows the library, and keeps removable chips", async () => {
        await openBeanSheet();

        await pressOnSheet("Natural, 1 recipe", () =>
            screen.getByTestId(
                `rail-filter-${id("process", "Natural")}`,
                {includeHiddenElements: true}
            ) !== null
        );
        await fireEvent.press(screen.getByLabelText("Close"));
        await waitFor(() => expect(screen.getByLabelText("Settings")).toBeTruthy());

        expect(screen.getAllByTestId("recipe-card")).toHaveLength(1);
        expect(screen.getByText("Natural Ethiopia")).toBeTruthy();
        expect(screen.queryByText("Washed Kenya")).toBeNull();
        expect(screen.getByTestId("rail-filter-picker:beans")).toBeTruthy();
        expect(screen.getByTestId(`rail-filter-${id("process", "Natural")}`))
            .toHaveTextContent("NATURAL");
        expect(screen.getByTestId("rail-filter-row")).toBeTruthy();

        await fireEvent.press(screen.getByTestId(`rail-filter-${id("process", "Natural")}`));

        expect(screen.getAllByTestId("recipe-card")).toHaveLength(2);
        await waitFor(() =>
            expect(screen.queryByText("Average 4★ or better.")).toBeNull()
        );
        expect(screen.getByLabelText("No filters applied. Tap to show the filter row."))
            .toBeTruthy();
    });

    it("clear drops bean filters with the other transient narrowing", async () => {
        await openBeanSheet();
        await pressOnSheet("Natural, 1 recipe", () =>
            screen.getByTestId(
                `rail-filter-${id("process", "Natural")}`,
                {includeHiddenElements: true}
            ) !== null
        );
        await fireEvent.press(screen.getByLabelText("Close"));
        await waitFor(() => expect(screen.getByLabelText("Settings")).toBeTruthy());

        await fireEvent.press(screen.getByTestId("rail-search"));
        await fireEvent.changeText(screen.getByTestId("rail-search-input"), "missing");

        await waitFor(() => expect(screen.getByText("NO MATCHES")).toBeTruthy());

        await fireEvent.press(screen.getByLabelText("Clear search and filters"));

        expect(screen.getAllByTestId("recipe-card")).toHaveLength(2);
        expect(screen.queryByTestId(`rail-filter-${id("process", "Natural")}`)).toBeNull();
    });
});

describe("HomeScreen bean filters: the rated switch remembers itself", () => {
    beforeEach(() => {
        mockPush.mockClear();
        mockBeanVocabulary = [
            {field: "process", value: "Natural", recipes: 1}
        ];
        mockShareIntentState = {
            hasShareIntent:   false,
            shareIntent:      {},
            resetShareIntent: jest.fn()
        };
        jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(false);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it("stays on after the last value is removed", async () => {
        // The switch position is derived from the applied ids while any are
        // applied, and remembered only for the empty selection. Flipping it
        // with a selection has to record it all the same, or emptying the
        // selection drops back to a stale position and the switch turns
        // itself off with nobody having touched it.
        await openBeanSheet();

        const natural = () => screen.getByTestId(
            `rail-filter-${id("process", "Natural")}`,
            {includeHiddenElements: true}
        );
        const rated = () => screen.getByTestId(
            `rail-filter-${id("process", "Natural", true)}`,
            {includeHiddenElements: true}
        );

        await pressOnSheet("Natural, 1 recipe", () => natural() !== null);
        await pressOnSheet("Highly rated only", () => rated() !== null);

        expect(screen.getByLabelText("Highly rated only").props.accessibilityState)
            .toEqual(expect.objectContaining({checked: true}));

        await pressOnSheet("Natural, 1 recipe", () =>
            screen.queryByTestId(`rail-filter-${id("process", "Natural", true)}`,
                                 {includeHiddenElements: true}) === null);

        expect(screen.getByLabelText("Highly rated only").props.accessibilityState)
            .toEqual(expect.objectContaining({checked: true}));
    });
});

describe("HomeScreen bean filters: the vocabulary follows the user", () => {
    beforeEach(() => {
        mockPush.mockClear();
        mockVocabularyRead.mockClear();
        mockBeanVocabulary = [
            {field: "process", value: "Natural", recipes: 1}
        ];
        mockShareIntentState = {
            hasShareIntent:   false,
            shareIntent:      {},
            resetShareIntent: jest.fn()
        };
        jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(false);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it("re-reads it when the screen takes focus", async () => {
        // This route stays mounted while the user brews, rates and deletes on
        // other screens. A vocabulary read once at mount is stale by the time
        // they come back, and the bean they just brewed is missing from the
        // picker until the app is restarted.
        await renderWithProviders(
            <HomeScreen
                db={store([named("Natural Ethiopia")])}
                settings={new Settings(memoryStorage())}/>
        );

        await waitFor(() =>
            expect(mockVocabularyRead.mock.calls.length).toBeGreaterThan(1));
    });
});

describe("the library on an unfolded phone", () => {
    const names = ["Guji Washed", "Nyeri Natural"];
    let recipes: Recipe[];
    beforeEach(() => {
        mockPush.mockClear();
        mockShareIntentState = {
            hasShareIntent: false, shareIntent: {}, resetShareIntent: jest.fn()
        };
        setWindow(UNFOLDED);
        recipes = names.map(named);
        recipes.forEach((recipe, i) => { recipe.uuid = `recipe-${i}`; });
    });
    afterEach(restoreWindow);
    const open = () => renderWithProviders(
        <HomeScreen db={store(recipes) as never} settings={new Settings(memoryStorage())}/>);

    it("shows a tapped recipe beside the list instead of opening it", async () => {
        await open();
        expect(screen.getByTestId("overview-prompt")).toBeTruthy();
        expect(screen.queryByTestId("action-edit")).toBeNull();
        await fireEvent.press(screen.getByLabelText(new RegExp(`^${names[1]},`)));
        expect(screen.getByTestId("overview-name")).toHaveTextContent(names[1]);
        expect(mockPush).not.toHaveBeenCalled();
        await fireEvent.press(screen.getByTestId("action-edit"));
        expect(mockPush).toHaveBeenCalledTimes(1);
    });

    it("brews the chosen recipe as it is, even before a machine is saved", async () => {
        await open();
        await fireEvent.press(screen.getByLabelText(new RegExp(`^${names[1]},`)));
        await fireEvent.press(screen.getByTestId("action-brew"));
        expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({pathname: "/brew"}));
        expect(JSON.parse(mockPush.mock.calls[0][0].params.recipeJSON).uuid).toBe("recipe-1");
        expect(mockPush.mock.calls[0][0].params.quickEditAdjustments).toBeUndefined();
    });

    it("shows every action where the rail is tall enough, and asks before deleting", async () => {
        const db = {...store(recipes), deleteRecipe: jest.fn()};
        await renderWithProviders(
            <HomeScreen db={db as never} settings={new Settings(memoryStorage())}/>);
        await fireEvent.press(screen.getByLabelText(new RegExp(`^${names[1]},`)));
        expect(screen.getByTestId("action-more")).toBeTruthy();
        expect(screen.queryByTestId("action-delete")).toBeNull();
        await fireEvent(screen.getByTestId("home-rail"), "layout",
            {nativeEvent: {layout: {x: 0, y: 0, width: 84, height: 1000}}});
        expect(screen.queryByTestId("action-more")).toBeNull();
        expect(screen.getByTestId("action-share")).toBeTruthy();
        await fireEvent.press(screen.getByTestId("action-delete"));
        expect(db.deleteRecipe).not.toHaveBeenCalled();
        await fireEvent.press(screen.getByTestId("delete-recipe-confirm"));
        expect(db.deleteRecipe).toHaveBeenCalledWith("recipe-1");
    });

    it("shows the recipe another screen has just saved", async () => {
        noteArrival("recipe-0");
        await open();
        expect(screen.getByTestId("overview-name")).toHaveTextContent(names[0]);
    });

    it("remembers the recipe through a fold, and draws the plain list folded", async () => {
        await open();
        await fireEvent.press(screen.getByLabelText(new RegExp(`^${names[1]},`)));
        await fold(FOLDED);
        expect(screen.queryByTestId("home-overview")).toBeNull();
        expect(screen.queryByTestId("home-rail")).toBeNull();
        await fold(UNFOLDED);
        expect(screen.getByTestId("overview-name")).toHaveTextContent(names[1]);
        expect(mockPush).not.toHaveBeenCalled();
    });

    it("keeps the header's buttons on the rail, chosen recipe or not", async () => {
        await open();
        const rail = within(screen.getByTestId("home-rail"));
        await fireEvent.press(rail.getByLabelText("Settings"));
        expect(mockPush).toHaveBeenCalledWith("/settings");
        expect(rail.getByLabelText("Brew history")).toBeTruthy();
        // Once each: the tiles they replace are not over the list as well.
        for (const label of ["Read a card", "Import a recipe", "Create a recipe"]) {
            expect(screen.getAllByLabelText(label, {includeHiddenElements: true})).toHaveLength(1);
            expect(rail.getByLabelText(label)).toBeTruthy();
        }
        expect(screen.queryByTestId("home-header")).toBeNull();
    });

    it("puts the library above the recipe when standing half folded", async () => {
        setWindow(UPRIGHT);
        await open();
        expect(screen.queryByTestId("home-overview")).toBeNull();
        await halfFold(true);
        expect(screen.getByTestId("home-header")).toBeTruthy();
        await fireEvent.press(screen.getByLabelText(new RegExp(`^${names[1]},`)));
        expect(mockPush).not.toHaveBeenCalled();
        expect(StyleSheet.flatten(screen.getByTestId("home-overview").props.style).top)
            .toBeGreaterThan(UPRIGHT.height / 2);
        expect(StyleSheet.flatten(screen.getByTestId("home-content").props.style).paddingBottom)
            .toBeGreaterThan(UPRIGHT.height / 2);
    });
});

describe("the library on an iPad", () => {
    let recipe: Recipe;
    beforeEach(() => {
        mockPush.mockClear();
        mockShareIntentState = {
            hasShareIntent: false, shareIntent: {}, resetShareIntent: jest.fn()
        };
        beAnIPad();
        recipe = named("Guji Washed");
        recipe.uuid = "recipe-0";
    });
    afterEach(() => {
        mockBrews = [];
        restorePlatform();
        restoreWindow();
    });
    const open = async (window: {width: number; height: number}) => {
        setWindow(window);
        await renderWithProviders(
            <HomeScreen db={store([recipe]) as never} settings={new Settings(memoryStorage())}/>);
    };

    it.each([
        ["on its side", PAD_LANDSCAPE], ["upright", PAD_UPRIGHT], ["in a narrow window", FOLDED]
    ])("offers no card anywhere %s", async (_name, window) => {
        await open(window);
        expect(screen.queryByLabelText("Read a card", {includeHiddenElements: true})).toBeNull();
        expect(screen.getAllByLabelText("Import a recipe", {includeHiddenElements: true}))
            .not.toHaveLength(0);
        if (window === FOLDED) return;
        await fireEvent.press(screen.getByLabelText(/^Guji Washed,/));
        expect(screen.getByTestId("overview-name")).toHaveTextContent("Guji Washed");
        expect(screen.queryByTestId("action-write")).toBeNull();
    });

    it("shows what is known about the recipe under its graph, and opens a brew", async () => {
        recipe.description = "Cooler last pour.";
        recipe.tags = ["Filter"];
        recipe.source = "import";
        recipe.sharedBy = "A friend";
        mockBrews = [{...brewRecordFixture, id: "brew-7"}];
        await open(PAD_LANDSCAPE);
        await fireEvent.press(screen.getByLabelText(/^Guji Washed,/));
        const more = within(screen.getByTestId("overview-more"));
        expect(more.getByText("Cooler last pour.")).toBeTruthy();
        expect(more.getByText("Filter")).toBeTruthy();
        expect(more.getByText("Arrived from A friend")).toBeTruthy();
        const brews = within(screen.getByTestId("overview-brews"));
        await fireEvent.press(brews.getAllByRole("button")[0]);
        expect(mockPush).toHaveBeenCalledWith("/brewRecord?id=brew-7");
    });

    it.each([750, 1000])("gives the table of brews room for a whole date in a pane of %i", async (width) => {
        recipe.description = "Cooler last pour.";
        mockBrews = [{...brewRecordFixture, id: "brew-7"}];
        // Brewed, which the pane only learns from the library's evidence.
        const brewed = {...store([recipe]), brewEvidence: () => ({
            "recipe-0": {brews: 1, avgRating: 0, lastBrewedAt: 1}
        })};
        setWindow(PAD_UPRIGHT);
        await renderWithProviders(<HomeScreen settings={new Settings(memoryStorage())}
            db={brewed as never}/>);
        await fireEvent.press(screen.getByLabelText(/^Guji Washed,/));
        await fireEvent(screen.getByTestId("recipe-overview"), "layout",
            {nativeEvent: {layout: {x: 0, y: 0, width, height: 590}}});
        const [brews, details] = screen.getByTestId("overview-more").children
            .map((column) => StyleSheet.flatten((column as unknown as {props: {style: object}}).props.style) as {width: number});
        expect(brews.width).toBeGreaterThanOrEqual(420);
        expect(brews.width + details.width + 24).toBe(width - 40);
    });

    it("draws no empty headings for a recipe that says nothing", async () => {
        await open(PAD_LANDSCAPE);
        await fireEvent.press(screen.getByLabelText(/^Guji Washed,/));
        expect(screen.queryByTestId("overview-details")).toBeNull();
        expect(screen.queryByTestId("overview-brews")).toBeNull();
    });
});
