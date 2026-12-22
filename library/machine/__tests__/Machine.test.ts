import Machine, {isActiveBrewPhase, type BrewPhase} from "@/library/machine/Machine";
import Pour, {AGITATION, POUR_PATTERN} from "@/library/Pour";
import Recipe, {CUP_TYPE} from "@/library/Recipe";
import {FRAME_GAP_MS, INFO_FRESH_MS, RECIPE_ACK_MS, STATE_FRESH_MS} from "@/constants/machine";
import {buildType1, encodeCoffeeBlob, PAUSE_COMMAND, RESUME_COMMAND} from "@/library/machine/protocol";
import {RadioUnavailableError} from "@/library/machine/errors";
import BrewRecorder from "@/library/brew/BrewRecorder";

import {FakeTransport, machineInfoFrame} from "./FakeTransport";
import {event, float32, notification, status} from "./protocolFixtures";

/** A pour-start event carrying the machine's own zero-based pour index. */
function Uint8ArrayPourEvent(index: number): number[] {
    return notification(40510 & 0xFF, 40510 >> 8, [index]);
}

function namedPhase(name: BrewPhase["name"]): BrewPhase {
    if (name === "pouring") return {name: "pouring", pour: 1, pours: 2};
    if (name === "failed") return {name: "failed", reason: "blocked"};
    if (name === "paused") return {name: "paused", pour: 1, pours: 2, was: {name: "pouring", pour: 1, pours: 2}};
    if (name === "outOfContact") return {name, was: {name: "grinding"}, linked: false};
    return {name};
}

/** Six identical pours. The HCI snoop in docs/machine-integration was captured on six. */
function sixPourRecipe(): Recipe {
    const recipe = new Recipe();
    recipe.cupType = CUP_TYPE.XPOD;
    recipe.dosage = 18;
    recipe.ratio = 16;
    recipe.grindSize = 60;
    recipe.grindRPM = 90;
    recipe.grinder = true;
    // Pour(pourNumber, volume, temperature, flowRate, agitation, pattern, pause).
    // flowRate is stored times ten, so 30 is 3 ml/s.
    recipe.pours = [1, 2, 3, 4, 5, 6].map(
        (n) => new Pour(n, 48, 93, 30, AGITATION.ALL_OFF, POUR_PATTERN.CENTERED, 20)
    );
    return recipe;
}

describe("connecting to a machine", () => {
    it("handshakes immediately, because the machine stops listening after 200 ms", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});

        await machine.connect("AA:BB");

        // The handshake must be the very first thing written. Anything ahead of
        // it in the queue spends the window we are inside.
        expect(transport.sent[0]).toBe(8100);
    });

    describe("active brew phases", () => {
        it.each([
            "waking", "sending", "readyToStart", "armed", "pressPlay",
            "grinding", "pouring", "bypass", "settling"
        ] as const)("treats %s as active", (name) => {
            expect(isActiveBrewPhase(namedPhase(name))).toBe(true);
        });

        it.each([
            "idle", "done", "cancelled", "failed", "lostContact"
        ] as const)("treats %s as inactive", (name) => {
            expect(isActiveBrewPhase(namedPhase(name))).toBe(false);
        });
    });

    it("asks the machine what it is", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");

        transport.emit(machineInfoFrame());

        expect(machine.info).toMatchObject({
            serial: "J15ABC123456",
            firmware: "V12.0D.500",
            mode: "PRO",
            waterEnough: true,
            grindSize: 62
        });
    });

    it("tracks the machine's state as it reports it", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");

        transport.emit(status(0x01));
        expect(machine.state).toBe(0x01);

        transport.emit(status(0x1F));
        expect(machine.state).toBe(0x1F);
    });

    it("says the link is taken rather than blaming the machine", async () => {
        // The machine permits one link at a time and gives no protocol-level
        // rejection when it is taken — it simply ignores you. The most likely
        // cause by far is the official app, and the copy should say so rather
        // than implying the hardware is broken.
        const transport = new FakeTransport();
        transport.refuseConnection = true;
        const machine = new Machine(transport, {frameGapMs: 0});

        await expect(machine.connect("AA:BB")).rejects.toThrow(/another app|in use/i);
    });

    it("forgets everything it knew when the link drops", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");
        transport.emit(machineInfoFrame());
        expect(machine.info).not.toBeNull();

        transport.drop();

        expect(machine.isConnected()).toBe(false);
        expect(machine.info).toBeNull();
    });
});

/** A balanced, card-legal recipe: 18 g at 1:16 is 288 ml over two pours. */
function brewable(volumes = [144, 144]): Recipe {
    const recipe = new Recipe();
    recipe.dosage = 18;
    recipe.ratio = 16;
    recipe.grindSize = 60;
    recipe.grindRPM = 90;
    recipe.grinder = true;
    recipe.pours = volumes.map((volume, index) => new Pour(
        index + 1, volume, 93, 30, AGITATION.ALL_OFF, POUR_PATTERN.CENTERED, 0
    ));
    return recipe;
}

/**
 * The frames of the brew itself.
 *
 * Every brew now opens by asking the machine how it is doing, because the
 * water level goes stale. That question is not part of the sequence these
 * tests are about, so it is filtered out rather than written into each one.
 */
const brewFrames = (transport: FakeTransport): number[] =>
    transport.sent.filter((code) => code !== 40521);

/** A machine that is connected, idle and has water. */
async function readyMachine() {
    const transport = new FakeTransport();
    const machine = new Machine(transport, {frameGapMs: 0});
    await machine.connect("AA:BB");
    transport.emit(machineInfoFrame());
    transport.emit(status(0x01));
    transport.written = [];
    return {transport, machine};
}

describe("connecting", () => {
    it("passes on what the radio said, instead of blaming the machine", async () => {
        // Every failure used to be reported as "the machine is already in use
        // by another app". That guess is reasonable for a silent refusal --
        // the machine permits one link and ignores a second rather than
        // rejecting it -- but it is false for a radio that is switched off,
        // and it sends the user to the machine to fix something on the phone.
        const transport = new FakeTransport();
        transport.failConnect = new RadioUnavailableError("Bluetooth is switched off.");
        const machine = new Machine(transport, {frameGapMs: 0});

        await expect(machine.connect("AA:BB")).rejects.toThrow("Bluetooth is switched off.");
    });

    it("says so when the opening handshake never reached the machine", async () => {
        // Seen on hardware: the app said "Connected", the machine did not
        // beep, no vitals ever arrived, and the connection log said nothing at
        // all. A handshake whose write fails left the link up and useless with
        // no account of why -- and the handshake is the one frame that has to
        // land, because the machine ignores everything that follows it.
        const transport = new FakeTransport();
        transport.failNextWrite = "radio not ready";
        const machine = new Machine(transport, {frameGapMs: 0});

        await machine.connect("AA:BB").catch(() => {});

        expect(machine.linkHistory.map((e) => e.text).join(" "))
            .toMatch(/handshake.*radio not ready/i);
    });

    it("repeats a refusal that came with an explanation", async () => {
        // The guess below is for silence. When the radio has actually said
        // what went wrong, replacing that with a guess throws away the only
        // true thing anyone knows about the failure.
        const transport = new FakeTransport();
        transport.failConnect = new Error("Connection was cancelled by the peripheral.");
        const machine = new Machine(transport, {frameGapMs: 0});

        await expect(machine.connect("AA:BB")).rejects
            .toThrow("Connection was cancelled by the peripheral.");
    });

    it("treats a failure with no message at all as silence", async () => {
        // What the phone actually produced: an error whose `message` was not a
        // string, which the log dutifully rendered as the word "undefined".
        const transport = new FakeTransport();
        transport.failConnect = {} as Error;
        const machine = new Machine(transport, {frameGapMs: 0});

        await expect(machine.connect("AA:BB")).rejects.toThrow(/already in use/i);
        expect(machine.linkHistory.map((e) => e.text).join(" "))
            .toContain("refused — no reason given");
    });

    it("still guesses at the machine when the failure says nothing", async () => {
        const transport = new FakeTransport();
        transport.failConnect = new Error("");
        const machine = new Machine(transport, {frameGapMs: 0});

        await expect(machine.connect("AA:BB")).rejects.toThrow(/already in use/i);
    });
});

describe("a machine that will not say how it is doing", () => {
    it("takes the vitals that follow the handshake as the answer", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0, infoWaitMs: 200});
        await machine.connect("AA:BB");
        transport.infoReply = null;
        transport.written = [];

        const realWrite = transport.write.bind(transport);
        transport.write = async (frame: Uint8Array) => {
            await realWrite(frame);
            if ((frame[3] | (frame[4] << 8)) === 8100) {
                setTimeout(() => transport.emit(machineInfoFrame()), 10);
            }
        };

        expect(await machine.askHowItIsDoing()).toBe(true);
        expect(transport.sent).toEqual([8100]);
    });

    it("never sends a bare 40521, and asks once, when the machine stays quiet", async () => {
        // V12.0D.500 ignores a 40521 request on its own, even seconds into a
        // fresh session (owner log, 2026-10-19). The vitals follow an 8100.
        const transport = new FakeTransport();
        transport.infoReply = null;
        const machine = new Machine(transport, {frameGapMs: 0, infoWaitMs: 5});
        await machine.connect("AA:BB");
        transport.written = [];

        expect(await machine.askHowItIsDoing()).toBe(false);
        expect(transport.sent).toEqual([8100]);
    });

    it("asks once by itself at BREW, rather than handing the user a refusal", async () => {
        const transport = new FakeTransport();
        transport.infoReply = null; // silent through the connect
        const machine = new Machine(transport, {frameGapMs: 0, infoWaitMs: 5});
        await machine.connect("AA:BB");
        transport.emit(status(0x01));
        transport.infoReply = machineInfoFrame();
        transport.written = [];

        await machine.brew(brewable());

        expect(machine.info).not.toBeNull();
        expect(transport.sent).toEqual([8100, 8102, 8104, 8001, 8002]);
    });

    it("gives up in the end, and says why", async () => {
        // Not infinite. A machine that is switched off is silent too, and a
        // brew screen that retries for ever never tells anyone that.
        const transport = new FakeTransport();
        transport.infoReply = null;
        const machine = new Machine(transport, {frameGapMs: 0, infoWaitMs: 5});
        await machine.connect("AA:BB");
        transport.emit(status(0x01));

        await expect(machine.brew(brewable())).rejects.toThrow(/how it is doing/i);
        expect(machine.phase).toMatchObject({name: "failed", reason: "blocked"});
    });
});

