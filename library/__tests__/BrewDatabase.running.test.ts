import BrewDatabase from "@/library/BrewDatabase";
import type {BrewRecord} from "@/library/brew/BrewRecord";
import {createTestDatabase, type FakeSQLiteDatabase} from "@/test-utils/sqlite";

let mockBacking: FakeSQLiteDatabase;

jest.mock("expo-sqlite", () => ({
    openDatabaseSync: () => mockBacking
}));

beforeEach(() => {
    mockBacking = createTestDatabase();
});

const samples = [{at: 0, water: 1, cup: 0, pour: 1}, {at: 100, water: 2, cup: 1, pour: 1}];

function record(extra: Partial<BrewRecord> = {}): BrewRecord {
    return {
        id: "running", recipeUuid: "r1", recipeName: "Morning", accent: "#ff8800",
        startedAt: 1000, pouringAt: 1100, endedAt: 1200, outcome: "lostContact",
        failure: null, pours: 2, waterTotal: 2, cupTotal: 1, heldSeconds: 0, ...extra
    };
}

describe("a brew the app was closed on", () => {
    it("stays out of the history while it runs, and goes in at the next launch", () => {
        const database = new BrewDatabase();
        database.keepRun(record({waterTotal: 1}), []);
        database.keepRun(record(), samples);
        expect(database.all()).toHaveLength(0);

        const next = new BrewDatabase();
        expect(next.recoverRuns()).toMatchObject([{record: {id: "running", waterTotal: 2}, machineId: ""}]);
        expect(next.get("running")).toMatchObject({outcome: "lostContact", hasStream: true});
        expect(next.samples("running")).toEqual(samples);
        expect(next.recoverRuns()).toEqual([]);
    });

    it("is not put back once its ending was written", () => {
        const database = new BrewDatabase();
        database.keepRun(record(), samples);
        database.insert(record({outcome: "done"}), samples);
        expect(database.recoverRuns()).toEqual([]);
        expect(database.all()).toHaveLength(1);
        expect(database.get("running")?.outcome).toBe("done");

        database.keepRun(record({id: "other"}), []);
        database.clearRun("other");
        expect(database.recoverRuns()).toEqual([]);
    });

    it("keeps one row per brew, so two machines never overwrite each other", () => {
        const database = new BrewDatabase();
        database.keepRun(record({id: "a"}), [], "home");
        database.keepRun(record({id: "b"}), [], "work");
        database.keepRun(record({id: "a"}), samples, "home");
        database.keepRun(record({id: "c"}), [], "cafe");
        database.clearRun("b");
        expect(database.recoverRuns().map(({record: {id}, machineId}) => [id, machineId]).sort())
            .toEqual([["a", "home"], ["c", "cafe"]]);
        expect(database.samples("a")).toEqual(samples);
    });

    it("recovers the row of a version that kept a single brew", () => {
        mockBacking.execSync("CREATE TABLE brew_running (id INTEGER PRIMARY KEY NOT NULL, "
            + "record TEXT NOT NULL, stream TEXT NOT NULL);");
        mockBacking.runSync("INSERT INTO brew_running (id, record, stream) VALUES (1, ?, '');",
            [JSON.stringify(record({id: "older"}))]);
        const database = new BrewDatabase();
        database.keepRun(record({id: "newer"}), [], "home");
        expect(database.recoverRuns()).toMatchObject([
            {record: {id: "older"}, machineId: ""}, {record: {id: "newer"}, machineId: "home"}
        ]);
    });

    it("gives up on a row it cannot read", () => {
        const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
        const database = new BrewDatabase();
        mockBacking.runSync(
            "INSERT INTO brew_running (id, record, stream) VALUES (1, '{', '');", []);
        expect(database.recoverRuns()).toEqual([]);
        expect(database.recoverRuns()).toEqual([]);
        expect(warn).toHaveBeenCalledTimes(1);
        warn.mockRestore();
    });
});

it("keeps contact gaps, and leaves such a brew out of the average time only", () => {
    const database = new BrewDatabase();
    const contactGaps = [{from: 0, to: 20_000}];
    database.insert(record({id: "a", outcome: "done", cupTotal: 200, endedAt: 101_100}), []);
    database.insert(record({
        id: "b", outcome: "done", cupTotal: 100, endedAt: 301_100, contactGaps
    }), []);
    expect(database.get("a")).not.toHaveProperty("contactGaps");
    expect(database.get("b")).toMatchObject({contactGaps});
    expect(database.summaryFor("r1")).toMatchObject({
        measured: 2, meanCupMl: 150, timed: 1, meanBrewSeconds: 100
    });
});
