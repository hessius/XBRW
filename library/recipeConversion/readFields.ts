/**
 * The values that belong to a whole recipe: dose, water, ratio, grind and so on.
 *
 * Each reader answers one question of the text and says nothing when it cannot,
 * so a caller can tell "not in the picture" from a default. Nothing is guessed
 * here except where a result carries `sure: false`.
 */

import {valuesNear, type TextRow} from "./textLines";

const NUMBER = "(\\d+(?:\\.\\d+)?)";
export const GRAMS = "(?:g|gr|gm|grams?)\\b";
export const WATER_UNIT = "(?:ml|cc|g|gr|gm|grams?)\\b";

/** A dose anyone brews one cup or pot with. Anything more is a bag's weight. */
const DOSE_BAND = {min: 3, max: 60};
/** Weakest and strongest ratio believed without a label. */
const PLAUSIBLE_RATIO = {min: 8, max: 22};

export type Reading = {value: number; sure: boolean};
export type TemperatureReading = Reading & {
    /** Where in the text it was found, so a step's own temperature stays with it. */
    raw: string;
};

function within(value: number, band: {min: number; max: number}): boolean {
    return value >= band.min && value <= band.max;
}

function firstNumber(texts: readonly string[], pattern: RegExp): number | undefined {
    for (const text of texts) {
        const match = pattern.exec(text);
        if (match !== null) return Number(match[1]);
    }
    return undefined;
}

/** "15 g : 240 g", "18g/300ml", "15 g coffee to 250 g water". */
function dosePair(text: string): {dose: number; water: number} | undefined {
    const pair = new RegExp(
        `${NUMBER}\\s*${GRAMS}[^\\d]{0,24}?(?::|/|\\bto\\b|\\bin\\b|\\bx\\b|-|,|\\||&|\\band\\b|\\bcoffee\\b)[^\\d]{0,16}${NUMBER}\\s*${WATER_UNIT}`
    ).exec(text);
    if (pair === null) return undefined;
    const dose = Number(pair[1]);
    const water = Number(pair[2]);
    return within(dose, DOSE_BAND) && within(water / dose, PLAUSIBLE_RATIO)
        ? {dose, water} : undefined;
}

const DOSE_WORD = "(?:dose|dosage|coffee|beans?|grounds|tea|leaf|leaves)";

export function readDose(rows: readonly TextRow[]): number | undefined {
    const labelled = new RegExp(
        `\\b${DOSE_WORD}(?:\\s+(?:dose|amount|weight|in))?\\s*[:=-]?\\s*${NUMBER}\\s*${GRAMS}`);
    const trailing = new RegExp(
        `${NUMBER}\\s*${GRAMS}\\s*(?:of\\s+)?((?:[a-z-]+\\s+){0,2})${DOSE_WORD}\\b`);
    for (const {clean} of rows) {
        const match = labelled.exec(clean);
        if (match !== null && within(Number(match[1]), DOSE_BAND)) return Number(match[1]);
        const after = trailing.exec(clean);
        if (after !== null && !/water|pour|over/.test(after[2])
            && within(Number(after[1]), DOSE_BAND)) return Number(after[1]);
    }
    const near = firstNumber(
        valuesNear(rows, new RegExp(`^${DOSE_WORD}\\b`)), new RegExp(`^${NUMBER}\\s*${GRAMS}`));
    if (near !== undefined && within(near, DOSE_BAND)) return near;
    for (const {clean} of rows) {
        const pair = dosePair(clean);
        if (pair !== undefined) return pair.dose;
    }
    return undefined;
}

/** All the water a recipe pours. `rows` must leave the steps out: a bloom is water too. */
export function readWater(rows: readonly TextRow[]): number | undefined {
    const word = "(?:total(?:\\s+(?:water|brew|volume|weight))?|(?:brew\\s+)?water(?:\\s+(?:amount|weight|volume))?|brew volume)";
    const labelled = new RegExp(`\\b${word}\\s*[:=-]?\\s*${NUMBER}\\s*${WATER_UNIT}`);
    const trailing = new RegExp(`${NUMBER}\\s*${WATER_UNIT}\\s*(?:of\\s+)?(?:[a-z-]+\\s+){0,2}(?:water|total)\\b`);
    const enough = (value: number) => value >= 60 && value <= 2000;
    for (const pattern of [labelled, trailing]) {
        for (const {clean} of rows) {
            const match = pattern.exec(clean);
            if (match !== null && enough(Number(match[1]))) return Number(match[1]);
        }
    }
    const near = firstNumber(
        valuesNear(rows, new RegExp(`^${word}$`)), new RegExp(`^${NUMBER}\\s*${WATER_UNIT}`));
    if (near !== undefined && enough(near)) return near;
    for (const {clean} of rows) {
        const pair = dosePair(clean);
        if (pair !== undefined) return pair.water;
    }
    return undefined;
}