describe("brewing", () => {
    it("refuses to send while the machine is busy", async () => {
        const {transport, machine} = await readyMachine();
        transport.emit(status(0x10)); // brewing

        await expect(machine.brew(brewable())).rejects.toThrow(/busy|already brewing/i);
        expect(brewFrames(transport)).toEqual([]);
    });

    it("does not leave the screen saying everything is fine", async () => {
        // Seen on hardware: the machine beeped, the recipe never went, and the
        // brew screen sat on "Ready when you are." with nothing to press. A
        // refusal that happens before the first frame used to throw without
        // touching the phase, so the one place the user is looking never heard
        // that anything had gone wrong.
        const {transport, machine} = await readyMachine();
        transport.emit(status(0x10)); // brewing

        await machine.brew(brewable()).catch(() => {});

        expect(machine.phase.name).toBe("failed");
        expect(machine.phase).toMatchObject({detail: expect.stringMatching(/busy/i)});
    });

    it("refuses to send when the tank is low", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        // On the reply too, not only emitted once: the brew asks again, so a
        // machine still answering "tank fine" would overwrite this.
        transport.infoReply = machineInfoFrame({waterEnough: 0});
        await machine.connect("AA:BB");
        transport.emit(status(0x01));
        transport.written = [];

        await expect(machine.brew(brewable())).rejects.toThrow(/water/i);
        // One handshake: a cached low tank is checked again before it refuses,
        // in case it has been filled since. Nothing of the brew itself.
        expect(transport.sent).toEqual([8100]);
    });

    it("leaves a gap between the frames of a brew, because a burst is lost", async () => {
        // The reason brewing did not work on hardware at all. These are Write
        // Without Response, so nothing anywhere paces them: a single command
        // lands every time, and a burst of five is dropped. The machine then
        // says nothing, which arrives here as the acknowledgement timeout and
        // the message that the recipe was refused.
        jest.useFakeTimers();
        try {
            const transport = new FakeTransport();
            // The real gap, not the zero every other test uses.
            const machine = new Machine(transport);
            const connecting = machine.connect("AA:BB");
            // Connecting paces its own two frames now, so it needs the clock.
            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS + 10);
            await connecting;
            transport.emit(status(0x01));
            transport.written = [];

            const brewing = machine.brew(brewable());
            // Let the "how are you doing" question every brew opens with settle.
            // The link handshook a moment ago, so the brew does not again.
            await jest.advanceTimersByTimeAsync(0);
            expect(brewFrames(transport)).toEqual([8102]);

            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS);
            expect(brewFrames(transport)).toEqual([8102, 8104]);

            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS * 2);
            expect(brewFrames(transport)).toEqual([8102, 8104, 8001, 8002]);

            await brewing;
        } finally {
            jest.useRealTimers();
        }
    });

    it("abandons the rest of a brew sequence when the brew is cancelled", async () => {
        // A cancel arriving mid-sequence used to change the phase and nothing
        // else: the loop that was walking the brew frames kept walking, so the
        // stop went out and then the recipe and the commit followed it. The
        // machine would be told to go home and then told to grind.
        jest.useFakeTimers();
        try {
            const transport = new FakeTransport();
            const machine = new Machine(transport);
            const connecting = machine.connect("AA:BB");
            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS + 10);
            await connecting;
            transport.emit(status(0x01));
            transport.written = [];

            const brewing = machine.brew(brewable());
            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS);
            expect(brewFrames(transport)).toEqual([8102, 8104]);

            const cancelling = machine.cancelBrew();
            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS * 4);
            await cancelling;
            await brewing;

            // The stop and the home frame, and nothing of the recipe after them.
            expect(brewFrames(transport)).toEqual([8102, 8104, 40519, 8022]);
        } finally {
            jest.useRealTimers();
        }
    });

    /**
     * On device: a brew died during grinding for want of beans, and TRY AGAIN
     * did nothing until the warning was dismissed on the machine's own screen.
     * A machine sitting on a warning is not a machine that will take a recipe.
     */
    it("clears the machine's screen before retrying a brew that failed", async () => {
        const {transport, machine} = await readyMachine();

        await machine.brew(brewable()).catch(() => undefined);
        machine.phase = {name: "failed", reason: "noBeans"} as typeof machine.phase;
        // The machine is still showing its warning.
        transport.emit(status(0x0F));
        transport.written = [];
        transport.sent.length = 0;

        await machine.brew(brewable()).catch(() => undefined);
        // One stop, ahead of anything the new brew has to say, and the
        // machine's startable answer to it instead of an 8022.
        const frames = brewFrames(transport);
        expect(frames.filter((code) => code === 40519)).toHaveLength(1);
        expect(frames.indexOf(40519)).toBeLessThan(frames.indexOf(8102));
        expect(frames.slice(0, frames.indexOf(8102))).not.toContain(8022);
    });

    it("does not clear the screen for a brew that never reached the machine", async () => {
        const {transport, machine} = await readyMachine();

        machine.phase = {
            name: "failed", reason: "blocked", block: "notEnoughWater"
        } as typeof machine.phase;
        transport.written = [];
        transport.sent.length = 0;

        await machine.brew(brewable()).catch(() => undefined);
        expect(brewFrames(transport)).not.toContain(8022);
    });

    it("holds a cancel's 8022 until the machine says it has stopped", async () => {
        // Unpaced the two are exactly the burst that the brew sequence had to
        // be paced to survive. The machine's own startable report is the
        // pacing now, rather than a fixed gap it had no say in.
        jest.useFakeTimers();
        try {
            const transport = new FakeTransport();
            transport.cancelReply = null;
            const machine = new Machine(transport);
            const connecting = machine.connect("AA:BB");
            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS + 10);
            await connecting;
            transport.written = [];

            const cancelling = machine.cancelBrew();
            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS);
            expect(brewFrames(transport)).toEqual([40519]);

            transport.emit(status(0x41));
            await jest.advanceTimersByTimeAsync(0);
            expect(brewFrames(transport)).toEqual([40519, 8022]);
            await cancelling;
            expect(machine.phase.name).toBe("cancelled");
        } finally {
            jest.useRealTimers();
        }
    });

    it("leaves a gap between the mode switch and the brew that follows it", async () => {
        // The retry in PRO sends the mode frame and then went straight into the
        // brew's own opening handshake with no pause at all -- the one place
        // the whole sequence stopped being paced, and the first frame of a
        // sequence is the one that must not be lost.
        jest.useFakeTimers();
        try {
            const transport = new FakeTransport();
            const machine = new Machine(transport);
            const connecting = machine.connect("AA:BB");
            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS + 10);
            await connecting;
            transport.emit(status(0x01));
            transport.written = [];

            const retrying = machine.switchToProAndRetry(brewable());
            await jest.advanceTimersByTimeAsync(0);
            expect(brewFrames(transport)).toEqual([11511]);

            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS);
            expect(brewFrames(transport)).toEqual([11511, 8100]);

            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS * 4);
            await retrying;
        } finally {
            jest.useRealTimers();
        }
    });

    it("refuses a frame the negotiated link is too narrow to carry", async () => {
        // The Android case behind the swallowed MTU request. At the 23-byte
        // floor a recipe blob does not fit, and a write that is silently
        // truncated arrives as a brew that never starts and a machine that
        // says nothing. Better to fail where the reason is still legible.
        const {transport, machine} = await readyMachine();
        transport.frameBudget = 20;

        await expect(machine.brew(brewable())).rejects.toThrow(/too long|narrow|MTU/i);
    });

    it("does not log a frame as sent when the radio refused to carry it", async () => {
        // The log is the only account of what reached the machine. A line that
        // says a frame went out when the write threw turns the one instrument
        // we have into a source of false evidence.
        const {transport, machine} = await readyMachine();
        const sent: number[] = [];
        machine.onFrame((direction, _frame, decoded) => {
            if (direction === "sent") sent.push((decoded as {code?: number}).code ?? -1);
        });
        transport.failWriteOf = {code: 8022, reason: "radio busy"};

        await expect(machine.send(buildType1(8022))).rejects.toThrow("radio busy");
        expect(sent).toEqual([]);
    });

    it("refuses to send to a machine that has not said how it is doing", async () => {
        // "We never heard" is not "the tank is fine". The info frame is the
        // only report of the water level there is, so treating its absence as
        // permission is how a recipe gets committed to an empty machine.
        const transport = new FakeTransport();
        transport.infoReply = null;
        const machine = new Machine(transport, {frameGapMs: 0, infoWaitMs: 5});
        await machine.connect("AA:BB");
        transport.emit(status(0x01));
        transport.written = [];

        await expect(machine.brew(brewable())).rejects.toThrow(/has not said/i);
        // Asking again is fine — that is the app trying to answer the question
        // for itself. Sending the recipe anyway is not.
        // 8100 as well as 40521: a question can only be asked inside a session,
        // so opening one is part of asking rather than part of brewing.
        expect(transport.sent.filter((code) => code !== 40521 && code !== 8100)).toEqual([]);
    });

    it("ends the brew when the radio refuses a frame, instead of waiting for ever", async () => {
        // Leaving the phase at `sending` with no timer armed means nothing can
        // ever move it: the brew screen spins until the app is killed.
        const {transport, machine} = await readyMachine();
        const phases: string[] = [];
        machine.onPhase((phase) => phases.push(phase.name));
        transport.failWriteOf = {code: 8102, reason: "the radio is busy"};

        await expect(machine.brew(brewable())).rejects.toThrow(/radio is busy/i);

        expect(machine.phase).toMatchObject({name: "failed", reason: "rejected"});
        expect(phases).toContain("failed");
    });

    it("refuses a recipe outside the shared ratio range", async () => {
        const {transport, machine} = await readyMachine();
        const broken = brewable();
        broken.ratio = 900;

        await expect(machine.brew(broken)).rejects.toThrow();
        expect(brewFrames(transport)).toEqual([]);
    });

    it("sends the dose, cup range, recipe and commit, in that order", async () => {
        // No handshake: the link was opened with one a moment ago.
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());

        expect(brewFrames(transport)).toEqual([8102, 8104, 8001, 8002]);
    });

    it.each([1, 30, 39, 40, 80])("uploads BLE grind %s without a card offset", async (grind) => {
        const {transport, machine} = await readyMachine();
        const recipe = brewable();
        recipe.grindSize = grind;
        await machine.brew(recipe);

        expect(brewFrames(transport)).toEqual([8102, 8104, 8001, 8002]);
        expect(Array.from(encodeCoffeeBlob(recipe).slice(-2))).toEqual([grind, 160]);
        await machine.disconnect();
    });

    it.each([0, 81, NaN, Infinity, 1.5])("does not upload invalid BLE grind %s", async (grind) => {
        const {transport, machine} = await readyMachine();
        const recipe = brewable();
        recipe.grindSize = grind;
        await expect(machine.brew(recipe)).rejects.toThrow();
        expect(brewFrames(transport)).toEqual([]);
        await machine.disconnect();
    });

    it("records what it is about to send and what the machine last said", async () => {
        // #251: a machine poured the previous recipe, and no log said what had
        // been uploaded before it or what state the machine was in.
        const {transport, machine} = await readyMachine();
        const recipe = brewable();
        recipe.name = "Private name";
        await machine.brew(recipe);

        const log = machine.linkHistory.map((entry) => entry.text).join("\n");
        expect(log).toContain("uploading coffee 18 g, 144+144 ml");
        expect(log).toMatch(/machine state (unknown|0x[0-9a-f]{2} .+heard \d+ s ago)/);
        expect(log).toContain("previous upload none this session");
        expect(log).not.toContain("Private name");
        expect(brewFrames(transport)).toEqual([8102, 8104, 8001, 8002]);
    });

    it("uses the no-grind opcode for a recipe that does not grind", async () => {
        const {transport, machine} = await readyMachine();
        const recipe = brewable();
        recipe.grinder = false;
        await machine.brew(recipe);

        expect(brewFrames(transport)).toContain(8004);
        expect(brewFrames(transport)).not.toContain(8001);
    });

    it("uses the tea commands for a tea recipe", async () => {
        const {transport, machine} = await readyMachine();
        const tea = brewable([80]);
        tea.cupType = CUP_TYPE.TEA;
        tea.dosage = 5;
        tea.grinder = false;
        tea.pours[0].pauseTime = 60;
        await machine.brew(tea);

        expect(brewFrames(transport)).toEqual([8102, 4513, 4512]);
    });

    it("walks the happy path to ENJOY", async () => {
        const {transport, machine} = await readyMachine();
        const phases: string[] = [];
        machine.onPhase((phase) => phases.push(phase.name));

        await machine.brew(brewable());

        transport.emit(status(0x1D));      // loading
        transport.emit(status(0x1F));      // armed
        transport.emit(status(0x22));      // starting
        transport.emit(event(40507));      // grinder stop
        transport.emit(event(40510));      // pour 1
        transport.emit(event(40511));      // brewer stop
        transport.emit(event(40512));      // enjoy
        transport.emit(event(40513));      // enjoy 2

        expect(phases).toContain("armed");
        expect(phases).toContain("grinding");
        expect(phases).toContain("pouring");
        // Water stops at BREWER_STOP, but the brew is not over until the first
        // ENJOY: the drawdown in between is kept rather than discarded.
        expect(phases).toContain("settling");
        expect(phases.at(-1)).toBe("done");
    });

    it("ends a brew that walks back to the loaded state", async () => {
        // #199: a tank two grams short of the last stage. The machine sent no
        // fault, it simply went back to its loaded screen, and the app read
        // that literally and showed "Recipe loaded." over a brew 423 ml in,
        // with CANCEL the only control. Nothing terminal was ever reached, so
        // no record was written and the brew vanished.
        const {transport, machine} = await readyMachine();
        const phases: BrewPhase[] = [];
        machine.onPhase((phase) => phases.push(phase));

        await machine.brew(brewable());
        transport.emit(status(0x1F));      // armed
        transport.emit(status(0x22));      // starting
        transport.emit(event(40507));      // grinder stop
        transport.emit(event(40510));      // pour 1
        transport.emit(status(0x1F));      // armed again, mid-pour

        const last = phases.at(-1);
        expect(last?.name).toBe("failed");
        expect(last?.name === "failed" && last.reason).toBe("stopped");
    });

    it("does not call a pause an ending", async () => {
        // A pause reports the same ARMED code a loaded recipe does, so the
        // state alone cannot tell them apart. Nothing in the app sends a pause
        // yet, but the machine console can, and without this a console pause
        // would record a failed brew and ignore the resume that followed.
        const {transport, machine} = await readyMachine();
        const phases: string[] = [];
        machine.onPhase((phase) => phases.push(phase.name));

        await machine.brew(brewable());
        transport.emit(status(0x1F));      // armed
        transport.emit(status(0x22));      // starting
        transport.emit(event(40507));      // grinder stop
        transport.emit(event(40510));      // pour 1
        await machine.send(buildType1(PAUSE_COMMAND));
        transport.emit(status(0x1F));      // armed, because it is paused

        expect(phases).not.toContain("failed");
    });

    it("ends a brew stopped after a pause was resumed", async () => {
        // The flag is not a one-way latch: once the resume has gone out the
        // machine is running again, and the next walk backwards is an ending
        // like any other.
        const {transport, machine} = await readyMachine();
        const phases: BrewPhase[] = [];
        machine.onPhase((phase) => phases.push(phase));

        await machine.brew(brewable());
        transport.emit(status(0x1F));
        transport.emit(status(0x22));
        transport.emit(event(40507));
        transport.emit(event(40510));
        await machine.send(buildType1(PAUSE_COMMAND));
        await machine.send(buildType1(RESUME_COMMAND));
        transport.emit(event(40510));      // pouring again
        transport.emit(status(0x1F));

        expect(phases.at(-1)?.name).toBe("failed");
    });

    it("does not call a repeat of the loaded state an ending", async () => {
        // The guard is about the brew having *started*. Before it does, the
        // machine reports its loaded state more than once, and reading the
        // second one as a stop would kill every brew on the pad.
        const {transport, machine} = await readyMachine();
        const phases: string[] = [];
        machine.onPhase((phase) => phases.push(phase.name));

        await machine.brew(brewable());
        transport.emit(status(0x1D));      // loading
        transport.emit(status(0x1F));      // armed
        transport.emit(status(0x1F));      // armed again

        expect(phases).not.toContain("failed");
        expect(phases.at(-1)).toBe("armed");
    });

    it("enters settling on BREWER_STOP, not done", async () => {
        // The core of the settling change (and the descendant of the step-1
        // gate). BREWER_STOP is the earliest of the three end events; ending
        // the brew here threw away the drawdown, so it now enters the
        // non-terminal settling phase instead. Reverting it to `done` fails
        // this. `.name` is pinned to the literal so a rename cannot hide it.
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());
        transport.emit(status(0x22));      // starting
        transport.emit(event(40507));      // grinder stop -> pouring
        transport.emit(event(40511));      // brewer stop

        expect(machine.phase.name).toBe("settling");
    });

    it("ends the brew on the first ENJOY when BREWER_STOP was missed", async () => {
        // ENJOY (40512) is the first "coffee is ready" beep and is the point
        // where the live screen should reveal the summary, even if the earlier
        // BREWER_STOP notification was dropped.
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());
        transport.emit(status(0x22));
        transport.emit(event(40507));      // grinder stop -> pouring
        transport.emit(event(40512));      // enjoy, with no brewer stop before it

        expect(machine.phase.name).toBe("done");
    });

    it("ends settling on the first ENJOY", async () => {
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());
        transport.emit(status(0x22));
        transport.emit(event(40507));      // grinder stop -> pouring
        transport.emit(event(40511));      // brewer stop -> settling
        transport.emit(event(40512));      // first enjoy -> done

        expect(machine.phase.name).toBe("done");
    });

    it("uses ENJOY_2 as a fallback when the first ENJOY is missed", async () => {
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());
        transport.emit(status(0x22));
        transport.emit(event(40507));      // grinder stop -> pouring
        transport.emit(event(40511));      // brewer stop -> settling
        transport.emit(event(40513));      // enjoy 2 -> done

        expect(machine.phase.name).toBe("done");
    });

    it("promotes a stranded settling to done after the cap, so a dropped ENJOY cannot hang the run", async () => {
        // `settling` is non-terminal and ENJOY normally reaches `done`.
        // Losing that one notification would leave the run stuck — CANCEL on
        // screen, the next brew refused as busy. The watchdog is the backstop.
        jest.useFakeTimers();
        try {
            const transport = new FakeTransport();
            const machine = new Machine(transport, {frameGapMs: 0, settleCapMs: 90_000});
            await machine.connect("AA:BB");
            transport.emit(machineInfoFrame());
            transport.emit(status(0x01));
            await machine.brew(brewable());
            transport.emit(status(0x22));
            transport.emit(event(40507));  // grinder stop -> pouring
            transport.emit(event(40511));  // brewer stop -> settling; ENJOY never comes

            expect(machine.phase.name).toBe("settling");
            // Just short of the 90 000 ms cap (pinned to the literal): still stuck.
            jest.advanceTimersByTime(89_999);
            expect(machine.phase.name).toBe("settling");
            jest.advanceTimersByTime(1);
            expect(machine.phase.name).toBe("done");
        } finally {
            jest.useRealTimers();
        }
    });

    it("does not end a slow drawdown that the machine is still narrating", async () => {
        // 2026-09-10: a drawdown that took over two minutes. The machine
        // reported the cup filling the whole way and stopped its own timer,
        // correctly, long after the app had declared the brew finished. The cap
        // counts silence, so a machine that is still talking is still brewing.
        jest.useFakeTimers();
        try {
            const transport = new FakeTransport();
            const machine = new Machine(transport, {frameGapMs: 0, settleCapMs: 90_000});
            await machine.connect("AA:BB");
            transport.emit(machineInfoFrame());
            transport.emit(status(0x01));
            await machine.brew(brewable());
            transport.emit(status(0x22));
            transport.emit(event(40507));
            transport.emit(event(40511));  // settling

            // Three minutes of drawdown, with the machine reporting throughout.
            for (let i = 0; i < 6; i += 1) {
                jest.advanceTimersByTime(30_000);
                transport.emit(status(0x23));
                expect(machine.phase.name).toBe("settling");
            }
            // Its own end signal, whenever it comes, is what finishes the brew.
            transport.emit(event(40513));
            expect(machine.phase.name).toBe("done");
        } finally {
            jest.useRealTimers();
        }
    });

    it("still gives up on a machine that goes quiet mid-drawdown", async () => {
        jest.useFakeTimers();
        try {
            const transport = new FakeTransport();
            const machine = new Machine(transport, {frameGapMs: 0, settleCapMs: 90_000});
            await machine.connect("AA:BB");
            transport.emit(machineInfoFrame());
            transport.emit(status(0x01));
            await machine.brew(brewable());
            transport.emit(status(0x22));
            transport.emit(event(40507));
            transport.emit(event(40511));  // settling

            jest.advanceTimersByTime(60_000);
            transport.emit(status(0x23));   // one last word, then silence
            jest.advanceTimersByTime(89_999);
            expect(machine.phase.name).toBe("settling");
            jest.advanceTimersByTime(1);
            expect(machine.phase.name).toBe("done");
        } finally {
            jest.useRealTimers();
        }
    });

    it("caps a machine that chatters without ever finishing", async () => {
        // The re-arm must not become its own hang: a cup that never stops
        // weeping would otherwise push the backstop out forever.
        jest.useFakeTimers();
        try {
            const transport = new FakeTransport();
            const machine = new Machine(transport, {frameGapMs: 0, settleCapMs: 90_000});
            await machine.connect("AA:BB");
            transport.emit(machineInfoFrame());
            transport.emit(status(0x01));
            await machine.brew(brewable());
            transport.emit(status(0x22));
            transport.emit(event(40507));
            transport.emit(event(40511));  // settling

            // Ten minutes of chatter, a frame every ten seconds.
            for (let i = 0; i < 60; i += 1) {
                jest.advanceTimersByTime(10_000);
                transport.emit(status(0x23));
            }
            jest.advanceTimersByTime(1);
            expect(machine.phase.name).toBe("done");
        } finally {
            jest.useRealTimers();
        }
    });

    it("does not let the settling watchdog fire into a later state after the link drops", async () => {
        // The watchdog must be torn down with the link, or a promotion to
        // `done` would land on whatever the machine is doing next time.
        jest.useFakeTimers();
        try {
            const transport = new FakeTransport();
            const machine = new Machine(transport, {frameGapMs: 0, settleCapMs: 90_000});
            await machine.connect("AA:BB");
            transport.emit(machineInfoFrame());
            transport.emit(status(0x01));
            await machine.brew(brewable());
            transport.emit(status(0x22));
            transport.emit(event(40507));  // pouring
            transport.emit(event(40511));  // settling
            transport.drop();              // link lost mid-settle

            expect(machine.phase.name).toBe("outOfContact");
            jest.advanceTimersByTime(90_000);
            // The watchdog did not fire: the app is still looking, not done.
            expect(machine.phase.name).toBe("outOfContact");
            await machine.disconnect();
        } finally {
            jest.useRealTimers();
        }
    });

    it("counts the pours off the machine's own index", async () => {
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable([100, 100, 88]));

        transport.emit(status(0x22));
        transport.emit(event(40507));
        transport.emit(Uint8ArrayPourEvent(1));

        expect(machine.phase).toMatchObject({name: "pouring", pour: 2, pours: 3});
    });

    it("asks for the button rather than sending 40518", async () => {
        // The single most dangerous unknown in the protocol: one source watched
        // 40518 move the state backwards, another verified it aborts a running
        // brew, a third calls it PAUSE. The fallback costs the user one press
        // of a button they are standing in front of.
        //
        // Auto-start off is the path this prompt exists for: the recipe is on
        // the machine and the only thing that can start it is a person.
        const {transport, machine} = await readyMachine();
        machine.setAutoStart(false);
        await machine.brew(brewable());
        transport.written = [];

        transport.emit(status(0x1E)); // awaiting_confirm

        expect(machine.phase.name).toBe("pressPlay");
        expect(brewFrames(transport)).not.toContain(40518);
    });

    it("does not ask for the machine's button once the app has committed", async () => {
        // 0x1E is a waypoint on this firmware, not a request for a human:
        // commit auto-proceeds straight to grinding, and hardware notes record
        // it usually being skipped altogether. Telling the user to press a
        // button they have already pressed is how it read on the device.
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable()); // auto-start on by default
        const before = machine.phase.name;

        transport.emit(status(0x1E));

        expect(machine.phase.name).toBe(before);
        expect(machine.phase.name).not.toBe("pressPlay");
    });

    it("goes on to grinding from the waypoint", async () => {
        // Not a driver of the fix -- STARTING sets `grinding` unconditionally,
        // so this passes with or without the guard. It is here against the
        // *wrong* fix: hoisting the check to the top of `onState` rather than
        // into the one case would swallow every state after a commit, and this
        // is what notices.
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());

        transport.emit(status(0x1E));
        transport.emit(status(0x22)); // the state the file's other tests use
                                      // to reach grinding

        expect(machine.phase.name).toBe("grinding");
    });

    it("asks again for a brew held back after one that was committed", async () => {
        // That the prompt comes back for the next brew, whatever the last one
        // did. Note this does not pin the resets themselves: the assignment at
        // the end of the burst re-decides the flag for every upload, so it
        // would pass with both of them deleted. The upload window is what
        // needs them, and the test below is what covers it.
        //
        // The brew is ended with `cancelBrew`, which is how the rest of this
        // file ends one. A state frame will not do it: `onState` returns early
        // unless a brew is running, and the idle state 0x01 falls through its
        // switch, so emitting it changes nothing at all.
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());
        await machine.cancelBrew();

        machine.setAutoStart(false);
        await machine.brew(brewable());
        transport.emit(status(0x1E));

        expect(machine.phase.name).toBe("pressPlay");
    });

    it("does not carry a committed brew's silence into the next upload", async () => {
        // The window the two `committed = false` resets exist for. The machine
        // goes on reporting state while the next recipe is going out, and the
        // burst is paced, so 0x1E can arrive mid-upload. With the flag left
        // over from the brew before, the prompt for a recipe nobody has
        // started would be swallowed.
        //
        // This pins the pair, not either one: they are the same guard written
        // twice, mirroring how `pendingCommit` is cleared in both places, and
        // removing either alone is covered by the other.
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());
        await machine.cancelBrew();

        const seen: string[] = [];
        machine.onPhase((phase) => seen.push(phase.name));

        machine.setAutoStart(false);
        const realWrite = transport.write.bind(transport);
        let fired = false;
        transport.write = async (frame: Uint8Array) => {
            await realWrite(frame);
            // Skip 40521, the "how are you doing" ask `brew()` opens with:
            // firing on it would set the machine's tracked state to 0x1E
            // before `brewBlock` has even run, which the precondition check
            // reads as a machine that is busy rather than as a mid-upload
            // status frame.
            const code = frame[3] | (frame[4] << 8);
            if (fired || code === 40521) return;
            fired = true;
            transport.emit(status(0x1E));
        };

        await machine.brew(brewable());

        expect(seen).toContain("pressPlay");
    });

    it("does not give up during the twenty seconds the machine grinds in silence", async () => {
        // After commit the machine emits no status frames at all while it
        // grinds. A timeout here reports a failure that did not happen.
        jest.useFakeTimers();
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());
        transport.emit(status(0x22));

        jest.advanceTimersByTime(40_000);

        expect(machine.phase.name).toBe("grinding");
        jest.useRealTimers();
    });

    it("ends on a terminal error with its own name", async () => {
        for (const [code, name] of [
            [8203, "gearPosition"],
            [8204, "doseMismatch"],
            [40517, "idling"]
        ] as [number, string][]) {
            const {transport, machine} = await readyMachine();
            await machine.brew(brewable());

            transport.emit(event(code));

            expect(machine.phase).toMatchObject({name: "failed", reason: name});
        }
    });

    it("ends on no beans", async () => {
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());

        transport.emit(status(0x0F));

        expect(machine.phase).toMatchObject({name: "failed", reason: "noBeans"});
    });

    it("ignores a NO_WATER status while pouring, because the status channel reports a level, not a fault", async () => {
        // The field bug this guards: mid-pour of the first stage a transient
        // 0x0C level reading ended a brew the machine went on to complete
        // perfectly, no beep and no on-machine warning. 0x0C on the 0x57 status
        // channel is a level dipping under the float sensor as the pump draws,
        // not a fault. Its neighbour, event 40522, is only a warning too.
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());
        transport.emit(status(0x22));      // starting -> grinding
        transport.emit(event(40507));      // grinder stop -> pouring

        transport.emit(status(0x0C));      // NO_WATER *state* mid-pour

        expect(machine.phase.name).toBe("pouring");
    });

    it("ignores a NO_WATER status while settling, because the pour is over and the record all but complete", async () => {
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());
        transport.emit(status(0x22));      // starting -> grinding
        transport.emit(event(40507));      // grinder stop -> pouring
        transport.emit(event(40511));      // brewer stop -> settling

        transport.emit(status(0x0C));      // NO_WATER *state* while settling

        expect(machine.phase.name).toBe("settling");
    });

    it("carries on through a water-low event mid-pour, because 40522 is a level warning", async () => {
        // The capture that settles it (console log, 2026-09-09): 40522 arrived
        // with value 0 eleven seconds into the first pour, and the machine then
        // poured all three stages and finished — BREWER_STOP, ENJOY, COMPLETE,
        // no beep, no warning on the machine. It had been read as the machine's
        // own declaration of an empty tank, and it ended two good brews.
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());
        transport.emit(status(0x22));      // starting -> grinding
        transport.emit(event(40507));      // grinder stop -> pouring

        transport.emit(event(40522));      // water-low warning mid-pour

        expect(machine.phase.name).toBe("pouring");
    });

    it("still fails on a NO_WATER status while grinding, so the fix is not over-broad", async () => {
        // Grinding is not pouring or settling: no water is running, so a
        // NO_WATER state here keeps its original fatal handling.
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());
        transport.emit(status(0x22));      // starting -> grinding

        transport.emit(status(0x0C));      // NO_WATER *state* while grinding

        expect(machine.phase).toMatchObject({name: "failed", reason: "noWater"});
    });

    it("cancels by asking the machine to stop and then to go home", async () => {
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());
        transport.emit(status(0x22));
        transport.written = [];

        await machine.cancelBrew();

        expect(brewFrames(transport)).toEqual([40519, 8022]);
        expect(machine.phase.name).toBe("cancelled");
    });

    it("says the machine is still brewing when the link drops, not that it failed", async () => {
        // The machine executes a committed recipe by itself. Losing Bluetooth
        // is assumed not to abort it — item 8 on the hardware checklist. Until
        // that is checked, claiming a failure would be the more damaging guess.
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());
        transport.emit(status(0x22));

        transport.drop();

        expect(machine.phase.name).toBe("outOfContact");
        machine.stopWaiting();
        expect(machine.phase.name).toBe("lostContact");
    });

    it("does not gate on the mode, because the official app does not either", async () => {
        // Only slot writes are known to need PRO. Refusing to try would be
        // inventing a restriction from a fact about a different feature.
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");
        transport.emit(machineInfoFrame({mode: "91327856"})); // EASY
        transport.emit(status(0x01));
        transport.written = [];

        await machine.brew(brewable());

        expect(brewFrames(transport)).toEqual([8102, 8104, 8001, 8002]);
    });

    it("offers a mode switch only when a send goes nowhere on an EASY machine", async () => {
        jest.useFakeTimers();
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        // On the reply too: the brew asks again, and a machine still answering
        // with the default mode would overwrite this.
        transport.infoReply = machineInfoFrame({mode: "91327856"});
        await machine.connect("AA:BB");
        transport.emit(status(0x01));
        transport.written = [];

        await machine.brew(brewable());
        // No 0x1D, no 0x1F: the machine simply never answered.
        jest.advanceTimersByTime(RECIPE_ACK_MS + 100);

        expect(machine.phase).toMatchObject({name: "failed", reason: "rejected"});
        expect(machine.canOfferProMode()).toBe(true);
        // Never switched behind the user's back.
        expect(brewFrames(transport)).not.toContain(11511);
        jest.useRealTimers();
    });

    it("does not offer a mode switch to a machine already in PRO", async () => {
        jest.useFakeTimers();
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());
        jest.advanceTimersByTime(RECIPE_ACK_MS + 100);

        expect(machine.phase).toMatchObject({name: "failed", reason: "rejected"});
        expect(machine.canOfferProMode()).toBe(false);
        void transport;
        jest.useRealTimers();
    });

    it("switches to PRO and retries once when asked to", async () => {
        jest.useFakeTimers();
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");
        transport.emit(machineInfoFrame({mode: "91327856"}));
        transport.emit(status(0x01));
        transport.written = [];
        await machine.brew(brewable());
        jest.advanceTimersByTime(RECIPE_ACK_MS + 100);
        transport.written = [];

        jest.useRealTimers();
        await machine.switchToProAndRetry(brewable());

        // The mode switch, then the whole send again.
        expect(brewFrames(transport)).toEqual([11511, 8100, 8102, 8104, 8001, 8002]);
    });
});

