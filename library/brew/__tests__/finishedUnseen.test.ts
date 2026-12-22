import {brewNote} from "@/library/brew/brewNote";
import {countsAsBrewed, isMeasured} from "@/library/brew/brewPopulation";
import {
    canFinishUnseen, isFinishedUnseen, unseenCupFrom, withPlannedFigures
} from "@/library/brew/finishedUnseen";
import {brew} from "@/library/brew/handoff/__tests__/fixtures";
import {buildEnvelope} from "@/library/brew/handoff/envelope";
import {canHandOff} from "@/library/brew/handoff/targets";
import {reviveBrew} from "@/library/backup";
import type {PlanStage} from "@/library/brew/BrewRecord";
import type {StoredBrew} from "@/library/BrewDatabase";

const stage = {
    pourNumber: 1, volume: 100, temperature: 92, flowRate: 35,
    agitation: 0, pourPattern: 1, pauseTime: 20
} as unknown as PlanStage;

/** Lost two seconds in, with a bypass still to come. */
const lost = brew({
    outcome: "lostContact", startedAt: 1000, pouringAt: 0, endedAt: 3000,
    waterTotal: 0, cupTotal: 0, plan: [stage, {...stage, pourNumber: 2}],
    bypass: {volume: 40, temperature: 90, delivered: 0, startedAt: null},
    hasStream: false
});
const finished: StoredBrew = {...lost, finishedUnseen: {cup: 205.5}};

describe("a brew that finished out of sight", () => {
    it("reads a typed weight, with either decimal mark", () => {
        expect(unseenCupFrom(" 204,5 ")).toBe(204.5);
        expect(unseenCupFrom("204.5")).toBe(204.5);
        for (const bad of ["", "0", "-3", "abc", "1.2.3", "20450"]) {
            expect(unseenCupFrom(bad)).toBeNull();
        }
    });

    it("refuses an answer that is not one", () => {
        expect(isFinishedUnseen({})).toBe(true);
        expect(isFinishedUnseen({cup: 200})).toBe(true);
        for (const bad of [null, [], "yes", {cup: 0}, {cup: "200"}]) {
            expect(isFinishedUnseen(bad)).toBe(false);
        }
    });

    it("is only asked about a lost brew with a plan to fill it from", () => {
        expect(canFinishUnseen(lost)).toBe(true);
        expect(canFinishUnseen({...lost, plan: []})).toBe(false);
        expect(canFinishUnseen({...lost, outcome: "cancelled"})).toBe(false);
    });

    it("fills water and time from the plan, bypass included, and the cup from the user", () => {
        const logged = withPlannedFigures(finished);
        expect(logged.waterTotal).toBe(240);
        expect(logged.cupTotal).toBe(205.5);
        expect(logged.endedAt - logged.startedAt).toBeGreaterThan(40_000);
        expect(finished.waterTotal).toBe(0);
        expect(withPlannedFigures(lost)).toBe(lost);
    });

    it("never plans less than was measured", () => {
        const logged = withPlannedFigures({...finished, waterTotal: 260, endedAt: 900_000});
        expect(logged.waterTotal).toBe(260);
        expect(logged.endedAt).toBe(900_000);
    });

    it("is a cup, but not a measured one", () => {
        expect(countsAsBrewed(lost)).toBe(false);
        expect(countsAsBrewed(finished)).toBe(true);
        expect(isMeasured(finished)).toBe(false);
    });

    it("can go to Beanconqueror once answered, saying what was planned", () => {
        expect(canHandOff(lost)).toBe(false);
        expect(canHandOff(finished)).toBe(true);
        expect(canHandOff({...finished, beverageKind: "tea"})).toBe(false);
        const envelope = buildEnvelope(finished, []);
        expect(envelope.brew.waterIn.value).toBe(240);
        expect(envelope.brew.beverageOut.value).toBe(206);
        expect(envelope.brew.note).toContain("the recipe's plan, not measured");
        expect(envelope.brew.note).toContain("entered by hand");
        expect(envelope.imported.params.planned).toEqual(["waterIn", "brewTime"]);
        expect(brewNote({...lost, finishedUnseen: {}})).toContain("The cup was not weighed.");
        expect(brewNote(lost)).not.toContain("not measured");
    });

    it("survives a backup, and a bad one costs the record", () => {
        expect(reviveBrew(JSON.parse(JSON.stringify(finished)))?.finishedUnseen)
            .toEqual({cup: 205.5});
        expect(reviveBrew(JSON.parse(JSON.stringify(lost)))).not.toHaveProperty("finishedUnseen");
        expect(reviveBrew({...finished, finishedUnseen: {cup: -1}})).toBeNull();
    });
});
