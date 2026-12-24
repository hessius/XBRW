import Machine, {type BrewPhase} from "@/library/machine/Machine";
import {BREW_OVERRUN_MS} from "@/constants/machine";
import Pour, {AGITATION, POUR_PATTERN} from "@/library/Pour";
import Recipe from "@/library/Recipe";

import {FakeTransport} from "./FakeTransport";
import {event, float32, notification, status} from "./protocolFixtures";

const HANDSHAKE = 8100;
const POUR_START = 40510;

function recipe(volumes = [50, 100, 150], bypass = 0): Recipe {
    const made = new Recipe();
    made.dosage = 18;
    made.ratio = 300 / 18;
    made.grindSize = 60;
    made.grindRPM = 90;
    made.grinder = true;
    made.pours = volumes.map((volume, i) => new Pour(
        i + 1, volume, 93, 30, AGITATION.ALL_OFF, POUR_PATTERN.CENTERED, 10
    ));
    made.bypassEnabled = bypass > 0;
    made.bypassVolume = bypass;
    return made;
}

const water = (ml: number) => notification(0x4B, 0, float32(ml * 1000));

async function settle(): Promise<void> {
    await jest.advanceTimersByTimeAsync(0);
}

/** A committed brew, with everything sent so far cleared from the log. */
async function brewing(made = recipe()) {
    const transport = new FakeTransport();
    const machine = new Machine(transport, {frameGapMs: 0, rejoinDelaysMs: [1000]});
    const phases: BrewPhase["name"][] = [];
    machine.onPhase((phase) => phases.push(phase.name));
    await machine.connect("AA:BB");
    transport.emit(status(0x01));
    await machine.brew(made);
    transport.written = [];
    return {transport, machine, phases};
}

/** The same, dropped in the first pour and linked again. */
async function rejoined(made = recipe()) {
    const all = await brewing(made);
    all.transport.emit(status(0x22));
    all.transport.emit(event(40507));
    all.transport.drop("timed out");
    await jest.advanceTimersByTimeAsync(1000);
    expect(all.machine.phase).toMatchObject({name: "outOfContact", linked: true});
    return all;
}

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

describe("a link lost during a brew", () => {
    it("is taken back without sending the machine anything", async () => {
        const {transport, machine, phases} = await brewing();
        transport.drop("timed out");
        expect(machine.phase).toMatchObject({
            name: "outOfContact", was: {name: "sending"}, linked: false
        });
        expect(machine.isConnected()).toBe(false);

        await jest.advanceTimersByTimeAsync(1000);

        expect(machine.isConnected()).toBe(true);
        expect(machine.isListenOnly).toBe(true);
        expect(transport.written).toEqual([]);
        expect(transport.scans).toEqual([]);
        expect(phases).not.toContain("lostContact");
    });

    it("keeps trying while the radio refuses", async () => {
        const {transport, machine} = await brewing();
        transport.refuseNextConnections = 3;
        transport.drop();
        await jest.advanceTimersByTimeAsync(3000);
        expect(machine.isConnected()).toBe(false);
        await jest.advanceTimersByTimeAsync(1000);
        expect(machine.isConnected()).toBe(true);
    });

    it("gives up when the brew must be over, and then stops trying", async () => {
        const {transport, machine} = await brewing();
        transport.refuseConnection = true;
        transport.drop();
        await jest.advanceTimersByTimeAsync(BREW_OVERRUN_MS);
        expect(machine.phase.name).toBe("outOfContact");
        await jest.advanceTimersByTimeAsync(5 * 60_000);
        expect(machine.phase.name).toBe("lostContact");

        transport.refuseConnection = false;
        await jest.advanceTimersByTimeAsync(60_000);
        expect(machine.isConnected()).toBe(false);
    });

    it("is lost at once when nothing was committed", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0, rejoinDelaysMs: [0]});
        machine.setAutoStart(false);
        await machine.connect("AA:BB");
        await machine.brew(recipe());
        expect(machine.phase.name).toBe("readyToStart");
        transport.drop();
        expect(machine.phase.name).toBe("lostContact");
        expect(machine.mayStillBeBrewing()).toBe(false);
    });

    it("is not taken back after the app itself disconnected", async () => {
        const {machine} = await brewing();
        await machine.disconnect();
        await jest.advanceTimersByTimeAsync(10_000);
        expect(machine.phase.name).toBe("lostContact");
        expect(machine.isConnected()).toBe(false);
    });

    it("lets the user stop waiting", async () => {
        const {transport, machine} = await brewing();
        transport.drop();
        machine.stopWaiting();
        await jest.advanceTimersByTimeAsync(10_000);
        expect(machine.phase.name).toBe("lostContact");
        expect(machine.isConnected()).toBe(false);
        expect(machine.mayStillBeBrewing()).toBe(true);
    });

    it("treats Connect as a try at the same brew, and refuses another machine", async () => {
        const {transport, machine} = await brewing();
        transport.drop();
        await expect(machine.connect("CC:DD")).rejects.toThrow(/another machine/);
        await machine.connect("AA:BB");
        expect(machine.phase).toMatchObject({name: "outOfContact", linked: true});
        expect(transport.written).toEqual([]);
    });

    it("refuses a second brew without ending the first", async () => {
        const {transport, machine} = await brewing();
        transport.drop();
        await expect(machine.brew(recipe())).rejects.toThrow(/still running/);
        expect(machine.phase.name).toBe("outOfContact");
    });
});

