import {recipeFromText, type RecipeReading} from "@/library/recipeConversion/recipeFromText";
import type {TextLine} from "@/library/recipeConversion/textLines";
import {brewProblems} from "@/library/cardLimits";
import {AGITATION, POUR_PATTERN} from "@/library/Pour";

/**
 * Text laid out the way recognition returns it. Each string is a row; ` | `
 * splits a row into cells set at fixed columns.
 */
function page(...rows: string[]): TextLine[] {
    return rows.flatMap((row, index) => row.split(" | ").flatMap((text, column, cells) =>
        text.trim() === "" ? [] : [{
            text, y: 0.05 + index * 0.05, height: 0.03,
            x: 0.05 + column * (0.9 / cells.length), width: 0.7 / cells.length
        }]));
}

function read(lines: TextLine[], options: Partial<Parameters<typeof recipeFromText>[1]> = {}): RecipeReading {
    const reading = recipeFromText(lines, {machineModel: "studio", temperatureUnit: "C", ...options});
    if (reading === null) throw new Error("nothing was read");
    return reading;
}

const volumes = (reading: RecipeReading) => reading.recipe.pours.map((pour) => pour.volume);
const pauses = (reading: RecipeReading) => reading.recipe.pours.map((pour) => pour.pauseTime);
const temperatures = (reading: RecipeReading) => reading.recipe.pours.map((pour) => pour.temperature);

describe("a coffee bag", () => {
    const bag = page(
        "KIAMBU AA", "Dose: 15 g", "Water: 240 g", "Temp: 93°C", "Grind: Medium fine",
        "0:00 Bloom 45 g", "0:45 Pour to 150 g", "1:30 Pour to 240 g", "2:45 Finished");

    it("reads the fields and turns running totals into pours", () => {
        const reading = read(bag);
        expect(reading.recipe.dosage).toBe(15);
        expect(reading.recipe.ratio).toBe(16);
        expect(volumes(reading)).toEqual([45, 105, 90]);
        expect(temperatures(reading)).toEqual([93, 93, 93]);
        expect(reading.recipe.name).toBe("KIAMBU AA");
        expect(brewProblems(reading.recipe)).toEqual([]);
    });

    it("works out pauses from the times, less the pouring", () => {
        expect(pauses(read(bag))).toEqual([30, 10, 0]);
    });

    it("suggests a grind for words, and says it is an estimate", () => {
        const reading = read(bag);
        expect(reading.recipe.grindSize).toBe(42);
        expect(reading.checks.join(" ")).toContain("\"medium fine\". 42 is an estimate for your Studio");
    });
});

describe("waits", () => {
    it("runs a wait to the next pour, past a swirl in between", () => {
        const reading = read(page("15 g coffee | 250 g water", "0:00 Pour 50 g of water to bloom",
            "0:10 - 0:15 Gently swirl", "0:45 - 1:00 Pour up to 100 g total", "1:10 Pour up to 250 g total"));
        expect(volumes(reading)).toEqual([50, 50, 150]);
        expect(pauses(reading)).toEqual([28, 8, 0]);
    });

    it("says so when the picture gives none", () => {
        const reading = read(page("Coffee 20 g", "Water 300 g", "1st pour 120g", "2nd pour 180g"));
        expect(reading.checks.join(" ")).toContain("no pauses between the pours");
    });
});

describe("pours or running totals", () => {
    it("reads unmarked figures as totals when the last one is the water", () => {
        const reading = read(page("15g coffee", "250g water", "0:00 50g", "0:45 150g", "1:30 250g"));
        expect(volumes(reading)).toEqual([50, 100, 100]);
        expect(reading.checks.join(" ")).not.toContain("running total");
    });

    it("reads them as pours when they add up to the water", () => {
        const reading = read(page("15g coffee", "240g water", "Bloom 40g", "Pour 1 80g", "Pour 2 120g"));
        expect(volumes(reading)).toEqual([40, 80, 120]);
    });

    it("asks when nothing decides it", () => {
        const reading = read(page("Bloom 50 g", "0:45 100 g", "1:15 160 g"));
        expect(reading.checks.join(" ")).toContain("running total");
    });

    it("trusts a table's own headings", () => {
        const reading = read(page(
            "Coffee 20 g", "Time | Pour | Total", "0:00 | 60 | 60", "0:40 | 100 | 160", "1:20 | 140 | 300"));
        expect(volumes(reading)).toEqual([60, 100, 140]);
        expect(reading.recipe.ratio).toBe(15);
        expect(pauses(reading)).toEqual([20, 7, 0]);
    });

    it("says so when a pour seems to be missing", () => {
        const reading = read(page("Dose 15 g", "Water 240 g", "Bloom 45 g", "Second pour add 100 g"));
        expect(reading.checks.join(" ")).toContain("A pour may be missing");
    });
});

describe("temperature", () => {
    it("takes Fahrenheit", () => {
        expect(temperatures(read(page("15g coffee", "Water 200°F", "Bloom 45g", "Pour 2 195 g")))).toEqual([93, 93]);
    });

    it("keeps a stage's own temperature with the stage", () => {
        const reading = read(page("Dose 15 g", "Pour 1 60 ml 94°C", "Pour 2 90 ml 90°C", "Pour 3 90 ml 88°C"));
        expect(temperatures(reading)).toEqual([94, 90, 88]);
    });

    it("flags a range and the boil", () => {
        expect(read(page("15g coffee", "92-94°C", "Bloom 45g")).checks.join(" ")).toContain("read as 93 °C");
        const boil = read(page("15g coffee", "Water just off the boil", "Bloom 45g"));
        expect(temperatures(boil)).toEqual([99]);
        expect(boil.checks.join(" ")).toContain("read as 99 °C");
    });
});

