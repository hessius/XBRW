/**
 * Several machines at once: a link and a brew each, over one fake radio per
 * machine. Which machine is in use must never decide where a brew that is
 * already running reports, or which machine its STOP reaches.
 */
import React from "react";
import {act, renderHook} from "@testing-library/react-native";
import {AppState, type AppStateStatus} from "react-native";

import {
    connectOtherMachines, machineChangeBlocker, machineSwitchBlocker, putMachineInUse, releaseOtherMachines,
    sharedMachine, startMachineLink, useMachine, __resetSharedMachine
} from "@/hooks/useMachine";
import {LiveBrewProvider, useLiveBrew, useLiveBrews} from "@/hooks/useLiveBrew";
import {useMachinePicker} from "@/hooks/useMachinePicker";
import {PaneContext, type Pane} from "@/hooks/usePane";
import {sharedSettings} from "@/hooks/useSetting";
import type {BrewStore} from "@/hooks/useBrewRun";
import type {BrewRecord, BrewSample} from "@/library/brew/BrewRecord";
import {FakeTransport} from "@/library/machine/__tests__/FakeTransport";
import {event, float32, notification, status} from "@/library/machine/__tests__/protocolFixtures";
import {MACHINE_STATE} from "@/library/machine/protocol";
import {loadSavedMachines} from "@/library/machine/savedMachineSettings";
import {serialiseSavedMachines} from "@/library/machine/savedMachines";
import {PaneSettings} from "@/library/panes/PaneSettings";
import type {Settings} from "@/library/Settings";
import {coffee} from "@/library/slots/__tests__/fixtures";
import {Providers} from "@/test-utils/render";

jest.mock("react-native-ble-manager", () => ({__esModule: true, default: {}}));
jest.mock("@/components/XbrwToast", () => ({notify: jest.fn()}));
jest.mock("expo-sqlite", () => ({
    openDatabaseSync: () => jest.requireActual("@/test-utils/sqlite").createTestDatabase()
}));
jest.mock("@/hooks/useSetting", () => jest.requireActual("@/test-utils/settingsMock").settingsMock());
jest.mock("@/library/machine/Transport", () => ({
    ...jest.requireActual("@/library/machine/Transport"),
    BleTransport: jest.fn(() => {
        const radio = mockRadio();
        mockRadios.push(radio);
        return radio;
    }),
    ensureBluetoothPermission: async () => ({granted: true})
}));

const CANCEL = 40519;

class Radio extends FakeTransport {
    get connectedDeviceId() { return this.connectedTo; }
    /** A machine with a link stops advertising, whichever radio holds it. */
    override async scan(...args: Parameters<FakeTransport["scan"]>) {
        this.devices = mockInRange.filter((id) => !mockRadios.some((radio) => radio.connectedTo === id))
            .map((id) => ({id, name: "XBLOOM"}));
        return super.scan(...args);
    }
}
const mockRadio = () => new Radio();
let mockRadios: Radio[] = [];
let mockInRange: string[] = [];

let appStates: Set<(state: AppStateStatus) => void>;
const initialState = AppState.currentState;

const radioOf = (id: string) => mockRadios.find((radio) => radio.connectedTo === id)!;
const links = () => mockRadios.map((radio) => radio.connectedTo).filter((id) => id !== null).sort();
const scans = () => mockRadios.reduce((sum, radio) => sum + radio.scans.length, 0);
const inUse = () => sharedSettings().get("machineDeviceId");
const settle = (ms = 4000) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

function save(...ids: string[]): void {
    const settings = sharedSettings();
    settings.set("savedMachines", serialiseSavedMachines(ids.map((id) => ({
        id, label: id, model: "studio", modelString: "", advertisedName: "", serial: ""
    }))));
    settings.set("machineDeviceId", ids[0]);
}

async function launch(): Promise<void> {
    startMachineLink();
    await settle(8000);
}

async function enter(state: AppStateStatus): Promise<void> {
    AppState.currentState = state;
    await act(async () => { appStates.forEach((listener) => listener(state)); });
    await settle(8000);
}

beforeEach(() => {
    __resetSharedMachine();
    jest.useFakeTimers();
    mockRadios = [];
    mockInRange = ["HOME", "WORK", "CAFE"];
    appStates = new Set();
    AppState.currentState = "active";
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
        appStates.add(listener);
        return {remove: () => { appStates.delete(listener); }};
    });
    const settings = sharedSettings();
    settings.set("machineControlRecovery", "");
    settings.set("machineAutoStart", true);
    settings.set("keepMachinesConnected", true);
    settings.set("bagExperimentEnabled", false);
    save("HOME", "WORK", "CAFE");
});

afterEach(() => {
    __resetSharedMachine();
    AppState.currentState = initialState;
    jest.restoreAllMocks();
    jest.useRealTimers();
});