describe("waiting for the user to start the brew", () => {
    it.each([false, true])("keeps tracking the captured grinder positioning before start (auto-start %s)", async (autoStart) => {
        jest.useFakeTimers();
        try {
            const {machine, transport} = await readyMachine();
            machine.setAutoStart(autoStart);
            const recipe = brewable([85, 10, 10, 10, 10, 10, 103, 104]);
            recipe.ratio = 19;
            recipe.grindSize = 40;
            const onRecord = jest.fn();
            const recorder = new BrewRecorder({machine, recipe, onRecord});
            recorder.start();
            await machine.brew(recipe);
            if (!autoStart) await machine.startBrew();
            transport.emit(event(8002));
            transport.emit(event(40502));
            transport.emit(status(0x1E));

            // Field log: start at 14:39:36.093, gear 109 at 36.577,
            // gear 71 at 44.384, STARTING at 45.172.
            jest.advanceTimersByTime(484);
            transport.emit(event(40505, 109));
            for (let gear = 108; gear >= 71; gear--) {
                jest.advanceTimersByTime(206);
                transport.emit(event(40505, gear));
            }
            jest.advanceTimersByTime(767);
            expect(machine.phase.name).toBe("sending");
            transport.emit(status(0x22));
            expect(machine.phase.name).toBe("grinding");
            jest.advanceTimersByTime(RECIPE_ACK_MS + 1);
            expect(machine.phase.name).toBe("grinding");
            transport.emit(event(40507));
            let water = 0;
            for (let index = 0; index < 8; index++) {
                transport.emit(Uint8ArrayPourEvent(index));
                expect(machine.phase).toMatchObject({name: "pouring", pour: index + 1, pours: 8});
                jest.advanceTimersByTime(250);
                water += recipe.pours[index].volume;
                transport.emit(notification(0x4B, 0x9E, float32(water * 1000)));
            }
            transport.emit(event(40511));
            expect(machine.phase.name).toBe("settling");
            transport.emit(event(40512));
            expect(machine.phase.name).toBe("done");
            expect(onRecord).toHaveBeenCalledTimes(1);
            expect(onRecord.mock.calls[0][0]).toMatchObject({outcome: "done", pours: 8});
            expect(onRecord.mock.calls[0][1].map((sample: {pour: number}) => sample.pour))
                .toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
            recorder.stop();
        } finally {
            jest.useRealTimers();
        }
    });

    it("still times out if positioning stops progressing", async () => {
        jest.useFakeTimers();
        try {
            const {machine, transport} = await readyMachine();
            await machine.brew(brewable());
            jest.advanceTimersByTime(RECIPE_ACK_MS - 1);
            transport.emit(event(40505, 109));
            jest.advanceTimersByTime(RECIPE_ACK_MS - 1);
            expect(machine.phase.name).toBe("sending");
            transport.emit(event(40505, 109));
            jest.advanceTimersByTime(2);
            expect(machine.phase).toMatchObject({name: "failed", reason: "rejected"});
        } finally {
            jest.useRealTimers();
        }
    });

    it.each([event(40505), event(8100), notification(0x4B, 0x9E, float32(0))]
        .map((frame) => ({frame})))(
        "does not extend the start timeout for missing gear values or unrelated telemetry (%#)",
        async ({frame}) => {
            jest.useFakeTimers();
            try {
                const {machine, transport} = await readyMachine();
                await machine.brew(brewable());
                jest.advanceTimersByTime(RECIPE_ACK_MS - 1);
                transport.emit(frame);
                jest.advanceTimersByTime(2);
                expect(machine.phase).toMatchObject({name: "failed", reason: "rejected"});
                transport.emit(event(40505, 108));
                expect(machine.phase).toMatchObject({name: "failed", reason: "rejected"});
            } finally {
                jest.useRealTimers();
            }
        }
    );

    it("uploads the recipe but holds the commit back", async () => {
        const {transport, machine} = await readyMachine();
        machine.setAutoStart(false);

        await machine.brew(brewable());

        // Everything but the one frame that sets a burr spinning.
        expect(brewFrames(transport)).toEqual([8102, 8104, 8001]);
        expect(machine.phase.name).toBe("readyToStart");
    });

    it("commits when the user says so", async () => {
        const {transport, machine} = await readyMachine();
        machine.setAutoStart(false);
        await machine.brew(brewable());
        transport.written = [];

        await machine.startBrew();

        expect(brewFrames(transport)).toEqual([8002]);
        expect(machine.phase.name).toBe("sending");
    });

    it("holds the tea commit back too", async () => {
        const {transport, machine} = await readyMachine();
        machine.setAutoStart(false);
        const tea = brewable([80]);
        tea.cupType = CUP_TYPE.TEA;
        tea.dosage = 5;
        tea.grinder = false;
        tea.pours[0].pauseTime = 60;

        await machine.brew(tea);
        expect(brewFrames(transport)).toEqual([8102, 4513]);

        transport.written = [];
        await machine.startBrew();
        expect(brewFrames(transport)).toEqual([4512]);
    });

    it("keeps the start button up while the machine reports the recipe loaded", async () => {
        // The machine acknowledges the upload by moving to loading and then
        // armed. Letting that overwrite the phase would replace the only
        // control that can start the brew with a progress line that never
        // moves, and the recipe would sit there for ever.
        const {machine, transport} = await readyMachine();
        machine.setAutoStart(false);
        await machine.brew(brewable());

        transport.emit(status(0x1D));
        transport.emit(status(0x1F));

        expect(machine.phase.name).toBe("readyToStart");
    });

    it("still reports a machine that cannot brew while it waits to be started", async () => {
        const {machine, transport} = await readyMachine();
        machine.setAutoStart(false);
        await machine.brew(brewable());

        transport.emit(status(0x0F)); // no beans

        expect(machine.phase).toMatchObject({name: "failed", reason: "noBeans"});
    });

    it("refuses to start a brew that was never uploaded", async () => {
        const {machine} = await readyMachine();

        await expect(machine.startBrew()).rejects.toThrow(/no recipe/i);
    });

    it("does not leave the old commit lying around after a cancel", async () => {
        // Otherwise START on a later screen would commit the recipe the user
        // has already stopped.
        const {machine, transport} = await readyMachine();
        machine.setAutoStart(false);
        await machine.brew(brewable());

        await machine.cancelBrew();
        transport.written = [];

        await expect(machine.startBrew()).rejects.toThrow(/no recipe/i);
    });
});

