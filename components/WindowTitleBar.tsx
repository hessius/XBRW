import React from "react";
import {XStack} from "tamagui";

import Wordmark from "@/components/Wordmark";
import {useAppearance} from "@/hooks/useAppearance";

const NAME_SIZE = 16;

/**
 * The strip an iPad window's own buttons stand in, with the app's name.
 *
 * Has a ground of its own, so nothing runs up behind the buttons, and takes no
 * touches: a drag here moves the window.
 *
 * @param top the safe area above the buttons, which stand in the middle of what
 *            is left of the strip
 * @param clear the width the buttons take, kept free on both sides so that the
 *              name is centred in the window
 */
export default function WindowTitleBar({height, top, clear}: {
    height: number; top: number; clear: number;
}) {
    const {palette} = useAppearance();
    return (
        <XStack testID="window-title-bar" pointerEvents="none"
                position="absolute" top={0} left={0} right={0} height={height} paddingTop={top}
                paddingHorizontal={clear} alignItems="center" justifyContent="center"
                backgroundColor={palette.base}>
            <Wordmark fontSize={NAME_SIZE} plusColor={palette.brand}/>
        </XStack>
    );
}
