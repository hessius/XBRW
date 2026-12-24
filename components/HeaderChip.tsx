import React from "react";
import {Pressable} from "react-native";
import {YStack} from "tamagui";

import DotMatrixText from "@/components/DotMatrixText";
import {useAppearance} from "@/hooks/useAppearance";

type Props = {label: string; spoken: string; onPress: () => void};

/** A small button in a brew's header that changes what the screen has room for. */
export default function HeaderChip({label, spoken, onPress}: Props) {
    const {palette} = useAppearance();
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={spoken}
                   onPress={onPress} hitSlop={12}
                   style={({pressed}) => ({opacity: pressed ? 0.6 : 1})}>
            <YStack height={32} justifyContent="center" paddingHorizontal="$2.5" borderRadius="$3"
                    backgroundColor={palette.control}>
                <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.6} color={palette.text}>
                    {label}
                </DotMatrixText>
            </YStack>
        </Pressable>
    );
}
