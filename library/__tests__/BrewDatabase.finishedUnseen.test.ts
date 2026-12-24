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

function record(extra: Partial<BrewRecord> = {}): BrewRecord {
    return {
        id: "done", recipeUuid: "r1", recipeName: "Morning", accent: "#ff8800",
        startedAt: 1000, pouringAt: 1100, endedAt: 201_100, outcome: "done",
        failure: null, pours: 2, waterTotal: 180, cupTotal: 170, heldSeconds: 0,
        ...extra
    };
}

describe("finishing a brew the app lost", () => {
    it("counts and rates it without moving the measured averages", () => {
        const database = new BrewDatabase();
        database.insert(record(), []);
        database.insert(record({
            id: "lost", outcome: "lostContact", startedAt: 5000, pouringAt: 5100,
            endedAt: 6100, waterTotal: 3, cupTotal: 0
        }), []);
        expect(database.summaryFor("r1")).toMatchObject({times: 1, abandoned: 1});

        database.finishUnseen("lost", {cup: 205});
        database.judge("lost", {rating: 4});

        expect(database.get("lost")).toMatchObject({
            outcome: "lostContact", waterTotal: 3, cupTotal: 0, finishedUnseen: {cup: 205}
        });
        expect(database.summaryFor("r1")).toMatchObject({
            times: 2, abandoned: 0, lastAt: 5000, rated: 1, avgRating: 4,
            measured: 1, meanCupMl: 170, timed: 1, meanBrewSeconds: 200
        });
    });

    it("can be taken back, and is refused for a brew the app saw end", () => {
        const database = new BrewDatabase();
        database.insert(record(), []);
        database.insert(record({id: "lost", outcome: "lostContact", finishedUnseen: {}}), []);
        expect(database.get("lost")).toHaveProperty("finishedUnseen", {});

        database.finishUnseen("lost", null);
        database.finishUnseen("done", {});

        expect(database.get("lost")).not.toHaveProperty("finishedUnseen");
        expect(database.get("done")).not.toHaveProperty("finishedUnseen");
        expect(database.summaryFor("r1").times).toBe(1);
    });
});
