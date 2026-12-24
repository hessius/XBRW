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
 * @param clear the width the buttons take, kept free on both sides so that the
 *              name is centred in the window
 */
export default function WindowTitleBar({height, clear}: {height: number; clear: number}) {
    const {palette} = useAppearance();
    return (
        <XStack testID="window-title-bar" pointerEvents="none"
                position="absolute" top={0} left={0} right={0} height={height}
                paddingHorizontal={clear} alignItems="center" justifyContent="center"
                backgroundColor={palette.base}>
            <Wordmark fontSize={NAME_SIZE} plusColor={palette.brand}/>
        </XStack>
    );
}