describe("a link per machine", () => {
    it("connects the machine in use first, then the others nearby, after one more scan", async () => {
        mockInRange = ["HOME", "CAFE"];
        await launch();
        expect(links()).toEqual(["CAFE", "HOME"]);
        expect(inUse()).toBe("HOME");
        expect(scans()).toBe(2);
    });

    it("connects only the machine in use when the user has turned the rest off", async () => {
        sharedSettings().set("keepMachinesConnected", false);
        await launch();
        expect(links()).toEqual(["HOME"]);
        expect(scans()).toBe(1);
    });

    it("lets go of the others when it is turned off, and takes them back when turned on", async () => {
        await launch();
        await releaseOtherMachines();
        expect(links()).toEqual(["HOME"]);
        const connecting = connectOtherMachines();
        await settle(8000);
        await connecting;
        expect(links()).toEqual(["CAFE", "HOME", "WORK"]);
    });

    it("switches without dropping or making a link", async () => {
        await launch();
        const before = scans();
        const {result} = await renderHook(() => useMachine());
        await act(async () => { await result.current.choose("WORK"); });
        expect(inUse()).toBe("WORK");
        expect(result.current.machine).toBe(sharedMachine("WORK"));
        expect(result.current.status).toBe("connected");
        expect(links()).toEqual(["CAFE", "HOME", "WORK"]);
        expect(scans()).toBe(before);
    });

    it("gives every link back in the background, and takes them again", async () => {
        await launch();
        await enter("background");
        expect(links()).toEqual([]);
        await enter("active");
        expect(links()).toEqual(["CAFE", "HOME", "WORK"]);
    });

    it("forgets one machine and leaves the others linked", async () => {
        await launch();
        const {result} = await renderHook(() => useMachine());
        await act(async () => { await result.current.forgetMachine("WORK"); });
        expect(links()).toEqual(["CAFE", "HOME"]);
        expect(loadSavedMachines(sharedSettings()).map(({id}) => id)).toEqual(["HOME", "CAFE"]);
    });

    it("keeps the one link of a phone with nothing saved through its first pairing", async () => {
        const settings = sharedSettings();
        settings.set("savedMachines", "");
        settings.set("machineDeviceId", "");
        const {result} = await renderHook(() => useMachine());
        const {machine} = result.current;
        await act(async () => {
            const connecting = result.current.connect();
            await jest.advanceTimersByTimeAsync(8000);
            await connecting;
        });
        expect(inUse()).toBe("HOME");
        expect(result.current.machine).toBe(machine);
        expect(mockRadios).toHaveLength(1);
    });
});

describe("a machine with a column of its own", () => {
    const column = (machineId: string) => function Column({children}: {children: React.ReactNode}) {
        const pane = {machineId, settings: new PaneSettings(sharedSettings() as Settings, machineId)};
        return <PaneContext.Provider value={pane as unknown as Pane}>{children}</PaneContext.Provider>;
    };

    it("is the machine meant there, whichever is in use", async () => {
        await launch();
        const {result} = await renderHook(() => useMachine(), {wrapper: column("WORK")});
        expect(inUse()).toBe("HOME");
        expect(result.current.remembered).toBe("WORK");
        expect(result.current.machine).toBe(sharedMachine("WORK"));
    });

    it("is what Connect connects there, and is not put to use by it", async () => {
        sharedSettings().set("keepMachinesConnected", false);
        await launch();
        const {result} = await renderHook(() => useMachine(), {wrapper: column("WORK")});
        await act(async () => {
            const connecting = result.current.connect();
            await jest.advanceTimersByTimeAsync(8000);
            await connecting;
        });
        expect(links()).toEqual(["HOME", "WORK"]);
        expect(radioOf("WORK")).toBeDefined();
        expect(result.current.status).toBe("connected");
        expect(inUse()).toBe("HOME");
    });

    it("comes into use at a touch, without a scan or a change to any link", async () => {
        await launch();
        const before = scans();
        putMachineInUse("CAFE");
        await settle();
        expect(inUse()).toBe("CAFE");
        expect(links()).toEqual(["CAFE", "HOME", "WORK"]);
        expect(scans()).toBe(before);
        putMachineInUse("GONE");
        expect(inUse()).toBe("CAFE");
    });
});

