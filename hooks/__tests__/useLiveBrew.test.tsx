import React from "react";
import {act, cleanup, render, renderHook} from "@testing-library/react-native";
import {AppState} from "react-native";

import {BREW_OVERRUN_MS} from "@/constants/machine";
import {LiveBrewProvider, STOPPED_BAR_MS, useLiveBrew} from "@/hooks/useLiveBrew";
import type {BrewRecord, BrewSample} from "@/library/brew/BrewRecord";
import type {BrewPhase} from "@/library/machine/Machine";
import {SlotOperationError} from "@/library/machine/errors";
import type {Notification} from "@/library/machine/protocol";
import Pour from "@/library/Pour";
import Recipe from "@/library/Recipe";
import {AppearanceProvider, useAppearance} from "@/hooks/useAppearance";
import {Settings, SqliteSettingsStorage} from "@/library/Settings";
import * as databaseModule from "@/library/appDatabase";
import {createTestDatabase} from "@/test-utils/sqlite";
import {renderWithProviders} from "@/test-utils/render";
import {THEME_IDS} from "@/library/appearance";
import {resolveAccent} from "@/library/accent";
import {bagFixture} from "@/test-utils/bags";
import {INITIAL_BAG_PROGRESS} from "@/library/bagRun";
import CoffeeBagDatabase from "@/library/CoffeeBagDatabase";
import BrewDatabase from "@/library/BrewDatabase";
import RecipeDatabase from "@/library/RecipeDatabase";

let mockBagEnabled = false;
let mockMachineId = "KITCHEN";
jest.mock("@/hooks/useSetting", () => ({
    ...jest.requireActual("@/hooks/useSetting"),
    sharedSettings: () => ({
        get: (key: string) => key === "bagExperimentEnabled" ? mockBagEnabled
            : key === "bagTracker" ? "xbrw"
            : key === "machineDeviceId" ? mockMachineId : 10
    })
}));

const appStateDescriptor = Object.getOwnPropertyDescriptor(AppState, "currentState")!;

// One machine, unless a test saves more. The brewer below is what drives it.
const mockLink = {} as import("@/library/machine/Machine").default;
let mockLinks = [mockLink];
let mockNamed: Record<string, typeof mockLink> = {};
jest.mock("@/library/machine/savedMachineSettings", () => ({
    ...jest.requireActual("@/library/machine/savedMachineSettings"),
    loadSavedMachines: () => Object.keys(mockNamed).map((id) => ({id}))
}));
jest.mock("@/hooks/useMachine", () => ({
    useMachineLinks: () => mockLinks,
    sharedMachine: (id = "") => mockNamed[id] ?? mockLinks[0],
    machineIdOf: () => ""
}));

jest.mock("@/hooks/useBrew", () => ({
    useBrew: () => global.__brewer
}));

declare global {
    var __brewer: Omit<ReturnType<typeof import("@/hooks/useBrew").useBrew>, "machine">
        & {machine: import("@/library/brew/BrewRecorder").RecorderMachine
            & {phase: BrewPhase}
            & Pick<import("@/library/machine/Machine").default, "pauseBrew" | "resumeBrew">
            & {info?: {grindSize: number} | null; infoAt?: number;
               askHowItIsDoing?: () => Promise<boolean>}};
}

function recipe(): Recipe {
    const r = new Recipe();
    r.name = "Ethiopia Guji";
    r.pours = [new Pour(1, 40, 93, 40, 0, 0, 20), new Pour(2, 160, 92, 40, 0, 0, 0)];
    return r;
}

function harness() {
    const notifyListeners: ((n: Notification) => void)[] = [];
    const phaseListeners: ((p: BrewPhase) => void)[] = [];
    const written: {record: BrewRecord; samples: BrewSample[]}[] = [];
    global.__brewer = {
        phase: {name: "idle"} as BrewPhase,
        error: null,
        brew: jest.fn(async () => {}),
        startBrew: jest.fn(async () => {}),
        pauseBrew: jest.fn(async () => {}),
        resumeBrew: jest.fn(async () => {}),
        cancelBrew: jest.fn(async () => {}),
        canOfferProMode: () => false,
        switchToProAndRetry: jest.fn(async () => {}),
        machine: {
            phase: {name: "idle"} as BrewPhase,
            pauseBrew: jest.fn(async () => {}),
            resumeBrew: jest.fn(async () => {}),
            onNotification: (l: (n: Notification) => void) => {
                notifyListeners.push(l);
                return () => {
                    const i = notifyListeners.indexOf(l);
                    if (i !== -1) notifyListeners.splice(i, 1);
                };
            },
            onPhase: (l: (p: BrewPhase) => void) => {
                phaseListeners.push(l);
                return () => {
                    const i = phaseListeners.indexOf(l);
                    if (i !== -1) phaseListeners.splice(i, 1);
                };
            }
        }
    };
    return {
        written,
        water: (grams: number) => act(async () =>
            [...notifyListeners].forEach((l) => l({kind: "waterWeight", grams}))),
        cup: (grams: number) => act(async () =>
            [...notifyListeners].forEach((l) => l({kind: "cupWeight", grams}))),
        listenerCounts: () => [notifyListeners.length, phaseListeners.length],
        setPhase: (p: BrewPhase) => act(async () => {
            global.__brewer.phase = p;
            global.__brewer.machine.phase = p;
            [...phaseListeners].forEach((l) => l(p));
        }),
        store: {
            insert: (record: BrewRecord, samples: BrewSample[]) => written.push({record, samples}),
            sweepWhenReady: jest.fn(async () => {})
        }
    };
}

