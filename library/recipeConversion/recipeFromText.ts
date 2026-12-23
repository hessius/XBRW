/**
 * A recipe the editor can open, from text: read off a picture, or copied, or on a page.
 *
 * The rule throughout: a value is either read, or it is on the list of things
 * to check. Nothing is quietly converted, rounded or filled in, because the
 * next stops after the editor are a machine and a genuine card.
 */

import {blankRecipe} from "@/library/newRecipe";
import {
    BYPASS_DEFAULT_TEMPERATURE, BYPASS_VOLUME, clampBypassVolume, isUsableBypassTemp
} from "@/library/bypassLimits";
import {
    COFFEE_POUR_PAUSE, FLOW_RATE, GRIND_RPM, MAX_TEA_POURS, TEA_POUR_PAUSE, TEA_POUR_VOLUME
} from "@/library/cardLimits";
import type {MachineModel} from "@/library/machine/machineModel";
import Pour, {AGITATION, POUR_PATTERN} from "@/library/Pour";
import Recipe from "@/library/Recipe";
import {MAX_NAME, stagesAddUpTo} from "@/library/recipeIdentity";
import {clampCelsius, toDisplay, unitSuffix, type TemperatureUnit} from "@/library/units";
import {
    readAside, readBrewer, readDose, readGrind, readMachine, readName, readRatio, readRpm,
    readsAsTea, readTemperature, readTemperatureNear, readWater, type Reading
} from "./readFields";
import {brewPart} from "./brewPart";
import {estimateGrind} from "./grindEstimate";
import {readSteps, type Step} from "./readSteps";
import {toRows, type TextLine} from "./textLines";

export type Beverage = "coffee" | "tea";

/** Where the text came from. Kept as the recipe's own `source`. */
export type ConversionSource = "photo" | "text" | "website" | "pdf";

/** What to call it in a sentence. */
export const SOURCE_NOUN: Record<ConversionSource, string> = {
    photo: "picture", text: "text", website: "page", pdf: "PDF"
};

export type RecipeReading = {
    recipe: Recipe;
    beverage: Beverage;
    /** What to look at before trusting the recipe, in the order the editor shows it. */
    checks: string[];
};

type Options = {
    /** The xBloom this phone is set up for: a grind number only means something on one. */
    machineModel: MachineModel;
    temperatureUnit: TemperatureUnit;
    /** Defaults to a photo. */
    source?: ConversionSource;
    /** What the recipe is called, where that is known apart from the text. */
    name?: string;
    /** The user's answer, once they have corrected what the text suggested. */
    beverage?: Beverage;
};

const MODEL_NAME: Record<MachineModel, string> = {studio: "Studio", original: "Original"};
const DEFAULT_FLOW = 30;
const DEFAULT_COFFEE_TEMPERATURE = 93;
const DEFAULT_TEA_TEMPERATURE = 85;

type Volumes = {volumes: number[]; sure: boolean};

function increments(steps: readonly Step[], unmarked: "add" | "total"): number[] {
    let poured = 0;
    return steps.map((step) => {
        const amount = step.volume ?? 0;
        const added = (step.mode ?? unmarked) === "total" ? amount - poured : amount;
        poured += added;
        return added;
    });
}

function close(a: number, b: number): boolean {
    return Math.abs(a - b) <= Math.max(2, b * 0.02);
}

/**
 * How much each step pours.
 *
 * "60, 120, 240" is three pours of 60, 60 and 120, or 420 ml of water, and
 * guides write both. The total decides when the picture has one. When it does
 * not, the reading that makes a drinkable ratio wins and is never called sure.
 */
