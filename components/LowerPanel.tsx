import React from "react";
import {YStack} from "tamagui";

import {useAppearance} from "@/hooks/useAppearance";
import type {Fold} from "@/library/wideLayout";

/** How far the panel reaches over a list that goes on underneath it. */
const OVERLAP = 8;

/**
 * The lower half of an upright screen, raised off the upper one.
 *
 * On a half folded phone the fold itself tells the halves apart. A flat screen
 * has nothing there, so the lower half is a sheet with round corners. It is
 * drawn behind that half's content, which has to have no ground of its own.
 */
export default function LowerPanel({fold, over = false}: {
    fold: Fold | null;
    /** Whether the upper half is a list, which then runs in under the edge. */
    over?: boolean;
}) {
    const {palette} = useAppearance();
    if (fold === null || fold.bent) return null;
    return (
        <YStack testID="lower-panel" position="absolute" left={0} right={0} bottom={0}
                top={fold.top + (over ? -OVERLAP : 2)} pointerEvents="none"
                backgroundColor={palette.surface}
                borderTopLeftRadius={28} borderTopRightRadius={28}
                borderWidth={1.5} borderBottomWidth={0} borderColor={palette.muted}/>
    );
}
