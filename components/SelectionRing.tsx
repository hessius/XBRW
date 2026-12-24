import React from "react";
import {YStack} from "tamagui";

import {useAppearance} from "@/hooks/useAppearance";

/**
 * The mark on the card whose recipe is shown beside the library.
 *
 * Drawn inside the card's own edge, because a swipeable row clips anything
 * outside it, and laid over the card so that selecting never moves a figure. Two
 * lines, because the accent under it may be as light or as dark as either one.
 */
export default function SelectionRing({radius}: {
    /** The radius token of the card it marks. */
    radius: "$4" | "$8";
}) {
    const {palette} = useAppearance();
    return (
        <YStack testID="selection-ring" pointerEvents="none"
                position="absolute" top={0} right={0} bottom={0} left={0}
                borderWidth={3} borderColor={palette.text} borderRadius={radius}>
            <YStack flex={1} borderWidth={2} borderColor={palette.base} borderRadius={radius}/>
        </YStack>
    );
}
