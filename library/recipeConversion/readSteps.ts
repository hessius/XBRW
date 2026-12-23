/**
 * The pours, read out of rows of text.
 *
 * A step starts at a marker (a time, "Bloom", "Pour 2", "Add 60 g") and owns
 * the text up to the next one, because guides put a step's wait or temperature
 * on the line under it as often as beside it.
 */

import {AGITATION, POUR_PATTERN} from "@/library/Pour";
import {
    readTemperature, withoutAsides, WATER_UNIT, type TemperatureReading
} from "./readFields";
import type {TextCell, TextRow} from "./textLines";

export type Step = {
    text: string;
    /** Seconds from the start of the brew. */
    start?: number;
    bloom: boolean;
    ordinal?: number;
    volume?: number;
    /** Whether the figure is this pour or the scale's reading after it. */
    mode?: "add" | "total";
    /** "The remaining water", which has no volume until the total is known. */
    remaining?: boolean;
    /** "2x the dose", which has no volume until the dose is known. */
    timesDose?: number;
    /** A wait after the water stops, as written. */
    pause?: number;
    /** The whole step, water included: "bloom for 45 s". */
    duration?: number;
    temperature?: TemperatureReading;
    /** Tenths of a millilitre a second, as the card stores it. */
    flow?: number;
    pattern?: number;
    agitation?: number;
};

const TIME = /(?:^|[^\d:])(\d{1,2}):([0-5]\d)(?![\d:])/;
const ORDINAL_WORDS = ["first", "second", "third", "fourth", "fifth", "sixth"];
const STEP_NOUN = "(?:pour|stage|step|steep|infusion)";
const REMAINING = /\b(?:remaining|remainder|rest of the) (?:of the )?(?:hot )?(?:water|\d)|\bthe (?:rest|remainder)\b/;
const FIELD = /^(?:dose|dosage|coffee|beans?|ratio|(?:brew )?water|total|grind(?:er)?|brew(?:ing)? time|yield|brewer|dripper|filter|recipe|notes?|bypass|ice)\b/;

type Marker = {start?: number; bloom: boolean; ordinal?: number; verb: boolean};

function seconds(match: RegExpExecArray): number {
    return Number(match[1]) * 60 + Number(match[2]);
}

function markerOf(clause: string): Marker | undefined {
    const timed = /^(?:at\s+|@\s*)?(\d{1,2}):([0-5]\d)(?![\d:])/.exec(clause);
    const bloom = /^(?:(?:the|first|second|1st|2nd)\s+)*(?:bloom(?:ing)?|pre-?infus\w*|pre-?wet)\b/.test(clause)
        || (timed !== null && /\bbloom/.test(clause));
    const numbered = new RegExp(`\\b${STEP_NOUN}\\s*#?\\s*(\\d)(?!\\d|\\s*(?:ml|g|s)\\b|[.:]\\d)`).exec(clause)
        ?? new RegExp(`\\b(\\d)(?:st|nd|rd|th)\\s*${STEP_NOUN}?\\b`).exec(clause);
    const worded = new RegExp(`^(${ORDINAL_WORDS.join("|")}|final|last)\\s+${STEP_NOUN}\\b`).exec(clause);
    const ordinal = numbered !== null && numbered.index <= 6 ? Number(numbered[1])
        : worded !== null ? ORDINAL_WORDS.indexOf(worded[1]) + 1 || 99
            : undefined;
    const verb = /^(?:(?:slowly|gently|then|continue|next|finally|now),?\s+)*(?:to\s+)?(?:pour(?:ing)?|add|top up|fill|steep)\b/.test(clause)
        && (volumesIn(clause).length > 0 || REMAINING.test(clause) || /^steep/.test(clause));
    if (timed === null && !bloom && ordinal === undefined && !verb) return undefined;
    return {
        ...(timed !== null ? {start: seconds(timed)} : {}),
        ...(ordinal !== undefined ? {ordinal} : {}),
        bloom, verb
    };
}

/** Text with every number that has a unit of its own, and is not water, taken out. */
function waterText(text: string): string {
    return withoutAsides(text)
        .replace(/\d+(?:\.\d+)?\s*(?:ml|g)\s*\/\s*s(?:ec)?\w*/g, " ")
        .replace(/\d+(?:\.\d+)?\s*(?:g|gr|gm|grams?)\s*(?:of\s+)?(?:ground\s+)?(?:coffee|beans?|grounds|tea|leaves)\b/g, " ");
}

