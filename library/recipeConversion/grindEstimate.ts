/**
 * A starting grind for a recipe that only says "medium-coarse".
 *
 * An estimate, never a conversion, and every caller has to say so. No table
 * from xBloom names a setting for these words, and the published charts for the
 * Studio disagree with each other by twenty steps. What the figures rest on:
 *
 * - Studio: xBloom's own bands (`library/grindBands.ts`) put pourover at 31 to
 *   55 and French press above it, and its published recipes run from 32 to 74.
 * - Original: a scale of its own. Its published recipes run from 2 to 30, with
 *   xBloom's pods for ordinary filter coffee at 24 to 27.
 *
 * The two columns are chosen separately. Neither may be worked out from the
 * other: see `library/machine/machineModel.ts`.
 */

import type {MachineModel} from "@/library/machine/machineModel";

const COARSENESS = ["fine", "medium-fine", "medium", "medium-coarse", "coarse"] as const;
type Coarseness = typeof COARSENESS[number];

const ESTIMATE: Record<MachineModel, Record<Coarseness, number>> = {
    studio:   {"fine": 35, "medium-fine": 42, "medium": 50, "medium-coarse": 62, "coarse": 72},
    original: {"fine": 14, "medium-fine": 20, "medium": 25, "medium-coarse": 28, "coarse": 30}
};

/** Upper ends of the usual names for particle sizes, in microns. */
const MICRONS: readonly [number, Coarseness][] = [
    [400, "fine"], [600, "medium-fine"], [800, "medium"], [1000, "medium-coarse"], [1400, "coarse"]
];

/** The coarseness a phrase names. "Medium to medium-coarse" names two. */
function namedIn(text: string): Coarseness[] {
    const plain = text.toLowerCase().replace(/[-/]/g, " ");
    // Espresso and Turkish. There is no filter setting to start from.
    if (/\b(?:extra|very|super|ultra)\s+fine/.test(plain)) return [];
    return [...plain.matchAll(/\b(?:medium(?:\s+(?:to\s+)?(fine|coarse))?|(fine|coarse))(?:ly)?\b/g)]
        .map((match): Coarseness => {
            if (match[1] !== undefined) return match[1] === "fine" ? "medium-fine" : "medium-coarse";
            return match[2] === undefined ? "medium" : match[2] === "fine" ? "fine" : "coarse";
        });
}

/** @returns a starting setting for this machine, or undefined where the text names no coarseness. */
export function estimateGrind(text: string, model: MachineModel): number | undefined {
    const named = namedIn(text);
    if (named.length === 0) {
        const microns = /(\d{3,4})\s*(?:[µμ]m|um|microns?)\b/i.exec(text);
        if (microns === null || Number(microns[1]) < 200) return undefined;
        const band = MICRONS.find(([most]) => Number(microns[1]) <= most);
        return band === undefined ? undefined : ESTIMATE[model][band[1]];
    }
    const settings = named.map((name) => ESTIMATE[model][name]);
    return Math.round(settings.reduce((all, setting) => all + setting, 0) / settings.length);
}
