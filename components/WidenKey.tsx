import React from "react";

import HeaderChip from "@/components/HeaderChip";

type Props = {widened: boolean; onChange: (widened: boolean) => void};

/** Gives a brew's chart the whole width of a wide screen, and takes it back. */
export default function WidenKey({widened, onChange}: Props) {
    return (
        <HeaderChip label={widened ? "RATE + SHARE" : "FULL WIDTH"}
                    spoken={widened
                        ? "Show the rating and the exports beside the chart"
                        : "Show the chart across the whole width"}
                    onPress={() => onChange(!widened)}/>
    );
}