describe("a notification carrying more than one frame", () => {
    /**
     * A status frame packed behind a weight frame. Captured shape, real values:
     * the machine does this under load, and until it was noticed the second
     * frame was thrown away — which for a status frame means the brew screen
     * never learns the recipe arrived.
     */
    function packed(...frames: number[][]): number[] {
        return frames.flat();
    }

    it("acts on the frame behind the first one", async () => {
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());

        // Weight first, so the status frame is the one that would have been
        // dropped.
        transport.emit(packed(notification(0x4B, 0x9E, [0, 0, 0, 0]), status(0x22)));

        expect(machine.state).toBe(0x22);
        expect(machine.phase.name).toBe("grinding");
    });

    it("logs one line per frame, not one per packet", async () => {
        const {transport, machine} = await readyMachine();
        const logged: string[] = [];
        machine.onFrame((direction, frame, parsed) => {
            if (direction === "received") logged.push(`${parsed.kind}:${frame.length}`);
        });

        const weight = notification(0x4B, 0x9E, [0, 0, 0, 0]);
        const state = status(0x22);
        transport.emit(packed(weight, state));

        expect(logged).toEqual([
            `waterWeight:${weight.length}`, `status:${state.length}`
        ]);
    });
});

describe("the record of what the link did", () => {
    // The console's frame log is component state, filled from `onFrame` once
    // the screen is open. It therefore holds nothing about the thing hardest to
    // diagnose — a connection that never came up — because there is no screen
    // to log it and no frame to log. This history lives on the machine, so the
    // console can be opened afterwards and still say what happened.

    it("records a connection coming up", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});

        await machine.connect("AA:BB");

        expect(machine.linkHistory.map((e) => e.text).join(" ")).toMatch(/connected/i);
    });

    it("records a connection that was refused", async () => {
        const transport = new FakeTransport();
        transport.refuseConnection = true;
        const machine = new Machine(transport, {frameGapMs: 0});

        await expect(machine.connect("AA:BB")).rejects.toThrow();

        expect(machine.linkHistory.map((e) => e.text).join(" ")).toMatch(/refused|failed/i);
    });

    it("records the link dropping on its own", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");

        transport.drop("timed out (CBErrorDomain 6)");

        expect(machine.linkHistory.map((e) => e.text))
            .toContain("link dropped by the radio — timed out (CBErrorDomain 6)");
    });

    it("takes a note from outside, so the reconnect can explain itself", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});

        machine.note("app came to the front");

        expect(machine.linkHistory.map((e) => e.text)).toContain("app came to the front");
    });

    it("keeps the history bounded, since it lives as long as the app", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});

        for (let i = 0; i < 300; i++) machine.note(`note ${i}`);

        expect(machine.linkHistory.length).toBeLessThanOrEqual(200);
        expect(machine.linkHistory[machine.linkHistory.length - 1].text).toBe("note 299");
    });

    it("tells views about a note, so an open console repaints", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        const saw = jest.fn();
        machine.onLink(saw);

        machine.note("something happened");

        expect(saw).toHaveBeenCalled();
    });
});