describe("grind", () => {
    const steps = ["15g coffee", "93°C", "Bloom 45g", "Pour 2 195g"];

    it("uses an xBloom number for the same machine", () => {
        const reading = read(page("xBloom Studio", "Grind size 52", ...steps));
        expect(reading.recipe.grindSize).toBe(52);
        expect(reading.checks.join(" ")).not.toContain("52");
    });

    it("never carries a number from the other xBloom", () => {
        const reading = read(page("xBloom Original", "Grind size 26", ...steps));
        expect(reading.recipe.grindSize).toBe(65);
        expect(reading.checks.join(" ")).toContain("does not convert to your Studio");
    });

    it("never carries another grinder's clicks", () => {
        const reading = read(page("Grind: 24 clicks Comandante", ...steps));
        expect(reading.recipe.grindSize).toBe(65);
        expect(reading.checks.join(" ")).toContain("24 clicks comandante");
    });

    it("asks about a number with no grinder named", () => {
        expect(read(page("Grind 55", ...steps)).checks.join(" ")).toContain("does not say which grinder");
    });
});

describe("the rest of a recipe", () => {
    it("reads one running sentence", () => {
        const reading = read(page(
            "Use 18g of coffee and 300g water at 94°C.",
            "Bloom with 50g for 45s, then pour to 180g, then pour to 300g."));
        expect(volumes(reading)).toEqual([50, 130, 120]);
        expect(pauses(reading)[0]).toBe(28);
        expect(reading.recipe.dosage).toBe(18);
    });

    it("reads labels set under their values", () => {
        const reading = read(page("15g | 1:16 | 93°C", "Dose | Ratio | Temp", "Bloom 45 g", "Pour 2 195 g"));
        expect([reading.recipe.dosage, reading.recipe.ratio]).toEqual([15, 16]);
        expect(temperatures(reading)).toEqual([93, 93]);
    });

    it("mends digits read as letters, and decimal commas", () => {
        const reading = read(page("Dose l5 g", "Ratio 1:15,5", "9O°C", "Bloom 32 g", "Pour 2 200 g"));
        expect([reading.recipe.dosage, reading.recipe.ratio]).toEqual([15, 15.5]);
        expect(temperatures(reading)).toEqual([90, 90]);
    });

    it("keeps bypass and ice out of the pours", () => {
        const reading = read(page("15g coffee", "Bloom 45g", "Pour 2 105g", "Bypass 60 ml", "Ice 80 g"));
        expect(volumes(reading)).toEqual([45, 105]);
        expect([reading.recipe.bypassEnabled, reading.recipe.bypassVolume]).toEqual([true, 60]);
        expect(reading.checks.join(" ")).toContain("80 g of ice");
    });

    it("reads pattern, agitation, flow and pause", () => {
        const reading = read(page("Dose 15 g",
            "Pour 1 60 ml 3.5 ml/s spiral pause 20 s agitation after", "Pour 2 180 ml 3.0 ml/s circular"));
        const [first, second] = reading.recipe.pours;
        expect([first.flowRate, first.pourPattern, first.pauseTime, first.agitation])
            .toEqual([35, POUR_PATTERN.SPIRAL, 20, AGITATION.BEFORE_OFF_AFTER_ON]);
        expect(second.pourPattern).toBe(POUR_PATTERN.CIRCULAR);
    });

    it("sizes a bloom given as a multiple of the dose", () => {
        const reading = read(page("Dose 15 g", "Bloom with 3x water", "Pour to 240 g"));
        expect(volumes(reading)).toEqual([45, 195]);
        expect(reading.checks.join(" ")).toContain("3 times the dose");
    });

    it("does not take a time for a ratio, or a bag's weight for a dose", () => {
        const reading = read(page("Coffee 250 g", "0:00 Bloom 45 g", "1:15 pour 195 g"));
        expect(reading.recipe.dosage).toBe(15);
        expect(reading.checks.join(" ")).toContain("dose 15 g");
        expect(reading.checks.join(" ")).not.toContain("1:15");
    });

    it("shows a ratio that does not come out even", () => {
        const reading = read(page("15g coffee", "250g water", "Bloom 50g", "Pour 2 200g"));
        expect(reading.recipe.ratio).toBe(17);
        expect(reading.recipe.isPourVolumeValid()).toBe(false);
        expect(reading.checks.join(" ")).toContain("1:16.7");
    });
});

describe("tea", () => {
    const tea = page("Alishan Oolong", "5 g tea", "95°C", "1st steep 45s", "2nd steep 60s", "3rd steep 90s", "4th steep 120s");

    it("becomes a tea recipe with steep times", () => {
        const reading = read(tea);
        expect(reading.beverage).toBe("tea");
        expect(reading.recipe.isTea()).toBe(true);
        expect(volumes(reading)).toEqual([90, 90, 90]);
        expect(pauses(reading)).toEqual([45, 60, 90]);
        expect(reading.checks.join(" ")).toContain("4 steeps");
        expect(brewProblems(reading.recipe)).toEqual([]);
    });

    it("follows the user when they say otherwise", () => {
        expect(read(tea, {beverage: "coffee"}).recipe.isTea()).toBe(false);
    });
});

describe("a picture with no recipe", () => {
    it.each([
        [[]],
        [["Hello world"]],
        [["Net weight 250 g", "Roasted 12.11.2026"]],
        [["Meeting at 10:30", "Room 15"]]
    ])("%j reads as nothing", (rows) => {
        expect(recipeFromText(page(...rows), {machineModel: "studio", temperatureUnit: "C"})).toBeNull();
    });
});
