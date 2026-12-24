/**
 * A stretch of a brew the app could not see, because the link was down.
 *
 * On the sample clock, in milliseconds. Not a pause: the machine kept
 * brewing, so the time counts and only the readings are missing.
 */
export type ContactGap = {from: number; to: number};

export function isContactGaps(value: unknown): value is ContactGap[] {
    return Array.isArray(value) && value.every((gap) =>
        typeof gap === "object" && gap !== null
        && Number.isFinite(gap.from) && Number.isFinite(gap.to)
        && gap.from >= 0 && gap.to > gap.from);
}

/** Whole seconds without contact, for the notes that mention it. */
export function contactGapSeconds(gaps: readonly ContactGap[] | undefined): number {
    return Math.round((gaps ?? []).reduce((sum, gap) => sum + gap.to - gap.from, 0) / 1000);
}
