import React from "react";
import {Pressable} from "react-native";
import {YStack} from "tamagui";

import DotMatrixText from "@/components/DotMatrixText";
import {useAppearance} from "@/hooks/useAppearance";

type Props = {widened: boolean; onChange: (widened: boolean) => void};

/** Gives a brew's chart the whole width of an unfolded phone, and takes it back. */
export default function WidenKey({widened, onChange}: Props) {
    const {palette} = useAppearance();
    return (
        <Pressable accessibilityRole="button"
                   accessibilityLabel={widened
                       ? "Show the rating and the exports beside the chart"
                       : "Show the chart across the whole width"}
                   onPress={() => onChange(!widened)} hitSlop={12}
                   style={({pressed}) => ({opacity: pressed ? 0.6 : 1})}>
            <YStack height={32} justifyContent="center" paddingHorizontal="$2.5" borderRadius="$3"
                    backgroundColor={palette.control}>
                <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.6} color={palette.text}>
                    {widened ? "RATE + SHARE" : "FULL WIDTH"}
                </DotMatrixText>
            </YStack>
        </Pressable>
    );
}