/**
 * The stated ratio.
 *
 * "1:15" is also a time, so without the word "ratio" it is only believed when
 * it is not on a row that starts a step, and it is never called sure.
 */
export function readRatio(
    rows: readonly TextRow[], isStep: (row: TextRow) => boolean
): Reading | undefined {
    const ratio = /(?:^|[^\d:.])1\s*[:/]\s*(\d{1,2}(?:\.\d+)?)(?![\d:])/;
    for (const {clean} of rows) {
        if (!/\bratio\b/.test(clean)) continue;
        const match = ratio.exec(clean);
        if (match !== null && Number(match[1]) >= 5) return {value: Number(match[1]), sure: true};
    }
    const near = firstNumber(valuesNear(rows, /^(?:brew\s+)?ratio$/), ratio);
    if (near !== undefined && near >= 5) return {value: near, sure: true};
    for (const row of rows) {
        if (isStep(row)) continue;
        const match = ratio.exec(row.clean);
        if (match !== null && within(Number(match[1]), PLAUSIBLE_RATIO)) {
            return {value: Number(match[1]), sure: false};
        }
    }
    return undefined;
}

function toCelsius(value: number, unit: string | undefined): number | undefined {
    const celsius = unit === "f" || (unit === undefined && value > 120)
        ? (value - 32) * 5 / 9 : value;
    return celsius >= 39 && celsius <= 100.5 ? celsius : undefined;
}

/** The first temperature in a piece of text, in Celsius. */
export function readTemperature(text: string): TemperatureReading | undefined {
    const range = /(\d{2,3})\s*(?:°\s*[cf]?)?\s*-\s*(\d{2,3})\s*(?:°\s*([cf])?|([cf])\b)/.exec(text);
    if (range !== null) {
        const middle = toCelsius((Number(range[1]) + Number(range[2])) / 2, range[3] ?? range[4]);
        if (middle !== undefined) return {value: middle, sure: false, raw: range[0]};
    }
    const single = /(\d{2,3}(?:\.\d+)?)\s*(?:°\s*([cf])?|deg(?:rees?)?\s*([cf])?|([cf])\b)/g;
    for (const match of text.matchAll(single)) {
        const unit = match[2] ?? match[3] ?? match[4];
        const value = toCelsius(Number(match[1]), unit);
        if (value !== undefined) return {value, sure: unit !== undefined, raw: match[0]};
    }
    const bare = /\btemp(?:erature)?\.?\s*[:=-]?\s*(\d{2,3})(?!\s*(?:g|ml|s)\b|[\d:])/.exec(text);
    if (bare !== null) {
        const value = toCelsius(Number(bare[1]), undefined);
        if (value !== undefined) return {value, sure: false, raw: bare[0]};
    }
    const boiling = /\b(?:off[- ]the[- ]boil|just boiled|boiling)\b/.exec(text);
    return boiling === null ? undefined : {value: 99, sure: false, raw: boiling[0]};
}

export function readTemperatureNear(rows: readonly TextRow[]): TemperatureReading | undefined {
    for (const value of valuesNear(rows, /^(?:water\s+)?temp(?:erature)?\b/)) {
        const reading = readTemperature(`temp ${value}`);
        if (reading !== undefined) return reading;
    }
    return undefined;
}

/**
 * Grinders whose numbers mean nothing on an xBloom.
 *
 * The two xBloom scales do not convert into each other, let alone from these,
 * so a setting for one is reported and never used.
 */
const OTHER_GRINDER = /\b(?:comandante|c40|1zpresso|zp6|k-?ultra|k-?max|j-?ultra|timemore|c2|c3|ode|ek-?43|encore|virtuoso|baratza|fellow|niche|df64|kingrinder|k6|mahlkonig|wilfa|eureka|lagom|pietro|clicks?|microns?|µm|um)\b/;

export type GrindReading =
    | {kind: "xbloom"; value: number}
    /** A setting for another grinder, or a word like "medium". */
    | {kind: "words"; text: string};

