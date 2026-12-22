import {numeric, poursFromPlan, type BrewRecord} from "./BrewRecord";
import {bypassSeconds, plannedSeconds} from "./brewShape";

/**
 * What the user said about a brew the app lost contact with.
 *
 * Its presence is the answer "yes, it finished". The outcome stays
 * `lostContact` and every measured figure stays as it was, so the answer can
 * be taken back and the record never claims the app saw the end.
 */
export type FinishedUnseen = {
    /** Grams in the cup, weighed by the user. Absent when they did not weigh it. */
    cup?: number;
};

/** Far above any brew the machine makes. Stops a slipped decimal point. */
export const MAX_UNSEEN_CUP_G = 2000;

export function isUnseenCup(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value)
        && value > 0 && value <= MAX_UNSEEN_CUP_G;
}

export function isFinishedUnseen(value: unknown): value is FinishedUnseen {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
    const {cup} = value as FinishedUnseen;
    return cup === undefined || isUnseenCup(cup);
}

/** A typed weight, or null when it is not one. Takes a decimal comma. */
export function unseenCupFrom(text: string): number | null {
    const trimmed = text.trim();
    if (!/^\d+(?:[.,]\d+)?$/.test(trimmed)) return null;
    const cup = Math.round(Number(trimmed.replace(",", ".")) * 10) / 10;
    return isUnseenCup(cup) ? cup : null;
}

/**
 * Whether the app may ask if this brew finished.
 *
 * Needs the plan, because the plan is where the missing figures come from.
 */
export function canFinishUnseen(record: Pick<BrewRecord, "outcome" | "plan">): boolean {
    return record.outcome === "lostContact" && poursFromPlan(record.plan).length > 0;
}

/**
 * The record with the figures the app could not see filled in.
 *
 * Water and time come from the plan, and the cup from the user. A brew that
 * was not finished out of sight comes back untouched. For showing and sending
 * only: nothing may store the result or average over it.
 */
export function withPlannedFigures<T extends BrewRecord>(record: T): T {
    if (record.finishedUnseen === undefined || !canFinishUnseen(record)) return record;
    const pours = poursFromPlan(record.plan);
    const bypass = record.bypass === undefined
        ? undefined : {...record.bypass, delivered: Math.max(record.bypass.volume, 0)};
    const water = pours.reduce((sum, pour) => sum + Math.max(pour.volume, 0), 0)
        + (bypass?.delivered ?? 0);
    const from = numeric(record.pouringAt) && record.pouringAt > 0
        ? record.pouringAt : record.startedAt;
    const seconds = plannedSeconds(pours) + bypassSeconds(bypass?.delivered ?? 0);
    return {
        ...record,
        waterTotal: Math.max(record.waterTotal, water),
        cupTotal: record.finishedUnseen.cup ?? record.cupTotal,
        endedAt: Math.max(record.endedAt, from + Math.round(seconds * 1000)),
        ...(bypass === undefined ? {} : {bypass})
    };
}
