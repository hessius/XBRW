import {BAR_FLOOR, GAP_FLOOR} from "@/library/brew/bands";
import {dotoRowHeight} from "@/library/dotoMetrics";

/** The size a rung writes its number, temperature and readout in. */
export const STAGE_RUNG_TEXT = 12;

export function stageLadderRungMinHeight(
    fontScale: number,
    barHeight = BAR_FLOOR,
    rungGap = GAP_FLOOR
): number {
    return Math.ceil(Math.max(barHeight, dotoRowHeight(STAGE_RUNG_TEXT, fontScale)) + rungGap);
}