describe("getting the machine to say how it is doing", () => {
    // Reported from hardware: a reconnect that came up cleanly — the machine
    // beeped, showed its link icon, the app said connected — but no vitals,
    // and then a brew refused with "the machine has not said how it is doing
    // yet. Reconnect and try again." Connecting wrote the handshake and the
    // info request back to back, which is precisely the unpaced burst
    // `FRAME_GAP_MS` exists to prevent, so the question was simply lost.

    it("connects with one handshake and takes the vitals that follow it", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 60});

        await machine.connect("AA:BB");

        expect(machine.info).not.toBeNull();
        expect(transport.sent).toEqual([8100]);
    });

    it("does not ask again at connect when the vitals do not come", async () => {
        // A second handshake would beep twice for one connect. The first BREW
        // asks once, with a handshake.
        const transport = new FakeTransport();
        transport.infoReply = null;
        const machine = new Machine(transport, {frameGapMs: 0, infoWaitMs: 5});

        await machine.connect("AA:BB");

        expect(machine.info).toBeNull();
        expect(transport.sent).toEqual([8100]);
    });

    it("asks for the vitals itself instead of telling the user to reconnect", async () => {
        // The user cannot do anything with that instruction that the app could
        // not have done for them, and on hardware reconnecting did not help.
        const transport = new FakeTransport();
        transport.infoReply = null;
        const machine = new Machine(transport, {frameGapMs: 0, infoWaitMs: 5});
        await machine.connect("AA:BB");
        expect(machine.info).toBeNull();

        transport.infoReply = machineInfoFrame();
        await machine.brew(brewable());

        expect(machine.info).not.toBeNull();
        expect(brewFrames(transport)).toContain(8002);
    });

    it("still refuses when the machine will not say, rather than brewing blind", async () => {
        // "We never heard" is not "the tank is fine", and that difference is
        // water on the counter.
        const transport = new FakeTransport();
        transport.infoReply = null;
        const machine = new Machine(transport, {frameGapMs: 0, infoWaitMs: 5});
        await machine.connect("AA:BB");

        await expect(machine.brew(brewable())).rejects.toThrow(/has not said/i);
    });
});