export function readGrind(rows: readonly TextRow[]): GrindReading | undefined {
    const isGrind = /\bgrind(?:er)?\b/;
    for (const [index, row] of rows.entries()) {
        if (!isGrind.test(row.clean) && !OTHER_GRINDER.test(row.clean)) continue;
        const words = row.clean
            .replace(/^.*?\bgrind(?:er)?(?:\s*(?:size|setting|level))?\s*[:=-]?\s*/, "").trim();
        if (OTHER_GRINDER.test(row.clean)) return {kind: "words", text: words || row.clean};
        const number = /\bgrind(?:er)?(?:\s*(?:size|setting|level))?\s*[:=#-]?\s*(\d{1,2})(?![\d.:]|\s*(?:rpm|g|s|sec|ml|%)\b)/
            .exec(row.clean);
        if (number !== null && within(Number(number[1]), {min: 1, max: 80})) {
            return {kind: "xbloom", value: Number(number[1])};
        }
        if (/^(?:extra |very )?(?:medium|fine|coarse)/.test(words)) return {kind: "words", text: words};
        for (const value of valuesNear(rows.slice(Math.max(0, index - 1), index + 2), /^grind(?:er)?(?:\s*(?:size|setting))?$/)) {
            const near = /^(\d{1,2})$/.exec(value);
            if (near !== null && within(Number(near[1]), {min: 1, max: 80})) {
                return {kind: "xbloom", value: Number(near[1])};
            }
        }
    }
    // "Medium-coarse grind", "18 g, finely ground", "grind the beans medium-fine".
    const size = "(?:extra |very )?(?:medium|fine|coarse)(?:ly)?(?:[ /-]+(?:to )?(?:medium|fine|coarse)(?:ly)?)*";
    for (const {clean} of rows) {
        const match = new RegExp(`\\b(${size})[ -]+(?:grind|ground)\\b`).exec(clean)
            ?? new RegExp(`\\bgrind\\b[^.\\d]{0,30}?(?:\\d+\\s*${GRAMS}[^.\\d]{0,30}?)?\\b(${size})\\b`).exec(clean);
        if (match !== null) return {kind: "words", text: match[1]};
    }
    return undefined;
}

export function readRpm(rows: readonly TextRow[]): number | undefined {
    return firstNumber(rows.map((row) => row.clean), /(\d{2,3})\s*rpm\b/);
}

/** Which xBloom the picture names, when it names one. The grind number depends on it. */
export function readMachine(rows: readonly TextRow[]): "studio" | "original" | undefined {
    const text = rows.map((row) => row.clean).join(" ");
    if (/\bxbloom\s+studio\b/.test(text)) return "studio";
    if (/\bxbloom\s+original\b|\boriginal\s+xbloom\b/.test(text)) return "original";
    return undefined;
}

/** A dripper the recipe was written for, when it is not one of xBloom's. */
export function readBrewer(rows: readonly TextRow[]): string | undefined {
    const text = rows.map((row) => row.clean).join(" ");
    const match = /\b(v60|kalita(?: wave)?|chemex|origami|orea|april|aeropress|french press|clever|hario switch|b75|solo dripper)\b/
        .exec(text);
    return match?.[1];
}

export function readsAsTea(rows: readonly TextRow[]): boolean {
    const text = rows.map((row) => row.clean).join(" ");
    const count = (pattern: RegExp) => text.match(pattern)?.length ?? 0;
    const tea = count(/\b(?:tea|oolong|sencha|gyokuro|matcha|pu-?erh|darjeeling|assam|steeps?|steeping|infusions?|gongfu)\b/g);
    const coffee = count(/\b(?:coffee|beans?|bloom|grind(?:er)?|roast(?:ed|er)?|espresso|v60|pour-?over)\b/g);
    return tea > 0 && tea > coffee;
}

/** Water that goes into the cup and not through the coffee, and ice. */
export function readAside(rows: readonly TextRow[], word: "bypass" | "ice"): number | undefined {
    const name = word === "bypass" ? "(?:bypass|dilut\\w+(?:\\s+with)?)" : "ice";
    const texts = rows.map((row) => row.clean);
    return firstNumber(texts, new RegExp(`\\b${name}\\b[^\\d]{0,15}${NUMBER}\\s*${WATER_UNIT}`))
        ?? firstNumber(texts, new RegExp(`${NUMBER}\\s*${WATER_UNIT}\\s*(?:of\\s+)?${name}\\b`));
}

/** The same text without that water, so no step mistakes it for a pour. */
export function withoutAsides(text: string): string {
    const name = "(?:bypass|dilut\\w+(?:\\s+with)?|ice)";
    return text
        .replace(new RegExp(`${NUMBER}\\s*${WATER_UNIT}\\s*(?:of\\s+)?${name}\\b`, "g"), " ")
        .replace(new RegExp(`\\b${name}\\b[^\\d]{0,15}${NUMBER}\\s*${WATER_UNIT}`, "g"), " ");
}

/** The largest words near the top, which on a bag or a card is what it is called. */
export function readName(rows: readonly TextRow[]): string | undefined {
    const generic = /\b(?:recipe|brew(?:ing)?|guide|dose|water|ratio|grind|temp|bloom|pour|stage|step|time|coffee|tea|net|weight|total|method|instructions?|cancel|save|edit|share|back|done)\b/;
    const tops = rows.flatMap((row) => row.cells.map((cell) => cell.y));
    const middle = (Math.min(...tops) + Math.max(...tops)) / 2;
    const cells = rows.flatMap((row) => row.cells)
        // A whole sentence is not what anything is called.
        .filter((cell) => cell.y <= middle && !/\d/.test(cell.text.replace(/\b(?:v60|b75)\b/gi, "")) && cell.text.trim().split(/\s+/).length <= 7
            && (cell.text.match(/\p{L}/gu)?.length ?? 0) >= 4 && !generic.test(cell.clean));
    const tallest = cells.sort((a, b) => b.height - a.height)[0];
    return tallest?.text.trim();
}
