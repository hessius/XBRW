import React from "react";
import {YStack} from "tamagui";

import {useWideLayout} from "@/hooks/useWideLayout";

type Props = {
    /** Each side's sections, in reading order. The end follows the start on a narrow screen. */
    start: React.ReactNode;
    end: React.ReactNode;
};

/**
 * A long page of settings in two columns on an unfolded phone.
 *
 * The same two groups either way, so folding moves them and never rebuilds a
 * field that is being typed in.
 */
export default function SettingsColumns({start, end}: Props) {
    const wide = useWideLayout().wide !== null;
    const column = wide ? {flex: 1} : {};
    return (
        <YStack testID="settings-columns" flexDirection={wide ? "row" : "column"}
                columnGap={24}>
            <YStack {...column}>{start}</YStack>
            <YStack {...column}>{end}</YStack>
        </YStack>
    );
}
