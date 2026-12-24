import BrewRecorder, {KEEP_EVERY_MS} from "@/library/brew/BrewRecorder";
import type {BrewRecord, BrewSample} from "@/library/brew/BrewRecord";
import {isTimed} from "@/library/brew/brewPopulation";
import type {BrewPhase} from "@/library/machine/Machine";
import type {Notification} from "@/library/machine/protocol";
import Pour from "@/library/Pour";
import Recipe from "@/library/Recipe";

const START = 1_000_000;
const pouring = (pour: number): BrewPhase => ({name: "pouring", pour, pours: 2});
const lost = (was: BrewPhase, linked = false): BrewPhase => ({name: "outOfContact", was, linked});

/** 40 ml then 60 ml at 4 ml/s, with ten seconds between: 35 s of plan. */
function build() {
    let at = START;
    let notify: (n: Notification) => void = () => {};
    let phase: (p: BrewPhase) => void = () => {};
    const recipe = new Recipe();
    recipe.pours = [new Pour(1, 40, 93, 40, 0, 0, 10), new Pour(2, 60, 92, 40, 0, 0, 0)];
    const records: BrewRecord[] = [];
    const kept: {record: BrewRecord; samples: BrewSample[]}[] = [];
    let ids = 0;
    const recorder = new BrewRecorder({
        machine: {
            onNotification: (l) => { notify = l; return () => { notify = () => {}; }; },
            onPhase: (l) => { phase = l; return () => { phase = () => {}; }; }
        },
        recipe, now: () => at, newId: () => `brew-${++ids}`,
        onRecord: (record) => records.push(record),
        onKeep: (record, samples) => kept.push({record, samples})
    });
    recorder.start();
    return {
        recorder, records, kept,
        phase: (p: BrewPhase) => phase(p),
        wait: (ms: number) => { at += ms; },
        water: (grams: number) => notify({kind: "waterWeight", grams})
    };
}

/** Pour from one total to another at 4 ml/s, in quarter seconds. */
function pour(brew: ReturnType<typeof build>, from: number, to: number) {
    for (let ml = from + 1; ml <= to; ml++) {
        brew.wait(250);
        brew.water(ml);
    }
}

describe("recording across a lost link", () => {
    it("keeps one record, with the gap marked and not called a stall", () => {
        const brew = build();
        brew.phase({name: "grinding"});
        brew.phase(pouring(1));
        pour(brew, 0, 20);
        brew.water(20);
        brew.phase(lost(pouring(1)));
        brew.wait(20_000);
        brew.phase(lost(pouring(1), true));
        brew.water(60);
        brew.phase(pouring(2));
        pour(brew, 60, 100);
        brew.phase({name: "done"});

        expect(brew.records).toHaveLength(1);
        const [record] = brew.records;
        expect(record).toMatchObject({outcome: "done", waterTotal: 100});
        expect(record.contactGaps).toHaveLength(1);
        const [gap] = record.contactGaps!;
        expect(gap.to - gap.from).toBe(20_000);
        expect(record.stalls?.flat()).toEqual([]);
        expect(isTimed(record)).toBe(false);
    });

    it("places the first water by the plan when it was missed", () => {
        const brew = build();
        brew.phase({name: "sending"});
        brew.wait(1000);
        brew.phase(lost({name: "sending"}));
        brew.wait(60_000);
        brew.phase(lost({name: "sending"}, true));
        brew.water(60);
        brew.phase(pouring(2));
        pour(brew, 60, 100);
        brew.phase({name: "done"});

        const [record] = brew.records;
        // 61 ml is 10 s of the first pour, its 10 s rest and 5.25 s of the second.
        expect(record.pouringAt).toBe(START + 61_250 - 25_250);
        expect(record.endedAt - record.pouringAt!).toBe(35_000);
        expect(record.contactGaps?.[0].from).toBe(0);
    });

    it("does not mark a gap that was over before the water started", () => {
        const brew = build();
        brew.phase({name: "grinding"});
        brew.phase(lost({name: "grinding"}));
        brew.wait(2000);
        brew.phase({name: "grinding"});
        brew.wait(10_000);
        brew.phase(pouring(1));
        pour(brew, 0, 100);
        brew.phase({name: "done"});
        expect(brew.records[0]).not.toHaveProperty("contactGaps");
        expect(isTimed(brew.records[0])).toBe(true);
    });

    it("calls it finished out of sight when only the ending was heard", () => {
        const brew = build();
        brew.phase({name: "grinding"});
        brew.phase(pouring(1));
        pour(brew, 0, 20);
        brew.phase(lost(pouring(1)));
        brew.wait(60_000);
        brew.phase({name: "done"});
        expect(brew.records[0]).toMatchObject({
            outcome: "lostContact", finishedUnseen: {}, waterTotal: 20,
            endedAt: START + 5000
        });
        expect(brew.records[0]).not.toHaveProperty("contactGaps");
    });

    it("ends a brew it never got back to where the link went", () => {
        const brew = build();
        brew.phase({name: "grinding"});
        brew.phase(pouring(1));
        pour(brew, 0, 20);
        brew.phase(lost(pouring(1)));
        brew.wait(300_000);
        brew.phase({name: "lostContact"});
        expect(brew.records[0]).toMatchObject({outcome: "lostContact", endedAt: START + 5000});
        expect(brew.records[0]).not.toHaveProperty("finishedUnseen");
    });
});

describe("keeping the running brew", () => {
    it("hands over a lost-contact record from grinding on, under the final id", () => {
        const brew = build();
        brew.phase({name: "sending"});
        expect(brew.kept).toHaveLength(0);
        brew.phase({name: "grinding"});
        expect(brew.kept).toHaveLength(1);
        brew.phase(pouring(1));
        const before = brew.kept.length;
        pour(brew, 0, 40);
        expect(brew.kept.length - before).toBe(Math.floor(10_000 / KEEP_EVERY_MS));
        brew.phase(pouring(2));
        pour(brew, 40, 100);
        brew.phase({name: "done"});

        const last = brew.kept.at(-1)!;
        expect(last.record).toMatchObject({id: "brew-1", outcome: "lostContact"});
        expect(last.samples.length).toBeGreaterThan(0);
        expect(brew.records[0]).toMatchObject({id: "brew-1", outcome: "done", waterTotal: 100});
    });

    it("leaves the clock to the first water", () => {
        const brew = build();
        brew.phase({name: "grinding"});
        brew.phase(pouring(1));
        brew.wait(8000);
        pour(brew, 0, 100);
        brew.phase({name: "done"});
        expect(brew.records[0].pouringAt).toBe(START + 8250);
    });
});