function resolveVolumes(steps: readonly Step[], water: number | undefined, dose: number | undefined): Volumes {
    const sum = (values: readonly number[]) => values.reduce((all, value) => all + value, 0);
    const asAdds = increments(steps, "add");
    const asTotals = increments(steps, "total");
    const possible = (values: readonly number[]) => values.every((value) => value > 0);
    const unmarked = steps.some((step) => step.mode === undefined);

    if (steps.length < 2 || !unmarked) return {volumes: asAdds, sure: possible(asAdds)};
    if (!possible(asTotals)) return {volumes: asAdds, sure: possible(asAdds)};
    if (!possible(asAdds)) return {volumes: asTotals, sure: true};
    if (water !== undefined) {
        if (close(sum(asAdds), water)) return {volumes: asAdds, sure: true};
        if (close(sum(asTotals), water)) return {volumes: asTotals, sure: true};
    }
    if (dose !== undefined) {
        const drinkable = (values: readonly number[]) =>
            sum(values) / dose >= 11 && sum(values) / dose <= 19;
        if (drinkable(asAdds) !== drinkable(asTotals)) {
            return {volumes: drinkable(asAdds) ? asAdds : asTotals, sure: false};
        }
    }
    return {volumes: steps.length >= 3 ? asTotals : asAdds, sure: false};
}

/** Seconds of waiting after each step's water stops. */
function resolvePauses(steps: readonly Step[], volumes: readonly number[], flows: readonly number[]): number[] {
    return steps.map((step, index) => {
        if (step.pause !== undefined) return step.pause;
        const pouring = Math.round(volumes[index] / (flows[index] / 10));
        // The next step that pours. "0:10 swirl" in between ends nothing.
        const end = steps[index + 1]?.start;
        if (step.start !== undefined && end !== undefined) {
            return Math.max(0, end - step.start - pouring);
        }
        // A duration on the last step is the drawdown, and the machine is done by then.
        if (step.duration !== undefined && (step.bloom || index < steps.length - 1)) {
            return Math.max(0, step.duration - pouring);
        }
        return 0;
    });
}

function tidy(value: number): string {
    return String(Math.round(value * 10) / 10);
}