describe("asking how the machine is doing now", () => {
    // Reported from hardware: connected with the tank low, refilled it, and the
    // brew still refused — the machine had stopped warning, the app had not.
    // The vitals were read once at connect and never again, so every later
    // decision was made against whatever happened to be true minutes ago.

    it("notices the tank was filled after the link came up", async () => {
        const transport = new FakeTransport();
        transport.infoReply = machineInfoFrame({waterEnough: 0});
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");
        transport.emit(status(0x01));
        // The brew screen draws a refusal amber with the plan untouched and a
        // mid-brew failure red with the trace frozen. Telling those apart by
        // matching on the text of a sentence would break the first time the
        // sentence was improved.
        expect(machine.brewBlock(brewable())).toEqual({
            kind: "notEnoughWater",
            message: "The machine's water tank is low."
        });

        transport.infoReply = machineInfoFrame({waterEnough: 1});
        await machine.brew(brewable());

        expect(brewFrames(transport)).toContain(8002);
    });

    it("does not block a brew over a ratio the card could not hold", async () => {
        // The blob carries no ratio field at all: `encodeCoffeeBlob` derives a
        // byte from the volumes and the dose. So a fractional ratio is a card
        // problem and not a machine one (#122), and refusing the brew told the
        // user to fix something that was never going to be sent.
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");
        transport.emit(status(0x01));
        // 18 g at 1:15.5 is 279 ml, which the stages must sum to: the balance
        // rule is one of the many the machine does feel.
        const recipe = brewable([140, 139]);
        recipe.ratio = 15.5;

        expect(machine.brewBlock(recipe)).toBeNull();

        await machine.brew(recipe);
        expect(brewFrames(transport)).toContain(8002);
    });

    it("still blocks a brew over a problem the machine would feel", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");
        transport.emit(status(0x01));
        const recipe = brewable();
        recipe.grindSize = 0;

        expect(machine.brewBlock(recipe)).toMatchObject({kind: "recipe"});
    });

    it("does not block a tap-fed machine because its unused tank is low", async () => {
        const transport = new FakeTransport();
        transport.infoReply = machineInfoFrame({waterEnough: 0, waterFeed: 1});
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");
        transport.emit(status(0x01));

        expect(machine.info).toMatchObject({waterEnough: false, waterFeed: "tap"});
        expect(machine.brewBlock(brewable())).toBeNull();

        await machine.brew(brewable());
        expect(brewFrames(transport)).toContain(8002);
    });

    it("names each kind of block", async () => {
        // One case per branch, so a reordering of the checks cannot silently
        // change which reason a user is given. The brew screen draws these
        // differently, so a block reported under the wrong name is a screen
        // offering the wrong way out.
        const disconnected = new Machine(new FakeTransport());
        expect(disconnected.brewBlock(brewable())?.kind).toBe("notConnected");

        const silent = new FakeTransport();
        silent.infoReply = null;
        const unheard = new Machine(silent, {frameGapMs: 0, infoWaitMs: 5});
        await unheard.connect("AA:BB");
        expect(unheard.brewBlock(brewable())?.kind).toBe("noVitals");

        const dry = new FakeTransport();
        dry.infoReply = machineInfoFrame({waterEnough: 0});
        const thirsty = new Machine(dry, {frameGapMs: 0});
        await thirsty.connect("AA:BB");
        dry.emit(status(0x01));
        expect(thirsty.brewBlock(brewable())?.kind).toBe("notEnoughWater");

        const {transport, machine} = await readyMachine();
        transport.emit(status(0x10)); // brewing
        expect(machine.brewBlock(brewable())?.kind).toBe("busy");

        transport.emit(status(0x01));
        expect(machine.brewBlock(brewable([]))?.kind).toBe("recipe");
    });

    it("refuses a recipe with no stages, on an otherwise willing machine", async () => {
        // The editor can now open a recipe that has never had a stage, so this
        // is reachable rather than theoretical. Asserted on a machine that is
        // connected, has reported its vitals and is idle, so the refusal can
        // only be coming from the recipe -- and the message is pinned because
        // it is what the brew route puts in front of the user.
        const {machine} = await readyMachine();

        expect(machine.brewBlock(brewable())).toBeNull();
        expect(machine.brewBlock(brewable([]))).toEqual({
            kind:    "recipe",
            message: "The recipe has no stages."
        });
    });

    it("notices the tank emptied once the reading is older than INFO_FRESH_MS", async () => {
        // The same freshness in the direction that matters more. Trusting a
        // reading from twenty minutes ago is how a recipe gets committed to a
        // machine with nothing to brew it with.
        let now = Date.now();
        jest.spyOn(Date, "now").mockImplementation(() => now);
        try {
            const transport = new FakeTransport();
            const machine = new Machine(transport, {frameGapMs: 0});
            await machine.connect("AA:BB");
            now += INFO_FRESH_MS + 1;
            transport.emit(status(0x01));

            transport.infoReply = machineInfoFrame({waterEnough: 0});

            await expect(machine.brew(brewable())).rejects.toThrow(/water/i);
            expect(brewFrames(transport)).not.toContain(8002);
        } finally {
            jest.restoreAllMocks();
        }
    });

    it("goes on the last thing it heard when the machine will not answer", async () => {
        // Not a reason to refuse on its own: the machine says nothing when it
        // is asked too soon after something else, and a brew that fails because
        // one question went unanswered is worse than one decided on a reading a
        // minute old.
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0, infoWaitMs: 5});
        await machine.connect("AA:BB");
        transport.emit(status(0x01));

        transport.infoReply = null;
        await machine.brew(brewable());

        expect(brewFrames(transport)).toContain(8002);
    });
});

describe("what the machine actually offers over the radio", () => {
    // The console showed the tank level and the info blob arriving zero times.
    // One explanation is that the machine never volunteers them. Another is
    // that it does, on a characteristic notifications were never enabled for —
    // we subscribe to exactly one, and would be deaf to any other by
    // construction. Nothing in the app could tell those two apart.

    it("writes the radio's own description of itself into the link history", async () => {
        const transport = new FakeTransport();
        transport.gatt = ["E0FF/FFE1 write,writeWithoutResponse", "E0FF/FFE2 notify"];
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");

        await machine.describeRadio();

        const text = machine.linkHistory.map((entry) => entry.text).join("\n");
        expect(text).toContain("E0FF/FFE2 notify");
        expect(text).toContain("E0FF/FFE1 write,writeWithoutResponse");
    });

    it("says so plainly when the radio cannot describe itself", async () => {
        // A transport that does not implement it, or a stack that refuses. The
        // console must not silently show nothing, which reads as "no services".
        const transport = new FakeTransport();
        transport.gatt = null;
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");

        await machine.describeRadio();

        const text = machine.linkHistory.map((entry) => entry.text).join("\n");
        expect(text).toMatch(/could not describe/i);
    });
});

describe("the handshake the machine wants before it will answer", () => {
    // Settled on hardware (owner log, 2026-10-19, V12.0D.500). The machine
    // sends its 40521 vitals by itself right after acknowledging an 8100, and
    // ignores a 40521 request on its own, even seconds into a fresh session.
    // The official app handshakes once at connect and brews on that.

    it("brews right after connect with no handshake and no question", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");
        transport.emit(status(0x01));
        transport.written = [];

        await machine.brew(brewable());

        expect(transport.sent).toEqual([8102, 8104, 8001, 8002]);
    });

    describe("on a link that has been up for a while", () => {
        let now = 0;
        beforeEach(() => {
            now = Date.now();
            jest.spyOn(Date, "now").mockImplementation(() => now);
        });
        afterEach(() => {
            jest.restoreAllMocks();
        });

        async function heldLink(transport: FakeTransport, minutes: number): Promise<Machine> {
            const machine = new Machine(transport, {frameGapMs: 0, infoWaitMs: 5});
            await machine.connect("AA:BB");
            now += minutes * 60_000;
            transport.emit(status(0x01));
            transport.written = [];
            return machine;
        }

        it("brews on vitals inside INFO_FRESH_MS without asking", async () => {
            const transport = new FakeTransport();
            const machine = await heldLink(transport, 6);

            await machine.brew(brewable());

            expect(transport.sent).toEqual([8102, 8104, 8001, 8002]);
        });

        it("sends exactly one handshake for stale vitals, then brews on the reply", async () => {
            const transport = new FakeTransport();
            const machine = await heldLink(transport, INFO_FRESH_MS / 60_000 + 1);

            await machine.brew(brewable());

            expect(transport.sent).toEqual([8100, 8102, 8104, 8001, 8002]);
        });

        it("brews on the stale vitals when the handshake brings nothing", async () => {
            const transport = new FakeTransport();
            const machine = await heldLink(transport, INFO_FRESH_MS / 60_000 + 1);
            transport.infoReply = null;

            await machine.brew(brewable());

            expect(transport.sent).toEqual([8100, 8102, 8104, 8001, 8002]);
        });

        it("refuses on a low tank it heard about, if one handshake hears nothing new", async () => {
            const transport = new FakeTransport();
            transport.infoReply = machineInfoFrame({waterEnough: 0});
            const machine = await heldLink(transport, 1);
            transport.infoReply = null;

            await expect(machine.brew(brewable())).rejects.toThrow(/water tank is low/i);

            expect(machine.phase).toMatchObject({name: "failed", block: "notEnoughWater"});
            expect(transport.sent).toEqual([8100]);
        });

        it("brews when the handshake says the low tank has been filled", async () => {
            const transport = new FakeTransport();
            transport.infoReply = machineInfoFrame({waterEnough: 0});
            const machine = await heldLink(transport, 1);
            transport.infoReply = machineInfoFrame({waterEnough: 1});

            await machine.brew(brewable());

            expect(transport.sent).toEqual([8100, 8102, 8104, 8001, 8002]);
        });
    });

    it("refreshes with one handshake when asked, as the Refresh control does", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");
        transport.written = [];

        expect(await machine.askHowItIsDoing()).toBe(true);
        expect(transport.sent).toEqual([8100]);
    });

    it("writes the handshake into the frame log", async () => {
        // It went straight to the radio, so a beep the owner heard had no
        // line in the log to explain it.
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});

        await machine.connect("AA:BB");

        const sent = machine.frameHistory
            .filter((entry) => entry.direction === "sent")
            .map((entry) => entry.frame[3] | (entry.frame[4] << 8));
        expect(sent).toEqual([8100]);
    });
});

describe("which channels the link opened", () => {
    it("writes them into the link history at connect", async () => {
        // A channel that refused and a channel that is simply quiet look the
        // same from the app. The console has to be able to tell them apart,
        // because one is our bug and the other is a fact about the machine.
        const transport = new FakeTransport();
        transport.channels = ["ffe2 listening", "ffe3 refused — no"];
        const machine = new Machine(transport, {frameGapMs: 0});

        await machine.connect("AA:BB");

        const text = machine.linkHistory.map((entry) => entry.text).join("\n");
        expect(text).toContain("ffe2 listening");
        expect(text).toContain("ffe3 refused");
    });
});

describe("where a frame arrived from", () => {
    it("tells the log which channel each frame came in on", async () => {
        // `ffe3` notifies, and nothing has been seen on it. Whether that is
        // because the machine never uses it cannot be read off a log that does
        // not say which channel anything arrived on.
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");
        const sources: (string | undefined)[] = [];
        machine.onFrame((direction, _frame, _parsed, source) => {
            if (direction === "received") sources.push(source);
        });

        transport.emit(status(0x01), "ffe3");

        expect(sources).toEqual(["ffe3"]);
    });
});