describe("LiveBrewProvider", () => {
    it("keeps a real SQLite allocation spent after disable, post-pour cancellation and history deletion", async () => {
        const h = harness();
        const db = createTestDatabase();
        jest.spyOn(databaseModule, "appDatabase").mockReturnValue(
            db as unknown as ReturnType<typeof databaseModule.appDatabase>);
        const first = recipe();
        first.uuid = "a";
        first.dosage = 21;
        new RecipeDatabase().insertRecipes([first]);
        const bags = new CoffeeBagDatabase();
        const history = new BrewDatabase();
        bags.create(bagFixture());
        bags.select("a", "bag-a", 1);
        mockBagEnabled = true;
        let live!: ReturnType<typeof useLiveBrew>;
        function Read() { live = useLiveBrew(); return null; }
        await renderWithProviders(
            <LiveBrewProvider bagStore={bags} store={{
                insert: (record, samples) => history.insert(record, samples),
                sweepWhenReady: h.store.sweepWhenReady
            }}><Read/></LiveBrewProvider>
        );
        await act(async () => live.start(first));
        await h.setPhase({name: "sending"});
        await h.setPhase({name: "pouring", pour: 1, pours: 2});
        await h.water(40);
        mockBagEnabled = false;
        await h.setPhase({name: "cancelled"});
        expect(history.all()).toHaveLength(1);
        const saved = history.all()[0];
        expect(saved).toMatchObject({
            outcome: "cancelled", bag: {bagId: "bag-a", recipeUuid: "a", dose: 21}
        });
        expect(bags.balance("bag-a", 21, "xbrw")).toMatchObject({remainingGrams: 229});
        history.remove(saved.id);
        expect(new CoffeeBagDatabase().balance("bag-a", 21, "xbrw"))
            .toMatchObject({remainingGrams: 229});
    });

    function bagStore() {
        const bag = bagFixture();
        return {
            get: jest.fn(() => bag),
            linked: jest.fn(() => [bag]),
            selection: jest.fn(() => ({recipeUuid: "a", bagId: bag.id, selectedAt: 1})),
            beginRun: jest.fn(() => ({...INITIAL_BAG_PROGRESS})),
            updateRun: jest.fn()
        };
    }

    it("freezes bag A when a second start requests recipe B", async () => {
        const h = harness();
        const bags = bagStore();
        const first = recipe();
        first.uuid = "a";
        first.dosage = 21;
        const second = recipe();
        second.uuid = "b";
        mockBagEnabled = true;
        let live!: ReturnType<typeof useLiveBrew>;
        function Read() { live = useLiveBrew(); return null; }
        await renderWithProviders(
            <LiveBrewProvider store={h.store} bagStore={bags}><Read/></LiveBrewProvider>
        );
        await act(async () => live.start(first));
        const listeners = h.listenerCounts();
        await h.setPhase({name: "sending"});
        await h.setPhase({name: "pouring", pour: 1, pours: 2});
        await act(async () => live.start(second, undefined, {kind: "explicit", bagId: "bag-b"}));
        expect(live.run?.recipe.uuid).toBe("a");
        expect(live.run?.bag).toMatchObject({bagId: "bag-a", recipeUuid: "a", dose: 21});
        expect(bags.beginRun).toHaveBeenCalledTimes(1);
        expect(bags.beginRun).toHaveBeenCalledWith(expect.objectContaining({
            recipeUuid: "a", bagId: "bag-a", dose: 21
        }));
        expect(global.__brewer.brew).toHaveBeenCalledTimes(1);
        expect(h.listenerCounts()).toEqual(listeners);
        bags.get().name = "Renamed during run";
        mockBagEnabled = false;
        await h.setPhase({name: "cancelled"});
        expect(live.run?.bag?.bagName).toBe(bagFixture().name);
        expect(h.written[0].record.bag).toEqual(live.run?.bag);
        expect(bags.updateRun).toHaveBeenLastCalledWith(expect.any(String), {
            consumption: "used", possible: true, closed: true
        });
    });

    it("creates no phantom allocation for a superseded same-tick start", async () => {
        const h = harness();
        const bags = bagStore();
        mockBagEnabled = true;
        let live!: ReturnType<typeof useLiveBrew>;
        function Read() { live = useLiveBrew(); return null; }
        await renderWithProviders(
            <LiveBrewProvider store={h.store} bagStore={bags}><Read/></LiveBrewProvider>
        );
        const first = recipe();
        first.uuid = "a";
        const second = recipe();
        second.uuid = "b";
        await act(async () => { live.start(first); live.start(second); });
        expect(bags.beginRun).toHaveBeenCalledTimes(1);
        expect(bags.beginRun).toHaveBeenCalledWith(expect.objectContaining({recipeUuid: "b"}));
        expect(global.__brewer.brew).toHaveBeenCalledTimes(1);
    });

    it("uses no bag store when the experiment is off", async () => {
        const h = harness();
        const bags = bagStore();
        let live!: ReturnType<typeof useLiveBrew>;
        function Read() { live = useLiveBrew(); return null; }
        await renderWithProviders(
            <LiveBrewProvider store={h.store} bagStore={bags}><Read/></LiveBrewProvider>
        );
        await act(async () => live.start(recipe()));
        await h.setPhase({name: "sending"});
        await h.setPhase({name: "pouring", pour: 1, pours: 2});
        expect(bags.selection).not.toHaveBeenCalled();
        expect(bags.beginRun).not.toHaveBeenCalled();
        expect(bags.updateRun).not.toHaveBeenCalled();
    });

    it("does not charge a new bag for old machine pouring before a confirmed refusal", async () => {
        const h = harness();
        const bags = bagStore();
        mockBagEnabled = true;
        let live!: ReturnType<typeof useLiveBrew>;
        function Read() { live = useLiveBrew(); return null; }
        await renderWithProviders(
            <LiveBrewProvider store={h.store} bagStore={bags}><Read/></LiveBrewProvider>
        );
        await act(async () => live.start(recipe()));
        await h.setPhase({name: "pouring", pour: 1, pours: 2});
        await h.setPhase({name: "failed", reason: "blocked", block: "busy"});
        expect(bags.updateRun).toHaveBeenCalledTimes(1);
        expect(bags.updateRun).toHaveBeenLastCalledWith(expect.any(String), {
            consumption: "unused", possible: false, closed: true
        });
    });

    it("retains the allocation through an automatic preflight retry", async () => {
        const h = harness();
        const bags = bagStore();
        mockBagEnabled = true;
        let retry: (() => void) | undefined;
        global.__brewer.brew = jest.fn(async (_recipe, beforeRetry) => { retry = beforeRetry; });
        let live!: ReturnType<typeof useLiveBrew>;
        function Read() { live = useLiveBrew(); return null; }
        await renderWithProviders(
            <LiveBrewProvider store={h.store} bagStore={bags}><Read/></LiveBrewProvider>
        );
        await act(async () => live.start(recipe()));
        const allocation = live.run?.bag?.runId;
        await h.setPhase({name: "failed", reason: "blocked", block: "notEnoughWater"});
        await act(async () => { retry?.(); });
        expect(bags.beginRun).toHaveBeenCalledTimes(1);
        expect(bags.updateRun).toHaveBeenLastCalledWith(allocation, INITIAL_BAG_PROGRESS);
        await h.setPhase({name: "sending"});
        await h.setPhase({name: "pouring", pour: 1, pours: 2});
        await h.setPhase({name: "done"});
        expect(bags.updateRun).toHaveBeenLastCalledWith(allocation, {
            consumption: "used", possible: true, closed: true
        });
    });

    it("retains intended bag A on an explicit retry after the saved choice changes", async () => {
        const h = harness();
        const bags = bagStore();
        const other = bagFixture({id: "bag-b", name: "Next bag"});
        bags.linked.mockReturnValue([bags.get(), other]);
        mockBagEnabled = true;
        let live!: ReturnType<typeof useLiveBrew>;
        function Read() { live = useLiveBrew(); return null; }
        await renderWithProviders(
            <LiveBrewProvider store={h.store} bagStore={bags}><Read/></LiveBrewProvider>
        );
        const first = recipe();
        await act(async () => live.start(first));
        const allocation = live.run?.bag?.runId;
        await h.setPhase({name: "failed", reason: "blocked", block: "notEnoughWater"});
        bags.selection.mockReturnValue({recipeUuid: first.uuid, bagId: "bag-b", selectedAt: 2});
        await act(async () => live.startInPro(first));
        expect(live.run?.bag).toMatchObject({bagId: "bag-a"});
        expect(live.run?.bag?.runId).not.toBe(allocation);
        expect(bags.beginRun).toHaveBeenCalledTimes(2);
    });

    it("keeps one run and continuous samples across eight persisted choices, navigation and a failed SQL write", async () => {
        const h = harness();
        const db = createTestDatabase();
        jest.spyOn(databaseModule, "appDatabase").mockReturnValue(
            db as unknown as ReturnType<typeof databaseModule.appDatabase>);
        const settings = new Settings(new SqliteSettingsStorage());
        const r = recipe();
        const canonical = JSON.stringify(r);
        const accent = resolveAccent(r);
        let live!: ReturnType<typeof useLiveBrew>;
        let appearance!: ReturnType<typeof useAppearance>;
        const notice = jest.fn();
        function Reader() {
            live = useLiveBrew();
            appearance = useAppearance();
            return null;
        }
        function BrewScreen() {
            const {start} = useLiveBrew();
            React.useEffect(() => {
                start(r);
                // A route starts on mount, not when the provider publishes new controls.
                // eslint-disable-next-line react-hooks/exhaustive-deps
            }, []);
            return null;
        }
        const tree = (show: boolean) =>
            <AppearanceProvider settings={settings} onInvalidPreferences={notice}>
                <LiveBrewProvider store={h.store}>
                    {show && <BrewScreen/>}
                    <Reader/>
                </LiveBrewProvider>
            </AppearanceProvider>;
        const view = await renderWithProviders(tree(true));
        await h.setPhase({name: "pouring", pour: 1, pours: 2});
        const listeners = h.listenerCounts();
        const startedAt = live.run?.startedAt;
        let grams = 0;
        const expectedWater: number[] = [];
        for (const theme of THEME_IDS) {
            for (const mode of ["original", "themed"] as const) {
                await act(async () => {
                    settings.set("appearanceTheme", theme);
                    settings.set("recipeColourMode", mode);
                });
                expect(appearance.choice).toEqual({theme, recipeColours: mode});
                await view.rerender(tree(false));
                await h.water(grams += 10);
                expectedWater.push(grams);
                await act(async () => { jest.advanceTimersByTime(250); });
                await view.rerender(tree(true));
                expect(live.run?.startedAt).toBe(startedAt);
                expect(h.listenerCounts()).toEqual(listeners);
                expect(resolveAccent(r)).toBe(accent);
                expect(JSON.stringify(r)).toBe(canonical);
                expect(global.__brewer.brew).toHaveBeenCalledTimes(1);
            }
        }
        db.execSync(`CREATE TRIGGER reject_appearance BEFORE UPDATE ON settings
            WHEN NEW.key = 'appearanceTheme' BEGIN SELECT RAISE(FAIL, 'disk full'); END;`);
        await act(async () => {
            expect(() => settings.set("appearanceTheme", "light")).toThrow("disk full");
        });
        expect(appearance.choice).toEqual({theme: "magenta", recipeColours: "themed"});
        await h.water(grams += 10);
        expectedWater.push(grams);
        await act(async () => { jest.advanceTimersByTime(250); await live.pauseBrew(); });
        expect(global.__brewer.pauseBrew).toHaveBeenCalledTimes(1);
        await h.setPhase({name: "paused", pour: 1, pours: 2,
            was: {name: "pouring", pour: 1, pours: 2}});
        await act(async () => { jest.advanceTimersByTime(500); await live.resumeBrew(); });
        expect(global.__brewer.resumeBrew).toHaveBeenCalledTimes(1);
        await h.setPhase({name: "pouring", pour: 2, pours: 2});
        await h.water(200);
        grams = 200;
        expectedWater.push(grams);
        await act(async () => { jest.advanceTimersByTime(250); });
        await h.setPhase({name: "done"});
        await h.setPhase({name: "done"});
        expect(h.written).toHaveLength(1);
        expect(h.written[0].record.outcome).toBe("done");
        expect(h.written[0].record.accent).toBe(accent);
        expect(h.written[0].samples.map(sample => sample.water)).toEqual(expectedWater);
        const times = h.written[0].samples.map(sample => sample.at);
        expect(times).toEqual([...times].sort((a, b) => a - b));
        expect(global.__brewer.brew).toHaveBeenCalledTimes(1);
        expect(notice).not.toHaveBeenCalled();
    });

    beforeEach(() => {
        mockBagEnabled = false;
        jest.useFakeTimers();
        Object.defineProperty(AppState, "currentState", {configurable: true, value: "active"});
    });
    afterEach(async () => {
        await cleanup();
        jest.restoreAllMocks();
        Object.defineProperty(AppState, "currentState", appStateDescriptor);
        jest.useRealTimers();
    });

    it("keeps one protection owner across navigation and creates fresh ownership on retry", async () => {
        const h = harness();
        let api!: ReturnType<typeof useLiveBrew>;
        function Screen() {
            api = useLiveBrew();
            return null;
        }
        const {rerender} = await render(
            <LiveBrewProvider store={h.store}><Screen key="brew" /></LiveBrewProvider>
        );
        const r = recipe();
        r.cupType = 1;
        r.overflowProtection = {retainedGrams: 50, checkSeconds: 15};
        const quickEdit = {adjustedFromDose: 15};
        const startedAt = Date.now();
        await act(async () => { api.start(r, quickEdit); });
        const listeners = h.listenerCounts();
        expect(listeners).toEqual([2, 3]);
        await rerender(
            <LiveBrewProvider store={h.store}><Screen key="home" /></LiveBrewProvider>
        );
        await act(async () => { api.start(r); });
        expect(h.listenerCounts()).toEqual(listeners);
        expect(global.__brewer.brew).toHaveBeenCalledTimes(1);
        await h.setPhase({name: "pouring", pour: 1, pours: 2});
        await h.water(100);
        await h.cup(0);
        await act(async () => { jest.advanceTimersByTime(500); });
        await h.water(100);
        await h.cup(0);
        expect(api.run?.overflow?.mode).toBe("requesting");
        expect(typeof api.run?.overflowNow).toBe("number");
        expect(api.run?.startedAt).toBe(startedAt);
        expect(api.run?.quickEdit).toEqual(quickEdit);
        const pouring: BrewPhase = {name: "pouring", pour: 1, pours: 2};
        await h.setPhase({name: "paused", pour: 1, pours: 2, was: pouring, pauseKind: "overflow"});
        await act(async () => { jest.advanceTimersByTime(1000); });
        expect(api.run?.pauseIntervals).toEqual([
            {from: 500, to: 1500, pour: 1, reason: "overflow"}
        ]);
        await h.setPhase({name: "failed", reason: "rejected"});
        await act(async () => { api.startInPro(r); });
        expect(api.run?.overflow?.mode).not.toBe("ended");
        expect(api.run?.quickEdit).toEqual(quickEdit);
        expect(api.run?.startedAt).toBe(Date.now());
        expect(global.__brewer.switchToProAndRetry).toHaveBeenCalledTimes(1);
        await h.setPhase(pouring);
        await h.water(100);
        await h.cup(0);
        await act(async () => { jest.advanceTimersByTime(500); });
        await h.water(100);
        await h.cup(0);
        expect(global.__brewer.machine.pauseBrew).toHaveBeenCalledTimes(2);
    });

    it("subscribes protection before the owner commands the brew", async () => {
        const h = harness();
        global.__brewer.brew = jest.fn(async () => {
            expect(h.listenerCounts()).toEqual([2, 3]);
        });
        const {result} = await renderHook(() => useLiveBrew(), {
            wrapper: ({children}) => <LiveBrewProvider store={h.store}>{children}</LiveBrewProvider>
        });
        const r = recipe();
        r.cupType = 1;
        r.overflowProtection = {retainedGrams: 50, checkSeconds: 15};
        await act(async () => { result.current.start(r); });
        expect(global.__brewer.brew).toHaveBeenCalledTimes(1);
    });

    it("keeps the machine a run was started on after another is chosen", async () => {
        const h = harness();
        const {result} = await renderHook(() => useLiveBrew(), {
            wrapper: ({children}) => <LiveBrewProvider store={h.store}>{children}</LiveBrewProvider>
        });
        const r = recipe();
        await act(async () => { result.current.start(r); });
        expect(result.current.run?.machineId).toBe("KITCHEN");
        await h.setPhase({name: "cancelled"});
        mockMachineId = "BAR";
        await h.setPhase({name: "cancelled"});
        expect(result.current.run?.machineId).toBe("KITCHEN");
        await act(async () => { result.current.start(r); });
        expect(result.current.run?.machineId).toBe("BAR");
        mockMachineId = "KITCHEN";
    });

    it("ignores a retired attempt's refusal callback after an explicit new brew", async () => {
        const h = harness();
        const callbacks: ((error: SlotOperationError) => void)[] = [];
        global.__brewer.brew = jest.fn(async (_recipe, _retry, refusal) => {
            if (refusal !== undefined) callbacks.push(refusal);
        });
        const {result} = await renderHook(() => useLiveBrew(), {
            wrapper: ({children}) => <LiveBrewProvider store={h.store}>{children}</LiveBrewProvider>
        });
        const r = recipe();
        await act(async () => { result.current.start(r); });
        expect(callbacks).toHaveLength(1);
        await act(async () => { callbacks[0](new SlotOperationError("Recover Easy Mode first.")); });
        expect(result.current.run?.phase.name).toBe("failed");
        expect(h.listenerCounts()[0]).toBe(0);
        expect(h.written).toEqual([]);
        await act(async () => { result.current.start(r); });
        expect(callbacks).toHaveLength(2);
        await h.setPhase({name: "pouring", pour: 1, pours: 2});
        const listeners = h.listenerCounts();
        await act(async () => { callbacks[0](new SlotOperationError("Old refusal.")); });
        expect(result.current.run?.phase.name).toBe("pouring");
        expect(h.listenerCounts()).toEqual(listeners);
        expect(global.__brewer.brew).toHaveBeenCalledTimes(2);
    });

    it("disposes protection when a finished run is dismissed without a replacement brew", async () => {
        const h = harness();
        const intervals = jest.spyOn(global, "setInterval");
        const clear = jest.spyOn(global, "clearInterval");
        const {result} = await renderHook(() => useLiveBrew(), {
            wrapper: ({children}) => <LiveBrewProvider store={h.store}>{children}</LiveBrewProvider>
        });
        const r = recipe();
        r.cupType = 1;
        r.overflowProtection = {retainedGrams: 50, checkSeconds: 15};
        await act(async () => { result.current.start(r); });
        const protectionTimer = intervals.mock.results[0].value;
        await h.setPhase({name: "cancelled"});
        await act(async () => { result.current.dismiss(); });
        expect(result.current.run).toBeNull();
        expect(h.listenerCounts()).toEqual([0, 1]);
        expect(clear).toHaveBeenCalledWith(protectionTimer);
        expect(global.__brewer.brew).toHaveBeenCalledTimes(1);
    });

    it("publishes the owner's quick edits without commanding a second brew", async () => {
        const h = harness();
        const {result} = await renderHook(() => useLiveBrew(), {
            wrapper: ({children}) => (
                <LiveBrewProvider store={h.store}>{children}</LiveBrewProvider>
            )
        });
        const r = recipe();
        const quickEdit = {adjustedFromDose: 15, adjustedFromRatio: 16};
        const startedAt = Date.now();

        await act(async () => { result.current.start(r, quickEdit); });

        expect(result.current.run?.quickEdit).toEqual(quickEdit);
        expect(result.current.run?.startedAt).toBe(startedAt);
        expect(global.__brewer.brew).toHaveBeenCalledTimes(1);
    });

    /**
     * The provider sits above the whole navigator. If starting a brew changes
     * the shape of the tree — a new element type above `children`, or a new
     * `key` on it — React unmounts and remounts every screen in the app and
     * the navigation stack the brew was started from is thrown away.
     */
    it("does not remount its children when a run starts, or when a second one does", async () => {
        const h = harness();
        let mounts = 0;
        function Child() {
            React.useEffect(() => { mounts += 1; }, []);
            return null;
        }

        let api: ReturnType<typeof useLiveBrew> | null = null;
        function Reader() {
            api = useLiveBrew();
            return null;
        }

        await render(
            <LiveBrewProvider store={h.store}>
                <Reader />
                <Child />
            </LiveBrewProvider>
        );
        expect(mounts).toBe(1);

        await act(async () => { api!.start(recipe()); });
        expect(mounts).toBe(1);

        await h.setPhase({name: "done"});
        await act(async () => { api!.start(recipe()); });
        expect(mounts).toBe(1);
    });

    /**
     * A retry has to be a new run. The recorder emits once and unsubscribes
     * itself, so a second attempt on the spent run collected no samples and
     * wrote no history row — a coffee was made that nothing ever recorded.
     */
    it("re-arms the recorder when a refused brew is retried", async () => {
        const h = harness();
        const {result} = await renderHook(() => useLiveBrew(), {
            wrapper: ({children}) => (
                <LiveBrewProvider store={h.store}>{children}</LiveBrewProvider>
            )
        });

        const r = recipe();
        await act(async () => { result.current.start(r); });
        await h.setPhase({
            name: "failed", reason: "blocked", block: "notEnoughWater",
            detail: "The tank is low."
        } as BrewPhase);
        expect(h.written).toHaveLength(0);

        await act(async () => { result.current.start(r); });
        expect(global.__brewer.brew).toHaveBeenCalledTimes(2);

        await h.setPhase({name: "pouring", pour: 1, pours: 2});
        // The whole plan, 40 + 160. Pouring only the first stage would now be
        // recorded as `endedOnMachine`, which would be correct and beside the
        // point: this test is about the retry being recorded at all.
        await h.water(200);
        await act(async () => { jest.advanceTimersByTime(250); });
        await h.setPhase({name: "done"});

        expect(h.written).toHaveLength(1);
        expect(h.written[0].samples.length).toBeGreaterThan(0);
    });

    it("preserves quick-edit metadata when retrying the same refused recipe", async () => {
        const h = harness();
        const {result} = await renderHook(() => useLiveBrew(), {
            wrapper: ({children}) => (
                <LiveBrewProvider store={h.store}>{children}</LiveBrewProvider>
            )
        });

        const r = recipe();
        await act(async () => {
            result.current.start(r, {adjustedFromDose: 15});
        });
        await h.setPhase({
            name: "failed", reason: "blocked", block: "notEnoughWater",
            detail: "The tank is low."
        } as BrewPhase);

        await act(async () => { result.current.start(r); });
        await h.setPhase({name: "pouring", pour: 1, pours: 2});
        await h.water(200);
        await act(async () => { jest.advanceTimersByTime(250); });
        await h.setPhase({name: "done"});

        expect(h.written).toHaveLength(1);
        expect(h.written[0].record.adjustedFromDose).toBe(15);
    });

    it("does not carry quick-edit metadata into a different recipe after refusal", async () => {
        const h = harness();
        const {result} = await renderHook(() => useLiveBrew(), {
            wrapper: ({children}) => (
                <LiveBrewProvider store={h.store}>{children}</LiveBrewProvider>
            )
        });

        const first = recipe();
        await act(async () => {
            result.current.start(first, {adjustedFromDose: 15});
        });
        await h.setPhase({
            name: "failed", reason: "blocked", block: "notEnoughWater",
            detail: "The tank is low."
        } as BrewPhase);

        const second = recipe();
        second.name = "Kenya Nyeri";
        await act(async () => { result.current.start(second); });
        await h.setPhase({name: "pouring", pour: 1, pours: 2});
        await h.water(200);
        await act(async () => { jest.advanceTimersByTime(250); });
        await h.setPhase({name: "done"});

        expect(h.written).toHaveLength(1);
        expect(h.written[0].record.recipeName).toBe("Kenya Nyeri");
        expect(h.written[0].record).not.toHaveProperty("adjustedFromDose");
    });

    /**
     * The PRO retry is a retry too, and went the same way as the plain one.
     */
    it("starts a PRO retry as a new run, through the mode switch", async () => {
        const h = harness();
        const {result} = await renderHook(() => useLiveBrew(), {
            wrapper: ({children}) => (
                <LiveBrewProvider store={h.store}>{children}</LiveBrewProvider>
            )
        });

        const r = recipe();
        await act(async () => { result.current.start(r); });
        await h.setPhase({name: "failed", reason: "rejected"} as BrewPhase);

        await act(async () => { result.current.startInPro(r); });
        expect(global.__brewer.switchToProAndRetry).toHaveBeenCalledTimes(1);
        // Not brewed twice: PRO replaces the plain command, it does not join it.
        expect(global.__brewer.brew).toHaveBeenCalledTimes(1);

        await h.setPhase({name: "pouring", pour: 1, pours: 2});
        // The whole plan, 40 + 160. Pouring only the first stage would now be
        // recorded as `endedOnMachine`, which would be correct and beside the
        // point: this test is about the retry being recorded at all.
        await h.water(200);
        await act(async () => { jest.advanceTimersByTime(250); });
        await h.setPhase({name: "done"});
        // Two rows, and that is right: `rejected` is a mid-brew failure, which
        // is kept. What matters is that the retry was recorded at all.
        expect(h.written).toHaveLength(2);
        expect(h.written[1].record.outcome).toBe("done");
        expect(h.written[1].samples.length).toBeGreaterThan(0);
    });

    /**
     * Finding 2: a second call to `start` while RunOwner is already mounted
     * must be a no-op — the machine must be commanded exactly once.
     */
    it("ignores a second start call while a run is in flight", async () => {
        const h = harness();
        const {result} = await renderHook(() => useLiveBrew(), {
            wrapper: ({children}) => (
                <LiveBrewProvider store={h.store}>{children}</LiveBrewProvider>
            )
        });

        // First start: RunOwner mounts and auto-brews.
        await act(async () => { result.current.start(recipe()); });
        expect(global.__brewer.brew).toHaveBeenCalledTimes(1);

        // Second start: simulating a re-mount of the brew screen while the run
        // is live. The provider's `start` is a no-op when RunOwner is rendered,
        // so the machine must not be commanded a second time.
        await act(async () => { result.current.start(recipe()); });
        expect(global.__brewer.brew).toHaveBeenCalledTimes(1);
    });

    /**
     * A finished bar is only a record. Brewing a second recipe while it is
     * still on screen must start a new run rather than silently reopening the
     * old one.
     */
    it("lets a new recipe replace a run that is over", async () => {
        const h = harness();
        const {result} = await renderHook(() => useLiveBrew(), {
            wrapper: ({children}) => (
                <LiveBrewProvider store={h.store}>{children}</LiveBrewProvider>
            )
        });

        const first = recipe();
        await act(async () => { result.current.start(first); });
        await h.setPhase({name: "pouring", pour: 1, pours: 2});
        // The whole plan, 40 + 160. Pouring only the first stage would now be
        // recorded as `endedOnMachine`, which would be correct and beside the
        // point: this test is about the retry being recorded at all.
        await h.water(200);
        await act(async () => { jest.advanceTimersByTime(250); });
        await h.setPhase({name: "done"});

        const second = recipe();
        second.name = "Kenya Nyeri";
        await act(async () => { result.current.start(second); });

        expect(global.__brewer.brew).toHaveBeenCalledTimes(2);
        expect(result.current.run?.recipe.name).toBe("Kenya Nyeri");
        // A new run starts from nothing: the old run's samples must not carry.
        expect(result.current.run?.samples).toHaveLength(0);
    });

    /**
     * Finding 1: after the brew screen unmounts the run must continue, samples
     * must keep arriving, and the DB record must be written exactly once when
     * the machine reaches a terminal phase.
     */
    it("keeps running and writes history exactly once after the brew screen unmounts", async () => {
        const h = harness();

        // Phase name and sample count visible to the "bar reader" outside the
        // brew screen, so they can be asserted after the screen is gone.
        let lastPhaseName: string | null = null;
        let lastSamplesLength = 0;

        // The reader component: always mounted, reads the live run.
        function BarReader() {
            const {run} = useLiveBrew();
            lastPhaseName = run?.phase.name ?? null;
            lastSamplesLength = run?.samples.length ?? 0;
            return null;
        }

        // The screen component: calls `start` on mount.
        const r = recipe();
        function BrewScreen() {
            const {start} = useLiveBrew();
            React.useEffect(() => {
                start(r);
                // r and start are stable for this RunOwner's lifetime.
                // eslint-disable-next-line react-hooks/exhaustive-deps
            }, []);
            return null;
        }

        // showScreen controls whether the brew screen is in the tree.
        // Exposed via a ref so the test can trigger a re-render through state.
        const setShowScreenRef: {current: ((v: boolean) => void) | null} = {current: null};
        function Tree() {
            const [show, setShow] = React.useState(true);
            React.useEffect(() => {
                setShowScreenRef.current = setShow;
            }, [setShow]);
            return (
                <LiveBrewProvider store={h.store}>
                    {show && <BrewScreen />}
                    <BarReader />
                </LiveBrewProvider>
            );
        }

        await render(<Tree />);
        await act(async () => {}); // flush effects (RunOwner mounts, auto-brews)
        await h.setPhase({name: "pouring", pour: 1, pours: 2});

        // The brew screen navigates away — RunOwner is inside the provider and
        // stays mounted. The bar reader must keep seeing updates.
        await act(async () => { setShowScreenRef.current?.(false); });
        await act(async () => {});

        // Samples arrive after the screen unmounted.
        await h.water(40);
        await act(async () => { jest.advanceTimersByTime(250); });
        expect(lastSamplesLength).toBeGreaterThan(0);

        // Machine reaches a terminal phase.
        await h.setPhase({name: "done"});
        expect(lastPhaseName).toBe("done");

        // History is written exactly once — no double-write from a second recorder.
        expect(h.written).toHaveLength(1);
        expect(h.written[0].record.recipeName).toBe("Ethiopia Guji");
    });

    it("keeps the written record on the live snapshot after a terminal phase", async () => {
        const h = harness();
        const {result} = await renderHook(() => useLiveBrew(), {
            wrapper: ({children}) => (
                <LiveBrewProvider store={h.store}>{children}</LiveBrewProvider>
            )
        });

        await act(async () => { result.current.start(recipe()); });
        await h.setPhase({name: "pouring", pour: 1, pours: 2});
        await h.water(200);
        await act(async () => { jest.advanceTimersByTime(250); });
        await h.setPhase({name: "done"});

        expect(h.written).toHaveLength(1);
        expect(result.current.run?.record).toBe(h.written[0].record);
    });

    /**
     * On device: cancel a brew, start another, and the bar still said STOPPED
     * for several seconds. The run had already been replaced -- what lingered
     * was the machine's own phase, left over from the run before, standing in
     * until the new one reported.
     */
    it("does not show the last brew's ending as the new brew's beginning", async () => {
        const h = harness();
        const {result} = await renderHook(() => useLiveBrew(), {
            wrapper: ({children}) => (
                <LiveBrewProvider store={h.store}>{children}</LiveBrewProvider>
            )
        });

        await act(async () => { result.current.start(recipe()); });
        await h.setPhase({name: "cancelled"});
        expect(result.current.run?.phase.name).toBe("cancelled");

        // A second brew, with the machine not yet having said anything about it.
        await act(async () => { result.current.start(recipe()); });
        expect(result.current.run?.phase.name).not.toBe("cancelled");
    });

    /**
     * A bar that says STOPPED is worth a few seconds and no more; left alone it
     * sat there for the rest of the session.
     */
    it("clears a stopped bar by itself, and leaves a finished one alone", async () => {
        const h = harness();
        const {result} = await renderHook(() => useLiveBrew(), {
            wrapper: ({children}) => (
                <LiveBrewProvider store={h.store}>{children}</LiveBrewProvider>
            )
        });

        await act(async () => { result.current.start(recipe()); });
        await h.setPhase({name: "cancelled"});
        expect(result.current.run).not.toBeNull();

        await act(async () => { jest.advanceTimersByTime(STOPPED_BAR_MS); });
        expect(result.current.run).toBeNull();

        // A brew that finished is a record worth tapping, so it stays.
        await act(async () => { result.current.start(recipe()); });
        await h.setPhase({name: "done"});
        await act(async () => { jest.advanceTimersByTime(STOPPED_BAR_MS * 3); });
        expect(result.current.run).not.toBeNull();
    });

    /**
     * The eight-second tidy-up exists to clear the mini bar off other screens.
     * Firing it under an open brew screen replaced the failure somebody was
     * reading with a grinding animation for a brew that had already ended.
     */
    it("does not clear a stopped run while a screen is reading it", async () => {
        const h = harness();
        const {result} = await renderHook(() => useLiveBrew(), {
            wrapper: ({children}) => (
                <LiveBrewProvider store={h.store}>{children}</LiveBrewProvider>
            )
        });

        await act(async () => { result.current.start(recipe()); });
        let release = () => {};
        await act(async () => { release = result.current.watch(); });
        await h.setPhase({name: "failed", reason: "noWater"});

        await act(async () => { jest.advanceTimersByTime(STOPPED_BAR_MS * 4); });
        expect(result.current.run).not.toBeNull();

        // Once the reader leaves, the countdown starts from there.
        await act(async () => { release(); });
        await act(async () => { jest.advanceTimersByTime(STOPPED_BAR_MS - 100); });
        expect(result.current.run).not.toBeNull();
        await act(async () => { jest.advanceTimersByTime(200); });
        expect(result.current.run).toBeNull();
    });

    /**
     * React can call an effect cleanup more than once, and a release that
     * decremented twice would drop a claim belonging to a screen still on
     * display -- the same tear-out this guard exists to prevent.
     */
    it("ignores a release called twice, rather than dropping another screen's claim", async () => {
        const h = harness();
        const {result} = await renderHook(() => useLiveBrew(), {
            wrapper: ({children}) => (
                <LiveBrewProvider store={h.store}>{children}</LiveBrewProvider>
            )
        });

        await act(async () => { result.current.start(recipe()); });
        let first = () => {};
        await act(async () => {
            first = result.current.watch();
            result.current.watch();
        });
        await h.setPhase({name: "failed", reason: "noWater"});

        await act(async () => { first(); first(); });
        await act(async () => { jest.advanceTimersByTime(STOPPED_BAR_MS * 3); });
        expect(result.current.run).not.toBeNull();
    });
});

it("puts brews the app was closed on down to their own machines, once", async () => {
    const h = harness();
    const noted: [string, number][] = [];
    const link = (name: string) => ({
        noteUnfinishedBrew: (until: number) => { noted.push([name, until]); }
    }) as unknown as typeof mockLink;
    mockLinks = [link("in use")];
    mockNamed = {BAR: link("BAR")};
    const found = (startedAt: number) => ({startedAt, plan: []}) as unknown as BrewRecord;
    const recoverRuns = jest.fn(() => [
        {record: found(1000), machineId: "BAR"}, {record: found(2000), machineId: ""}
    ]);
    const tree = () => <LiveBrewProvider store={{...h.store, recoverRuns}}>{null}</LiveBrewProvider>;
    const view = await render(tree());
    await view.rerender(tree());
    expect(recoverRuns).toHaveBeenCalledTimes(1);
    expect(noted).toEqual([["BAR", 1000 + BREW_OVERRUN_MS], ["in use", 2000 + BREW_OVERRUN_MS]]);
    mockLinks = [mockLink];
    mockNamed = {};
});