describe("a brew per machine", () => {
    let kept: Map<string, string | undefined>;
    let written: {record: BrewRecord; samples: BrewSample[]}[];

    async function brewers() {
        kept = new Map();
        written = [];
        const store: BrewStore = {
            insert: (record, samples) => { written.push({record, samples}); },
            sweepWhenReady: async () => {},
            keepRun: (record, _samples, machineId) => { kept.set(record.id, machineId); },
            clearRun: (id) => { kept.delete(id); }
        };
        await launch();
        return renderHook(() => ({live: useLiveBrew(), all: useLiveBrews(), link: useMachine()}), {
            wrapper: ({children}: {children: React.ReactNode}) =>
                <LiveBrewProvider store={store}>{children}</LiveBrewProvider>
        });
    }

    type Rig = Awaited<ReturnType<typeof brewers>>["result"];

    async function start(result: Rig, name: string): Promise<void> {
        await act(async () => { result.current.live.start(coffee(name)); });
        await settle();
        await pour(inUse(), 0);
    }

    async function pour(id: string, grams: number): Promise<void> {
        await act(async () => {
            const radio = radioOf(id);
            radio.emit(status(MACHINE_STATE.STARTING));
            radio.emit(event(40510, 0));
            radio.emit(notification(0x4B, 0x00, float32(grams * 1000)));
        });
        await settle(500);
    }

    const phases = (result: Rig) => result.current.all.map(({run}) => [run.machineId, run.phase.name]);

    it("runs two at once, each with its own samples, and stops only the one asked", async () => {
        const {result} = await brewers();
        await start(result, "First");
        expect(result.current.live.run?.machineId).toBe("HOME");

        await act(async () => { await result.current.link.choose("WORK"); });
        expect(result.current.live.run).toBeNull();
        await start(result, "Second");
        expect(phases(result)).toEqual([["WORK", "pouring"], ["HOME", "pouring"]]);
        expect([...kept.values()].sort()).toEqual(["HOME", "WORK"]);

        await pour("HOME", 30);
        await pour("WORK", 7);
        const waters = result.current.all.map(({run}) => run.samples.at(-1)?.water);
        expect(waters[0]).not.toEqual(waters[1]);

        const cancels = (id: string) => radioOf(id).sent.filter((code) => code === CANCEL).length;
        const before = {HOME: cancels("HOME"), WORK: cancels("WORK")};
        await act(async () => {
            const stopping = result.current.live.cancelBrew();
            await jest.advanceTimersByTimeAsync(4000);
            await stopping;
        });
        expect(cancels("WORK")).toBeGreaterThan(before.WORK);
        expect(cancels("HOME")).toBe(before.HOME);
        expect(phases(result)).toEqual([["WORK", "cancelled"], ["HOME", "pouring"]]);
        expect(written.map(({record}) => record.recipeName)).toEqual(["Second"]);
        expect([...kept.values()]).toEqual(["HOME"]);
    });

    it("does not start a second brew on the machine that is busy", async () => {
        const {result} = await brewers();
        await start(result, "First");
        await act(async () => { result.current.live.start(coffee("Again")); });
        await settle();
        expect(result.current.all.map(({run}) => run.recipe.name)).toEqual(["First"]);
    });

    it("lets another machine be picked during a brew, but not this one be forgotten", async () => {
        const {result} = await brewers();
        await start(result, "First");
        const home = sharedMachine("HOME");
        expect(machineSwitchBlocker(home, "HOME")).toBeNull();
        expect(machineChangeBlocker(home, "HOME")).toMatch(/brew is running/);
        await act(async () => { await result.current.link.choose("WORK"); });
        await act(async () => {
            expect(await result.current.link.forgetMachine("HOME")).toBe(false);
            expect(await result.current.link.forgetMachine("CAFE")).toBe(true);
        });
        expect(phases(result)).toEqual([["HOME", "pouring"]]);
    });

    it("neither scans nor connects by itself while a machine brews", async () => {
        mockInRange = ["HOME", "WORK"];
        const {result} = await brewers();
        await start(result, "First");
        mockInRange = ["HOME", "WORK", "CAFE"];
        const before = scans();
        await connectOtherMachines();
        expect(scans()).toBe(before);
        expect(links()).toEqual(["HOME", "WORK"]);
    });

    it("offers the linked machines during a brew without looking around", async () => {
        const {result} = await brewers();
        await start(result, "First");
        const before = scans();
        const picker = (await renderHook(() => useMachinePicker(), {wrapper: Providers})).result;
        await act(async () => { picker.current.show(); });
        expect(picker.current.blocker).toBeNull();
        expect([...picker.current.survey.linked!].sort()).toEqual(["CAFE", "HOME", "WORK"]);
        expect(picker.current.survey.error).toMatch(/while one is brewing/);
        await act(async () => { picker.current.choose("WORK"); });
        await settle();
        expect(inUse()).toBe("WORK");
        expect(scans()).toBe(before);
    });

    it("keeps only the brewing machine's link in the background", async () => {
        const {result} = await brewers();
        await start(result, "First");
        await enter("background");
        expect(links()).toEqual(["HOME"]);
    });

    it("loses one link without touching the other machine's brew", async () => {
        const {result} = await brewers();
        await start(result, "First");
        await act(async () => { await result.current.link.choose("WORK"); });
        await start(result, "Second");
        await act(async () => { radioOf("HOME").drop(); });
        expect(phases(result)).toEqual([["WORK", "pouring"], ["HOME", "outOfContact"]]);
    });
});