describe("the machine's pour index", () => {
    it("is zero-based, so index 0 is stage 1 of six", async () => {
        // From the HCI snoop quoted in docs/machine-integration/ble-protocol.md:
        // a six-pour recipe
        // reports pour_index 0,1,2,3,4,5 — not 1..6.
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");

        const seen: number[] = [];
        machine.onPhase((phase) => {
            if (phase.name === "pouring") seen.push(phase.pour);
        });

        const recipe = sixPourRecipe();
        transport.emit(machineInfoFrame());
        transport.emit(status(0x01));
        await machine.brew(recipe);

        for (const index of [0, 1, 2, 3, 4, 5]) {
            transport.emit(Uint8ArrayPourEvent(index));
        }

        expect(seen.slice(-6)).toEqual([1, 2, 3, 4, 5, 6]);
    });

    it("clamps an index past the end rather than reporting stage seven of six", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");

        const seen: number[] = [];
        machine.onPhase((phase) => {
            if (phase.name === "pouring") seen.push(phase.pour);
        });

        transport.emit(machineInfoFrame());
        transport.emit(status(0x01));
        await machine.brew(sixPourRecipe());

        transport.emit(Uint8ArrayPourEvent(9));

        expect(seen[seen.length - 1]).toBe(6);
    });
});

describe("event 40517", () => {
    it("does not claim confirmed no beans when it arrives during grinding", async () => {
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());

        // The grinder is running; then the machine stops and idles.
        transport.emit(status(0x22));
        expect(machine.phase.name).toBe("grinding");
        transport.emit(notification(40517 & 0xFF, 40517 >> 8, [0]));

        expect(machine.phase).toMatchObject({name: "failed", reason: "grindingStopped"});
    });

    it("still means idling when it arrives before grinding", async () => {
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());

        transport.emit(notification(40517 & 0xFF, 40517 >> 8, [0]));

        expect(machine.phase).toMatchObject({name: "failed", reason: "idling"});
    });
});

describe("a stale state does not refuse a fresh brew", () => {
    beforeEach(() => { jest.useFakeTimers(); });
    afterEach(() => { jest.useRealTimers(); });

    it("does not refuse forever on a fault the user has since fixed", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");
        transport.emit(machineInfoFrame());

        // The machine complained about its tank, and the user filled it.
        transport.emit(status(0x0C));
        expect(machine.brewBlock(sixPourRecipe())?.kind).toBe("noWater");

        jest.advanceTimersByTime(STATE_FRESH_MS + 1);

        expect(machine.brewBlock(sixPourRecipe())).toBeNull();
    });

    it("still believes a machine that said it was brewing and then went quiet", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");
        transport.emit(machineInfoFrame());

        transport.emit(status(0x10));
        jest.advanceTimersByTime(STATE_FRESH_MS * 10);

        // Grinding emits no status frame for about twenty seconds and a pour
        // emits none for minutes, so silence is what a busy machine sounds
        // like. Expiring this would send a recipe into a running brew.
        expect(machine.brewBlock(sixPourRecipe())?.kind).toBe("busy");
    });

    it("calls a low tank a low tank, not a busy machine", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");
        transport.emit(machineInfoFrame());
        transport.emit(status(0x0C));

        expect(machine.brewBlock(sixPourRecipe())?.kind).toBe("noWater");
    });

    it("calls an empty hopper an empty hopper, not a busy machine", async () => {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");
        transport.emit(machineInfoFrame());
        transport.emit(status(0x0F));

        expect(machine.brewBlock(sixPourRecipe())?.kind).toBe("noBeans");
    });
});