describe("placing a brew after the link is back", () => {
    it.each([
        ["a stage event", [notification(POUR_START & 0xFF, POUR_START >> 8, [1])],
            {name: "pouring", pour: 2, pours: 3}],
        ["the bypass event", [event(40520)], {name: "bypass"}],
        ["the end of the water", [event(40511)], {name: "settling"}],
        ["the ready event", [event(40512)], {name: "done"}],
        ["the ready state", [status(0x24)], {name: "done"}],
        ["the complete state", [status(0x41)], {name: "done"}],
        ["the home screen", [status(0x01)], {name: "lostContact"}],
        ["the pouring state", [status(0x23)], {name: "pouring", pour: 1, pours: 3}],
        ["rising water in the second stage", [water(80), water(82)],
            {name: "pouring", pour: 2, pours: 3}],
        ["standing water", [water(80), water(80.2)], {name: "outOfContact", linked: true}],
        ["a loaded or paused recipe", [status(0x1F)], {name: "outOfContact", linked: true}],
        ["a low tank", [status(0x0C)], {name: "outOfContact", linked: true}]
    ])("reads %s", async (_what, frames, phase) => {
        const {transport, machine} = await rejoined();
        frames.forEach((frame) => transport.emit(frame));
        expect(machine.phase).toMatchObject(phase);
    });

    it("moves on from the stage before the drop once the total says so", async () => {
        const {transport, machine} = await rejoined();
        transport.emit(status(0x23));
        transport.emit(water(200));
        transport.emit(water(203));
        expect(machine.phase).toEqual({name: "pouring", pour: 3, pours: 3});
    });

    it("does not read an overshoot as the next stage once placed", async () => {
        const {transport, machine} = await rejoined();
        transport.emit(notification(POUR_START & 0xFF, POUR_START >> 8, [0]));
        transport.emit(water(40));
        transport.emit(water(53));
        expect(machine.phase).toMatchObject({name: "pouring", pour: 1});
    });

    it("reads more than every stage as the bypass", async () => {
        const {transport, machine} = await rejoined(recipe([50, 100, 150], 20));
        transport.emit(water(305));
        transport.emit(water(308));
        expect(machine.phase.name).toBe("bypass");
    });

    it("restores a pause from before the drop, and opens a session to resume it", async () => {
        const {transport, machine} = await brewing();
        transport.emit(status(0x22));
        transport.emit(event(40507));
        await machine.pauseBrew();
        transport.emit(event(40515));
        expect(machine.phase.name).toBe("paused");
        transport.written = [];

        transport.drop();
        await jest.advanceTimersByTimeAsync(1000);
        transport.emit(status(0x1F));
        expect(machine.phase.name).toBe("paused");
        expect(transport.written).toEqual([]);

        await machine.resumeBrew();
        expect(transport.sent).toEqual([HANDSHAKE, 40524]);
        expect(machine.phase).toMatchObject({name: "pouring", pour: 1});
    });

    it("survives a second drop, remembering where the brew stood", async () => {
        const {transport, machine} = await rejoined();
        transport.emit(notification(POUR_START & 0xFF, POUR_START >> 8, [1]));
        transport.drop();
        expect(machine.phase).toMatchObject({
            name: "outOfContact", was: {name: "pouring", pour: 2}, linked: false
        });
        await jest.advanceTimersByTimeAsync(1000);
        expect(machine.isConnected()).toBe(true);
    });
});

describe("speaking on a link that joined mid-brew", () => {
    it("refuses what nobody pressed for", async () => {
        const {transport, machine} = await rejoined();
        transport.emit(status(0x23));
        await expect(machine.pauseBrew()).rejects.toThrow(/only following/);
        await expect(machine.askHowItIsDoing()).rejects.toThrow(/only following/);
        expect(transport.written).toEqual([]);
    });

    it("opens a session first when the user cancels", async () => {
        const {transport, machine} = await rejoined();
        transport.emit(status(0x23));
        await machine.cancelBrew();
        expect(transport.sent).toEqual([HANDSHAKE, 40519, 8022]);
        expect(machine.phase.name).toBe("cancelled");
    });

    it("opens a session once the coffee is ready", async () => {
        const {transport, machine} = await rejoined();
        transport.emit(event(40512));
        await settle();
        expect(transport.sent).toEqual([HANDSHAKE]);
        expect(machine.info).not.toBeNull();
        expect(machine.isListenOnly).toBe(false);
    });
});

describe("whether a lost brew may still be running", () => {
    it("is yes until it must be over", async () => {
        const {transport, machine} = await brewing();
        transport.drop();
        machine.stopWaiting();
        expect(machine.mayStillBeBrewing()).toBe(true);
        await jest.advanceTimersByTimeAsync(10 * 60_000);
        expect(machine.mayStillBeBrewing()).toBe(false);
    });

    it("is settled by a machine that says it is free, or by a seen ending", async () => {
        const {transport, machine} = await rejoined();
        transport.emit(status(0x01));
        expect(machine.phase.name).toBe("lostContact");
        expect(machine.mayStillBeBrewing()).toBe(false);

        const other = await brewing();
        other.transport.emit(event(40512));
        await other.machine.disconnect();
        expect(other.machine.mayStillBeBrewing()).toBe(false);
    });

    it("covers a brew the app was closed on", () => {
        const machine = new Machine(new FakeTransport());
        machine.noteUnfinishedBrew(Date.now() + 1000);
        expect(machine.mayStillBeBrewing()).toBe(true);
        jest.advanceTimersByTime(1001);
        expect(machine.mayStillBeBrewing()).toBe(false);
    });
});