function volumesIn(text: string): number[] {
    return [...waterText(text).matchAll(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${WATER_UNIT}`, "g"))]
        .map((match) => Number(match[1]))
        .filter((value) => value > 0 && value <= 1500);
}

function readVolume(text: string): Pick<Step, "volume" | "mode" | "timesDose" | "remaining"> {
    const water = waterText(text);
    const total = new RegExp(
        `\\b(?:to|until|reach(?:es|ing)?|total|target|scale)\\b[^\\d]{0,14}(\\d+(?:\\.\\d+)?)(?!\\d)(?:\\s*${WATER_UNIT}|(?!\\s*(?:s|sec\\w*|min\\w*|°|x|%)|[:.\\d]))`
    ).exec(water) ?? new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${WATER_UNIT}\\s*(?:in\\s+)?total\\b`).exec(water);
    if (total !== null && Number(total[1]) >= 10) return {volume: Number(total[1]), mode: "total"};
    const [first] = volumesIn(text);
    if (first !== undefined) {
        return /\+\s*\d|\b(?:add|another|more)\b/.test(water)
            ? {volume: first, mode: "add"} : {volume: first};
    }
    if (REMAINING.test(water)) return {remaining: true};
    const multiple = /\b(\d(?:\.\d)?)\s*x\b|\bx\s*(\d(?:\.\d)?)\b/.exec(water);
    if (multiple !== null) return {timesDose: Number(multiple[1] ?? multiple[2])};
    if (/\b(?:double|twice)\b/.test(water)) return {timesDose: 2};
    return {};
}

function readWait(text: string): Pick<Step, "pause" | "duration"> {
    const unit = "(?:s|secs?|seconds?|\")(?![a-z])";
    const word = "(?:paus(?:e|ing)|wait(?:ing)?|rest(?:ing)?|hold|let (?:it )?(?:sit|rest))";
    const pause = new RegExp(`\\b${word}\\b[^\\d]{0,14}(\\d{1,3})(?!\\d|:)\\s*(?:${unit})?(?!\\s*(?:g|ml)\\b)`).exec(text)
        ?? new RegExp(`(\\d{1,3})\\s*${unit}\\s*${word}\\b`).exec(text);
    if (pause !== null) return {pause: Number(pause[1])};
    const minutes = /(\d)\s*(?:min(?:ute)?s?|m)\b(?:\s*(\d{1,2})\s*s)?/.exec(text);
    if (minutes !== null) return {duration: Number(minutes[1]) * 60 + Number(minutes[2] ?? 0)};
    const range = /(\d{1,2}):([0-5]\d)\s*-\s*(\d{1,2}):([0-5]\d)/.exec(text);
    if (range !== null) {
        const length = Number(range[3]) * 60 + Number(range[4]) - Number(range[1]) * 60 - Number(range[2]);
        if (length > 0) return {duration: length};
    }
    const plain = new RegExp(`(?:^|[^\\d/.])(\\d{1,3})\\s*${unit}`).exec(text.replace(/\/\s*s\w*/g, " "));
    return plain === null ? {} : {duration: Number(plain[1])};
}

function readManner(text: string): Pick<Step, "pattern" | "agitation" | "flow"> {
    const manner: Pick<Step, "pattern" | "agitation" | "flow"> = {};
    if (/\bspiral/.test(text)) manner.pattern = POUR_PATTERN.SPIRAL;
    else if (/\bcirc(?:le|les|ular)\b/.test(text)) manner.pattern = POUR_PATTERN.CIRCULAR;
    else if (/\bcent(?:er|re)(?:ed|d)?\b/.test(text)) manner.pattern = POUR_PATTERN.CENTERED;

    if (/\b(?:swirl|stir|agitat|shake|vibrat)/.test(text)
        && !/\b(?:no|without|don'?t)\s+(?:swirl|stir|agitat|shake)|\b(?:agitation|vibration)\s*[:-]?\s*(?:off|none|no)\b/.test(text)) {
        const before = /\bbefore\b/.test(text);
        const after = /\bafter\b/.test(text);
        manner.agitation = before && after ? AGITATION.BEFORE_ON_AFTER_ON
            : before ? AGITATION.BEFORE_ON_AFTER_OFF : AGITATION.BEFORE_OFF_AFTER_ON;
    }

    const flow = /(\d(?:\.\d+)?)\s*(?:ml|g)\s*\/\s*s/.exec(text);
    if (flow !== null) manner.flow = Math.round(Number(flow[1]) * 10);
    return manner;
}

function describe(text: string, marker: Marker): Step {
    const temperature = readTemperature(text);
    const rest = temperature === undefined ? text : text.replace(temperature.raw, " ");
    return {
        text,
        bloom: marker.bloom,
        ...(marker.start !== undefined ? {start: marker.start} : {}),
        ...(marker.ordinal !== undefined ? {ordinal: marker.ordinal} : {}),
        ...(temperature !== undefined ? {temperature} : {}),
        ...readVolume(rest),
        ...readWait(rest),
        ...readManner(rest)
    };
}

/**
 * Whether a new marker names the step already open rather than the next one.
 *
 * "0:45" alone on a line, then "Second pour 100 g". Only while the open step
 * has no water yet, and never when both say the same kind of thing.
 */
function continues(open: {text: string; marker: Marker}, next: Marker): boolean {
    if (volumesIn(open.text).length > 0) return false;
    // "Bloom" alone is a heading. "Bloom for 45 s" or "Bloom, 3x" is a whole
    // step that left its amount out or gave it another way.
    if (open.marker.bloom && /\d/.test(open.text.replace(/\d{1,2}:\d{2}/g, ""))) return false;
    if (open.marker.start !== undefined && next.start !== undefined) return false;
    if (open.marker.ordinal !== undefined && next.ordinal !== undefined) return false;
    return !(open.marker.bloom && next.ordinal !== undefined && next.ordinal > 1)
        && !(open.marker.bloom && next.bloom);
}

function clausesOf(row: string): string[] {
    return row
        .replace(/^(?:\d{1,2}[.)]|[•*·-])\s+(?=[a-z\d])/, "")
        .split(/[.;]\s+|,?\s+(?:and\s+)?then\s+|\s*(?:→|->|>)\s*|,\s+(?=(?:pour|add|bloom)\b)/)
        .map((clause) => clause.trim())
        .filter((clause) => clause !== "");
}

type ColumnKind = "time" | "add" | "total" | "temperature" | "other";
type Column = {kind: ColumnKind; middle: number};

function middleOf(cell: TextCell): number {
    return cell.x + cell.width / 2;
}

/** The columns of a table, if this row is its header. */
function columnsOf(row: TextRow): Column[] | undefined {
    if (row.cells.length < 2 || /\d/.test(row.clean)) return undefined;
    // "Dose, Water, Temp" heads the recipe's own figures and not its pours.
    if (row.cells.some((cell) => /\b(?:dose|coffee|ratio|grind)\b/.test(cell.clean))) return undefined;
    const columns = row.cells.map((cell): Column => ({
        middle: middleOf(cell),
        kind: /\btime\b/.test(cell.clean) ? "time"
            : /\b(?:total|cumulative|scale|target)\b/.test(cell.clean) ? "total"
                : /\btemp/.test(cell.clean) ? "temperature"
                    : /\b(?:water|pour|amount|volume|weight|add|ml|grams?)\b/.test(cell.clean) ? "add"
                        : "other"
    }));
    const known = columns.filter((column) => column.kind !== "other");
    return known.length >= 2 && known.some(({kind}) => kind === "add" || kind === "total")
        ? columns : undefined;
}

/** A table's body row as a step, or undefined where the table has ended. */
function tableStep(row: TextRow, columns: readonly Column[]): Step | undefined {
    if (!/\d/.test(row.clean) || FIELD.test(row.clean)) return undefined;
    // A lone "Water" column says nothing about which figure it holds.
    const both = columns.some(({kind}) => kind === "add") && columns.some(({kind}) => kind === "total");
    const step = describe(row.clean, markerOf(row.clean) ?? {bloom: /\bbloom/.test(row.clean), verb: false});
    delete step.volume;
    delete step.mode;
    for (const cell of row.cells) {
        const column = [...columns].sort((a, b) =>
            Math.abs(a.middle - middleOf(cell)) - Math.abs(b.middle - middleOf(cell)))[0];
        const number = /(\d+(?:\.\d+)?)/.exec(cell.clean);
        if (number === null) continue;
        const value = Number(number[1]);
        if (column.kind === "time") {
            const time = TIME.exec(cell.clean);
            if (time !== null) step.start = seconds(time);
        } else if (column.kind === "temperature") {
            step.temperature = readTemperature(`temp ${cell.clean}`);
        } else if (column.kind === "add" && !TIME.test(cell.clean)) {
            step.volume = value;
            if (both) step.mode = "add"; else delete step.mode;
        } else if (column.kind === "total" && step.volume === undefined) {
            step.volume = value;
            step.mode = "total";
        }
    }
    return step;
}

export type StepsReading = {
    steps: Step[];
    /** The rows that are not part of any step, for the recipe-wide readers. */
    rest: TextRow[];
};

export function readSteps(rows: readonly TextRow[]): StepsReading {
    const steps: Step[] = [];
    const rest: TextRow[] = [];
    let open: {text: string; marker: Marker} | undefined;
    let columns: Column[] | undefined;

    const close = () => {
        if (open !== undefined) steps.push(describe(open.text, open.marker));
        open = undefined;
    };

    for (const row of rows) {
        const header = columnsOf(row);
        if (header !== undefined) {
            close();
            columns = header;
            continue;
        }
        if (columns !== undefined) {
            const step = tableStep(row, columns);
            if (step !== undefined) {
                steps.push(step);
                continue;
            }
            columns = undefined;
        }
        if (FIELD.test(row.clean)) {
            close();
            rest.push(row);
            continue;
        }
        let used = false;
        for (const clause of clausesOf(row.clean)) {
            const marker = markerOf(clause);
            if (marker !== undefined && open !== undefined && continues(open, marker)) {
                open = {
                    text: `${open.text} ${clause}`,
                    marker: {
                        start: open.marker.start ?? marker.start,
                        ordinal: open.marker.ordinal ?? marker.ordinal,
                        bloom: open.marker.bloom || marker.bloom,
                        verb: true
                    }
                };
                used = true;
            } else if (marker !== undefined) {
                close();
                open = {text: clause, marker};
                used = true;
            } else if (open !== undefined) {
                open.text += ` ${clause}`;
                used = true;
            }
        }
        if (!used) rest.push(row);
    }
    close();
    return {steps, rest};
}