describe("the retained frame history", () => {
    /** A cup-weight frame (type 0x15): grams straight off the wire. */
    function cupWeight(grams: number): number[] {
        return notification(0x15, 0x00, float32(grams));
    }
    /** A water-weight frame (type 0x4B): milligrams on the wire. */
    function waterWeight(grams: number): number[] {
        return notification(0x4B, 0x00, float32(grams * 1000));
    }

    it("keeps states, events and unknown frames but drops the weight stream", async () => {
        const {transport, machine} = await readyMachine();
        const before = machine.frameHistory.length;

        transport.emit(status(0x22));                              // a state
        transport.emit(event(40507));                             // an event
        transport.emit([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);  // no header -> unknown
        transport.emit(cupWeight(7.8));                          // weight, must be dropped
        transport.emit(waterWeight(12));                        // weight, must be dropped

        const kinds = machine.frameHistory.slice(before).map((entry) => entry.parsed.kind);
        expect(kinds).toEqual(["status", "event", "unknown"]);
    });

    it("never exceeds its cap and evicts the oldest first", async () => {
        const {transport, machine} = await readyMachine();
        // Distinct event codes so eviction order is legible. 300 is comfortably
        // past the cap, which is pinned below to a literal so mutating the
        // constant to something absurd would still be caught.
        for (let i = 0; i < 300; i++) transport.emit(event(40000 + i));

        expect(machine.frameHistory.length).toBe(256);
        const codes = machine.frameHistory.map((entry) =>
            entry.parsed.kind === "event" ? entry.parsed.code : -1);
        // The last 256 emitted survive, in order: 40044..40299. The earliest —
        // 40000 and everything before it — has been evicted.
        expect(codes[0]).toBe(40044);
        expect(codes.at(-1)).toBe(40299);
        expect(codes).not.toContain(40000);
    });

    it("stamps each entry with a wall clock and keeps its raw bytes", async () => {
        const {machine, transport} = await readyMachine();
        const before = Date.now();
        const frame = status(0x22);

        transport.emit(frame);

        const entry = machine.frameHistory.at(-1);
        expect(entry?.at).toBeGreaterThanOrEqual(before);
        expect(entry ? Array.from(entry.frame) : null).toEqual(frame);
    });

    it("retains a frame before acting on it, so the frame that ends a brew is in that brew's log", async () => {
        // The evidence bug behind two false out-of-water reports. `receiveFrame`
        // used to hand the frame to `onState`/`onEvent` first — those fire the
        // phase listeners, and a phase listener is exactly where `BrewRecorder`
        // snapshots `frameLogSince` — and only retain it afterwards. So the one
        // frame of a brew worth having, the frame that ended it, was the one
        // frame missing from that brew's log. Both field captures stopped dead
        // at the last frame before the culprit, which is why neither could say
        // whether a status or an event had killed the brew.
        const {transport, machine} = await readyMachine();
        await machine.brew(brewable());
        const from = Date.now();
        let logAtFailure = "";
        machine.onPhase((phase) => {
            if (phase.name === "failed") logAtFailure = machine.frameLogSince(from);
        });

        transport.emit(event(8203));

        expect(machine.phase).toMatchObject({name: "failed", reason: "gearPosition"});
        expect(logAtFailure).toContain("8203");
    });

    it("survives a disconnect, so the log spanning the drop is the one that is kept", async () => {
        const {transport, machine} = await readyMachine();
        transport.emit(event(40507));
        const kept = machine.frameHistory.length;

        transport.drop();

        expect(machine.frameHistory.length).toBe(kept);
    });
});

/**
 * Every 40519 beeps. Owner logs of 2026-10-19 (Galaxy Z Fold, Studio
 * V12.0D.500) caught two cancels a second apart before a retry, after the
 * machine had already answered the first with 0x41, and three for one CANCEL.
 */
describe("one cancel per brew start", () => {
    const count = (transport: FakeTransport, code: number) =>
        transport.sent.filter((sent) => sent === code).length;
    const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

    /** A machine whose last brew failed on it, last reporting `state`. */
    async function failedOn(state: number | null, options: {stateReplyMs?: number} = {}) {
        const transport = new FakeTransport();
        const machine = new Machine(transport, {frameGapMs: 0, ...options});
        await machine.connect("AA:BB");
        transport.emit(machineInfoFrame());
        if (state !== null) transport.emit(status(state));
        machine.phase = {name: "failed", reason: "noWater"} as typeof machine.phase;
        transport.written = [];
        transport.sent.length = 0;
        return {transport, machine};
    }

    it("sends no cancel on a retry when the machine already reports 0x41", async () => {
        const {transport, machine} = await failedOn(0x41);

        await machine.brew(brewable());

        expect(count(transport, 40519)).toBe(0);
        expect(count(transport, 8022)).toBe(0);
        expect(transport.sent).toContain(8102);
    });

    it("sends exactly one cancel on a retry from a state that is not startable", async () => {
        const {transport, machine} = await failedOn(0x0C);

        await machine.brew(brewable());

        expect(count(transport, 40519)).toBe(1);
        expect(transport.sent.indexOf(40519)).toBeLessThan(transport.sent.indexOf(8102));
    });

    it("waits for the startable report after its one cancel, rather than cancelling again", async () => {
        const {transport, machine} = await failedOn(0x0C);
        transport.cancelReply = null;

        const brewing = machine.brew(brewable());
        await tick();
        expect(transport.sent).toEqual([40519]);
        // Nothing more while the machine has not answered.
        await tick();
        expect(transport.sent).toEqual([40519]);

        transport.emit(status(0x41));
        await brewing;
        expect(count(transport, 40519)).toBe(1);
        expect(transport.sent).toContain(8102);
    });

    it("asks with 8022 after a reconnect, and sends no cancel when the answer is startable", async () => {
        const {transport, machine} = await failedOn(null);
        transport.homeReply = status(0x41);

        await machine.brew(brewable());

        expect(count(transport, 40519)).toBe(0);
        expect(transport.sent.indexOf(8022)).toBeLessThan(transport.sent.indexOf(8102));
    });

    it("cancels once after a reconnect when the 8022 brings no answer", async () => {
        const {transport, machine} = await failedOn(null, {stateReplyMs: 0});

        await machine.brew(brewable());

        expect(count(transport, 8022)).toBe(1);
        expect(count(transport, 40519)).toBe(1);
        expect(transport.sent.indexOf(40519)).toBeLessThan(transport.sent.indexOf(8102));
    });

    it("sends one 40519 and one 8022 for a CANCEL tapped three times", async () => {
        const {transport, machine} = await readyMachine();
        transport.emit(status(0x1F));
        transport.cancelReply = null;

        const first = machine.cancelBrew();
        await tick();
        const second = machine.cancelBrew();
        await tick();
        const third = machine.cancelBrew();
        transport.emit(status(0x41));
        await Promise.all([first, second, third]);

        expect(count(transport, 40519)).toBe(1);
        expect(count(transport, 8022)).toBe(1);
        expect(machine.phase.name).toBe("cancelled");
    });

    it("shares the retry's cancel with a CANCEL pressed meanwhile, and sends no recipe", async () => {
        const {transport, machine} = await failedOn(0x0C);
        transport.cancelReply = null;

        const brewing = machine.brew(brewable());
        await tick();
        const cancelling = machine.cancelBrew();
        transport.emit(status(0x41));
        await Promise.all([brewing, cancelling]);

        expect(count(transport, 40519)).toBe(1);
        expect(transport.sent).not.toContain(8102);
        expect(machine.phase.name).toBe("cancelled");
    });

    it("keeps cancellation terminal when unanswered preflight vitals time out", async () => {
        jest.useFakeTimers();
        try {
            const transport = new FakeTransport();
            const machine = new Machine(transport, {frameGapMs: 0, infoWaitMs: 100});
            await machine.connect("AA:BB");
            transport.emit(status(0x01));
            transport.emit(machineInfoFrame({waterEnough: 0}));
            transport.infoReply = null;
            transport.written = [];

            const brewing = machine.brew(brewable());
            await jest.advanceTimersByTimeAsync(0);
            expect(transport.sent).toEqual([8100]);
            await machine.cancelBrew();
            expect(machine.phase.name).toBe("cancelled");

            await jest.advanceTimersByTimeAsync(100);
            await brewing;
            expect(transport.sent).toEqual([8100, 40519, 8022]);
            expect(machine.phase.name).toBe("cancelled");
        } finally {
            jest.useRealTimers();
        }
    });

    it("cannot offer START after cancelling a partial manual-start upload", async () => {
        jest.useFakeTimers();
        try {
            const transport = new FakeTransport();
            const machine = new Machine(transport);
            const connecting = machine.connect("AA:BB");
            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS + 10);
            await connecting;
            transport.emit(status(0x01));
            machine.setAutoStart(false);
            transport.written = [];

            const brewing = machine.brew(brewable());
            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS);
            expect(transport.sent).toEqual([8102, 8104]);
            const cancelling = machine.cancelBrew();
            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS * 4);
            await Promise.all([brewing, cancelling]);

            expect(transport.sent).toEqual([8102, 8104, 40519, 8022]);
            expect(machine.phase.name).toBe("cancelled");
            await expect(machine.startBrew()).rejects.toThrow("There is no recipe waiting");
        } finally {
            jest.useRealTimers();
        }
    });

    it.each([40519, 8022])("ends an interrupted upload honestly when cancel command %s fails", async code => {
        jest.useFakeTimers();
        try {
            const transport = new FakeTransport();
            const machine = new Machine(transport);
            const connecting = machine.connect("AA:BB");
            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS + 10);
            await connecting;
            transport.emit(status(0x01));
            machine.setAutoStart(false);
            transport.written = [];
            const recipe = brewable();
            const onRecord = jest.fn();
            const recorder = new BrewRecorder({machine, recipe, onRecord});
            recorder.start();
            const brewing = machine.brew(recipe);
            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS);
            expect(transport.sent).toEqual([8102, 8104]);
            transport.failWriteOf = {code, reason: "Stop was not confirmed"};
            const cancelling = machine.cancelBrew().catch((error: unknown) => error);
            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS * 4);
            await brewing;
            expect(await cancelling).toBeInstanceOf(Error);
            expect(machine.isConnected()).toBe(true);
            expect(machine.phase).toMatchObject({name: "failed", reason: "cancelUnconfirmed"});
            expect(onRecord).toHaveBeenCalledTimes(1);
            expect(onRecord.mock.calls[0][0]).toMatchObject({
                outcome: "failed", failure: "cancelUnconfirmed"
            });
            await expect(machine.startBrew()).rejects.toThrow("There is no recipe waiting");
            expect(transport.sent).not.toContain(8002);
            recorder.stop();
        } finally {
            jest.useRealTimers();
        }
    });

    it("keeps observing an active pour if its cancel write fails", async () => {
        const {transport, machine} = await readyMachine();
        machine.phase = {name: "pouring", pour: 1, pours: 1};
        transport.failWriteOf = {code: 40519, reason: "Stop was not confirmed"};
        await expect(machine.cancelBrew()).rejects.toThrow("Stop was not confirmed");
        expect(machine.phase).toEqual({name: "pouring", pour: 1, pours: 1});
    });

    it("does not finish a replacement upload when an old cancel write rejects", async () => {
        const {transport, machine} = await readyMachine();
        let rejectCancel: (error: Error) => void = () => { throw new Error("Cancel was not sent"); };
        const held = new Promise<void>((_resolve, reject) => { rejectCancel = reject; });
        const write = transport.write.bind(transport);
        jest.spyOn(transport, "write").mockImplementation(async frame => {
            if ((frame[3] | (frame[4] << 8)) === 40519) await held;
            else await write(frame);
        });
        const cancelling = machine.cancelBrew().catch((error: unknown) => error);
        await tick();
        transport.drop();
        await machine.connect("CC:DD");
        transport.emit(status(0x01));
        machine.setAutoStart(false);
        await machine.brew(brewable());
        expect(machine.phase.name).toBe("readyToStart");
        rejectCancel(new Error("Old cancel failed"));
        expect(await cancelling).toBeInstanceOf(Error);
        expect(machine.phase.name).toBe("readyToStart");
        await machine.startBrew();
        expect(transport.sent).toContain(8002);
    });

    it.each([true, false])(
        "never finishes an old cancel on a replacement connection (new state: %s)", async (reply) => {
            jest.useFakeTimers();
            try {
                const transport = new FakeTransport();
                const machine = new Machine(transport, {frameGapMs: 0, stateReplyMs: 100});
                await machine.connect("AA:BB");
                transport.cancelReply = null;
                const cancelled = machine.cancelBrew().catch((error: unknown) => error);
                await jest.advanceTimersByTimeAsync(0);
                expect(transport.sent).toContain(40519);

                transport.drop();
                await machine.connect("CC:DD");
                transport.written = [];
                if (reply) transport.emit(status(0x41));
                const phase = machine.phase;
                await jest.advanceTimersByTimeAsync(100);
                const outcome = await cancelled;

                expect(transport.sent).toEqual([]);
                expect(machine.phase).toEqual(phase);
                expect(outcome).toBeInstanceOf(Error);
            } finally {
                jest.useRealTimers();
            }
        }
    );

    it("never sends a retry's stale preflight cancel on a replacement connection", async () => {
        jest.useFakeTimers();
        try {
            const {transport, machine} = await failedOn(null, {stateReplyMs: 100});
            const brewing = machine.brew(brewable()).catch((error: unknown) => error);
            await jest.advanceTimersByTimeAsync(0);
            expect(transport.sent).toEqual([8022]);

            transport.drop();
            await machine.connect("CC:DD");
            transport.written = [];
            transport.emit(status(0x0F));
            await jest.advanceTimersByTimeAsync(100);
            const outcome = await brewing;

            expect(transport.sent).toEqual([]);
            expect(outcome).toBeInstanceOf(Error);
        } finally {
            jest.useRealTimers();
        }
    });

    it("clears the manual START immediately while cancellation still awaits a state", async () => {
        const {transport, machine} = await readyMachine();
        machine.setAutoStart(false);
        await machine.brew(brewable());
        transport.cancelReply = null;
        const cancelling = machine.cancelBrew();
        await tick();

        await expect(machine.startBrew()).rejects.toThrow("There is no recipe waiting");
        transport.emit(status(0x41));
        await cancelling;
        expect(transport.sent).not.toContain(8002);
    });

    it.each(["cancel", "replace"] as const)(
        "does not apply a late manual START write error after %s", async (action) => {
            const {transport, machine} = await readyMachine();
            machine.setAutoStart(false);
            await machine.brew(brewable());
            let rejectCommit: (error: Error) => void = () => { throw new Error("Commit was not dispatched"); };
            const held = new Promise<void>((_resolve, reject) => { rejectCommit = reject; });
            const write = transport.write.bind(transport);
            jest.spyOn(transport, "write").mockImplementation(async (frame) => {
                await write(frame);
                if ((frame[3] | (frame[4] << 8)) === 8002) await held;
            });
            const started = machine.startBrew().catch((error: unknown) => error);
            await tick();

            if (action === "cancel") await machine.cancelBrew();
            else {
                transport.drop();
                await machine.connect("CC:DD");
            }
            const phase = machine.phase;
            rejectCommit(new Error("Old commit write failed"));
            const outcome = await started;

            expect(machine.phase).toEqual(phase);
            if (action === "replace") expect(outcome).toBeInstanceOf(Error);
            else expect(outcome).toBeUndefined();
        }
    );

    it.each([
        {action: "cancel", afterHandshake: false},
        {action: "cancel", afterHandshake: true},
        {action: "replace", afterHandshake: false},
        {action: "replace", afterHandshake: true}
    ])("does not continue a PRO retry after $action (handshake sent: $afterHandshake)", async ({
        action, afterHandshake
    }) => {
        jest.useFakeTimers();
        try {
            const transport = new FakeTransport();
            const machine = new Machine(transport);
            const connecting = machine.connect("AA:BB");
            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS + 10);
            await connecting;
            transport.written = [];

            const retrying = machine.switchToProAndRetry(brewable()).catch((error: unknown) => error);
            await jest.advanceTimersByTimeAsync(afterHandshake ? FRAME_GAP_MS : 0);
            const before = afterHandshake ? [11511, 8100] : [11511];
            expect(transport.sent).toEqual(before);
            if (action === "cancel") await machine.cancelBrew();
            else {
                transport.drop();
                await machine.connect("CC:DD");
                transport.written = [];
            }
            const phase = machine.phase;
            await jest.advanceTimersByTimeAsync(FRAME_GAP_MS * 5);
            const outcome = await retrying;

            expect(machine.phase).toEqual(phase);
            if (action === "cancel") {
                expect(transport.sent).toEqual([...before, 40519, 8022]);
                expect(machine.phase.name).toBe("cancelled");
                expect(outcome).toBeUndefined();
            } else {
                expect(transport.sent).toEqual([]);
                expect(outcome).toBeInstanceOf(Error);
            }
        } finally {
            jest.useRealTimers();
        }
    });
});

/**
 * Event 40522 is the tank's flag: `(0)` arrived right before `0x0C no_water`
 * twice, and `(1)` once the owner refilled the tank (2026-10-19).
 */
describe("the tank flag, 40522", () => {
    it("refuses a brew before sending anything when the tank flag says empty", async () => {
        const {transport, machine} = await readyMachine();
        transport.emit(event(40522, 0));

        await expect(machine.brew(brewable())).rejects.toThrow(/water tank is empty/);

        expect(transport.sent).not.toContain(8102);
        expect(machine.phase).toMatchObject({
            name: "failed", reason: "blocked", block: "notEnoughWater"
        });
    });

    it("brews again once the flag says the tank was filled", async () => {
        const {transport, machine} = await readyMachine();
        transport.emit(event(40522, 0));
        transport.emit(event(40522, 1));

        await machine.brew(brewable());

        expect(transport.sent).toContain(8102);
    });

    it("leaves a tap-fed machine alone", async () => {
        const transport = new FakeTransport();
        transport.infoReply = machineInfoFrame({waterFeed: 1});
        const machine = new Machine(transport, {frameGapMs: 0});
        await machine.connect("AA:BB");
        transport.emit(machineInfoFrame({waterFeed: 1}));
        transport.emit(status(0x01));
        transport.emit(event(40522, 0));

        await machine.brew(brewable());

        expect(transport.sent).toContain(8102);
    });

    it("forgets the flag with the link", async () => {
        const {transport, machine} = await readyMachine();
        transport.emit(event(40522, 0));
        transport.drop();
        await machine.connect("AA:BB");
        transport.emit(machineInfoFrame());
        transport.emit(status(0x01));

        await machine.brew(brewable());

        expect(transport.sent).toContain(8102);
    });
});