function list(items: readonly string[]): string {
    return items.length < 2 ? items.join("")
        : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * The steps of the first brew, where a text goes on to describe another.
 *
 * A clock that goes back, or a bloom after the pours, is a second recipe. Added
 * to the first it would make one brew with twice the water. Two blooms in a row
 * are one recipe: some are written that way.
 */
function firstBrew(steps: readonly Step[]): Step[] {
    const again = steps.findIndex((step, index) => {
        const before = steps.slice(0, index);
        return before.some((earlier) =>
            (step.start !== undefined && earlier.start !== undefined && step.start < earlier.start)
            || (step.bloom && !earlier.bloom && steps[0].bloom)
            || (step.ordinal === 1 && earlier.ordinal !== undefined));
    });
    return again === -1 ? [...steps] : steps.slice(0, again);
}

/**
 * @returns the reading, or null when the text does not describe a brew. One
 * loose number is not a recipe: it takes a step with water in it, or two of
 * the values a recipe is made of.
 */
export function recipeFromText(lines: readonly TextLine[], options: Options): RecipeReading | null {
    const source = options.source ?? "photo";
    const it = SOURCE_NOUN[source];
    const all = toRows(lines);
    const rows = source === "photo" ? all : brewPart(all);
    const {steps: allSteps, rest} = readSteps(rows);
    const beverage = options.beverage ?? (readsAsTea(rows) ? "tea" : "coffee");
    const tea = beverage === "tea";

    const statedDose = readDose(rows);
    const water = readWater(rest);
    const starts = new Set(allSteps.map((step) => step.text));
    const ratio = readRatio(rows, (row) => [...starts].some((text) => text.startsWith(row.clean))
        || /^(?:at\s+)?\d{1,2}:[0-5]\d\b.*\d\s*(?:g|ml)\b/.test(row.clean));
    const wide = readTemperature(rest.map((row) => row.clean).join(" . ")) ?? readTemperatureNear(rows);
    const grind = readGrind(rows);

    // A bloom given as a multiple of the dose, or with no amount at all, still
    // happens; a time with no water ("3:00 finished") only marks an ending.
    const described = allSteps.filter((step) =>
        step.volume !== undefined || step.remaining || step.timesDose !== undefined || (tea ? step.ordinal !== undefined || step.duration !== undefined : step.bloom));

    const steps = firstBrew(described);

    const known = [statedDose, water, ratio, wide, grind].filter((value) => value !== undefined).length;
    if (!steps.some((step) => step.volume !== undefined || tea) && known < 2) return null;

    const checks: string[] = [];
    const filledIn: string[] = [];
    const recipe = blankRecipe(beverage);
    recipe.source = source;
    recipe.name = (options.name || readName(rows) || "").slice(0, MAX_NAME);

    const temperature = (celsius: number) =>
        `${toDisplay(Math.round(celsius), options.temperatureUnit)} ${unitSuffix(options.temperatureUnit)}`;

    // Water first: with no dose in the picture, the dose comes from it.
    const doseHint = statedDose ?? (water !== undefined && ratio !== undefined ? water / ratio.value : undefined);
    const bloomDose = doseHint ?? recipe.dosage;
    const expected = water ?? (statedDose !== undefined && ratio !== undefined
        ? statedDose * ratio.value : undefined);
    const measured: Step[] = [];
    for (const step of steps) {
        if (step.volume !== undefined) measured.push(step);
        else if (step.remaining && !tea) {
            // Its running total is the whole brew. With no total it pours nothing,
            // and the check below says why.
            if (expected !== undefined) measured.push({...step, volume: expected, mode: "total"});
        } else measured.push({...step, volume: Math.round(bloomDose * (step.timesDose ?? 2)), mode: "add"});
    }
    const lost = measured.length < steps.length;
    const resolved: Volumes = tea
        ? {volumes: measured.map((step) => step.volume ?? 0), sure: true}
        : resolveVolumes(measured, expected, doseHint);
    const volumes = resolved.volumes.map((volume) => Math.max(0, Math.round(volume)));
    const poured = volumes.reduce((all, volume) => all + volume, 0);

    if (statedDose !== undefined) {
        recipe.dosage = Math.round(statedDose);
        if (recipe.dosage !== statedDose) {
            checks.push(`The dose is ${tidy(statedDose)} g in the ${it}. It is ${recipe.dosage} g here, because a dose is a whole number.`);
        }
    } else if (doseHint !== undefined || (ratio !== undefined && poured > 0 && !tea)) {
        recipe.dosage = Math.max(1, Math.round(doseHint ?? poured / ratio!.value));
        checks.push(`No dose was found. ${recipe.dosage} g is worked out from the water and the ratio.`);
    } else {
        filledIn.push(`dose ${recipe.dosage} g`);
    }

    if (steps.length < described.length) {
        checks.push(`The ${it} seems to hold more than one recipe. This is the first one.`);
    }

    if (tea) addTea(recipe, measured, wide, checks, filledIn, temperature, it);
    else addCoffee();

    function addCoffee(): void {
        const flows = measured.map((step) =>
            step.flow !== undefined && step.flow >= FLOW_RATE.min && step.flow <= FLOW_RATE.max
                ? step.flow : DEFAULT_FLOW);
        const pauses = resolvePauses(measured, volumes, flows);
        const stepTemperatures = measured.flatMap((step) => step.temperature ?? []);
        const fallback: Reading | undefined = wide ?? stepTemperatures[0];
        let current = fallback?.value ?? DEFAULT_COFFEE_TEMPERATURE;

        measured.forEach((step, index) => {
            current = step.temperature?.value ?? current;
            recipe.pours.push(new Pour(
                index + 1, volumes[index], clampCelsius(Math.round(current)), flows[index],
                step.agitation ?? AGITATION.ALL_OFF, step.pattern ?? POUR_PATTERN.CENTERED,
                Math.min(pauses[index], COFFEE_POUR_PAUSE.max)));
        });

        if (measured.length === 0) {
            checks.push("No pours were found. Add the stages yourself.");
        } else if (!resolved.sure) {
            checks.push(`The pours were read as ${list(volumes.map(String))} ml. The ${it} does not say whether its figures are each pour or the running total.`);
        }
        if (lost) {
            checks.push(`The ${it} pours "the remaining water" and does not say how much in all. Add that stage yourself.`);
        }
        steps.forEach((step, index) => {
            if (step.volume !== undefined || step.remaining) return;
            checks.push(step.timesDose !== undefined
                ? `Stage ${index + 1} is ${tidy(step.timesDose)} times the dose in the ${it}, so ${volumes[index]} ml.`
                : `Stage ${index + 1} has no amount in the ${it}. ${volumes[index]} ml is twice the dose.`);
        });
        if (expected !== undefined && measured.length > 0 && !close(poured, expected)) {
            checks.push(`The stages add up to ${poured} ml, but the ${it} says ${tidy(expected)} ml. A pour may be missing.`);
        }

        settleRatio();

        if (fallback === undefined) {
            if (measured.length > 0) filledIn.push(temperature(DEFAULT_COFFEE_TEMPERATURE));
        } else if ([fallback, ...stepTemperatures].some((reading) => !reading.sure)) {
            checks.push(`The temperature was read as ${temperature(clampCelsius(fallback.value))}.`);
        }
        const odd = measured.flatMap((step, index) => step.flow !== undefined && step.flow !== flows[index]
            ? [`Stage ${index + 1} flows at ${step.flow / 10} ml/s in the ${it}. xBloom pours at 3.0 to 3.5, so it is 3.0 here.`] : []);
        checks.push(...odd);
        pauses.forEach((pause, index) => {
            if (pause > COFFEE_POUR_PAUSE.max) {
                checks.push(`Stage ${index + 1} waits ${pause} s in the ${it}. The most is ${COFFEE_POUR_PAUSE.max} s.`);
            }
        });
        if (measured.some((step, index) => step.pause === undefined && pauses[index] > 0)) {
            checks.push(`The pauses are worked out from the times in the ${it}, less the time xBloom takes to pour.`);
        }
        if (measured.length > 1 && measured.every((step) =>
            step.pause === undefined && step.start === undefined && step.duration === undefined)) {
            filledIn.push("no pauses between the pours");
        }
        if (measured.length > 0 && measured.every((step) => step.pattern === undefined)) {
            filledIn.push("a centred pour");
        }

        addGrind();
        addAsides();
    }

    function settleRatio(): void {
        if (poured === 0) {
            if (ratio !== undefined) recipe.ratio = ratio.value;
            else if (expected !== undefined) recipe.ratio = Math.round(expected / recipe.dosage);
            else filledIn.push(`ratio 1:${recipe.ratio}`);
            if (ratio !== undefined && !ratio.sure) checks.push(`The ratio was read as 1:${tidy(ratio.value)}.`);
            return;
        }
        const exact = poured / recipe.dosage;
        const half = Math.round(exact * 2) / 2;
        const candidates = [ratio?.value, Math.round(exact), half];
        const fits = candidates.find((value) =>
            value !== undefined && stagesAddUpTo(poured, recipe.dosage * value));
        recipe.ratio = fits ?? Math.round(exact);
        if (fits === undefined) {
            checks.push(`${recipe.dosage} g and ${poured} ml is a ratio of 1:${tidy(exact)}. It is 1:${recipe.ratio} here, so the stages need AUTO FIX or a change by hand.`);
        } else if (ratio !== undefined && Math.abs(ratio.value - fits) >= 0.5) {
            checks.push(`The ${it} says 1:${tidy(ratio.value)}, but its dose and pours make 1:${tidy(fits)}.`);
        }
    }

    function addGrind(): void {
        const named = readMachine(rows);
        const mine = MODEL_NAME[options.machineModel];
        if (grind?.kind === "xbloom" && (named === undefined || named === options.machineModel)) {
            recipe.grindSize = grind.value;
            if (named === undefined) {
                checks.push(`Grind ${grind.value} is used as an xBloom ${mine} setting. The ${it} does not say which grinder it is for.`);
            }
        } else if (grind?.kind === "xbloom" && named !== undefined) {
            checks.push(`Grind ${grind.value} in the ${it} is for an xBloom ${MODEL_NAME[named]} and does not convert to your ${mine}. It is ${recipe.grindSize} here.`);
        } else if (grind?.kind === "words") {
            const estimate = estimateGrind(grind.text, options.machineModel);
            if (estimate !== undefined) recipe.grindSize = estimate;
            checks.push(estimate === undefined
                ? `The ${it} says grind "${grind.text}", which does not convert to xBloom. It is ${recipe.grindSize} here.`
                : `The ${it} says grind "${grind.text}". ${estimate} is an estimate for your ${mine}, so adjust it to taste.`);
        } else {
            filledIn.push(`grind ${recipe.grindSize}`);
        }

        const rpm = readRpm(rows);
        if (rpm === undefined) return;
        if (rpm >= GRIND_RPM.min && rpm <= GRIND_RPM.max) recipe.grindRPM = rpm;
        else checks.push(`The ${it} says ${rpm} rpm. The range is ${GRIND_RPM.min} to ${GRIND_RPM.max}, so it is ${recipe.grindRPM} here.`);
    }

    function addAsides(): void {
        const bypass = readAside(rows, "bypass");
        if (bypass !== undefined) {
            const last = recipe.pours[recipe.pours.length - 1]?.temperature;
            recipe.bypassEnabled = true;
            recipe.bypassVolume = clampBypassVolume(bypass);
            recipe.bypassTemp = isUsableBypassTemp(last) ? last : BYPASS_DEFAULT_TEMPERATURE;
            checks.push(bypass > BYPASS_VOLUME.max
                ? `The ${it} says ${tidy(bypass)} ml of bypass water. The most is ${BYPASS_VOLUME.max} ml.`
                : `Bypass is on, with ${recipe.bypassVolume} ml at ${temperature(recipe.bypassTemp)}.`);
        }
        const ice = readAside(rows, "ice");
        if (ice !== undefined) {
            checks.push(`The ${it} uses ${tidy(ice)} g of ice. That is not part of the recipe here.`);
        }
        const brewer = readBrewer(rows);
        if (brewer !== undefined) {
            checks.push(`The ${it} is for another brewer (${brewer.toUpperCase()}). The cup is set to OMNI.`);
        }
    }

    if (filledIn.length > 0) {
        checks.push(`Not in the ${it}, so filled in: ${list(filledIn)}.`);
    }
    return {recipe, beverage, checks};
}

/**
 * Tea is a different recipe: up to three steeps of at most 90 ml, and a ratio
 * that follows from them.
 */
function addTea(recipe: Recipe, steps: readonly Step[], wide: Reading | undefined,
                checks: string[], filledIn: string[], temperature: (celsius: number) => string,
                it: string): void {
    const kept = steps.slice(0, MAX_TEA_POURS);
    const fallback = wide ?? kept.flatMap((step) => step.temperature ?? [])[0];
    let current = fallback?.value ?? DEFAULT_TEA_TEMPERATURE;
    const smaller: string[] = [];

    kept.forEach((step, index) => {
        current = step.temperature?.value ?? current;
        const stated = step.volume;
        // `timesDose` and "no amount" both arrive as a figure made from the dose,
        // which means nothing for a steep.
        const read = stated !== undefined && step.mode !== "add" ? Math.round(stated) : TEA_POUR_VOLUME.max;
        const volume = Math.min(read, TEA_POUR_VOLUME.max);
        if (volume !== read) smaller.push(`${read} ml`);
        const steep = step.pause ?? step.duration ?? 0;
        recipe.pours.push(new Pour(
            index + 1, volume, clampCelsius(Math.round(current)), DEFAULT_FLOW,
            AGITATION.ALL_OFF, POUR_PATTERN.CENTERED, Math.min(steep, TEA_POUR_PAUSE.max)));
        if (steep === 0) checks.push(`Steep ${index + 1} has no time in the ${it}.`);
        else if (steep > TEA_POUR_PAUSE.max) {
            checks.push(`Steep ${index + 1} is ${steep} s in the ${it}. The most is ${TEA_POUR_PAUSE.max} s.`);
        }
    });

    if (recipe.pours.length === 0) checks.push("No steeps were found. Add them yourself.");
    else recipe.fixRatio();
    if (smaller.length > 0) {
        checks.push(`The ${it} uses ${list(smaller)}. A tea steep holds at most ${TEA_POUR_VOLUME.max} ml, so use less leaf or expect a stronger cup.`);
    }
    if (steps.length > kept.length) {
        checks.push(`The ${it} has ${steps.length} steeps. A tea recipe holds ${MAX_TEA_POURS}, so the rest are left out.`);
    }
    if (fallback === undefined) filledIn.push(temperature(DEFAULT_TEA_TEMPERATURE));
    else if (!fallback.sure) checks.push(`The temperature was read as ${temperature(fallback.value)}.`);
}
