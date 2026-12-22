import React from "react";
import {Pressable} from "react-native";
import {Text, YStack} from "tamagui";

import DotMatrixText from "@/components/DotMatrixText";
import {useAppearance} from "@/hooks/useAppearance";

type Props = {
    /** What the reading was unsure of, in words. May be empty. */
    checks: readonly string[];
    onChecked: () => void;
};

/**
 * Stands over a recipe read from a picture until somebody has compared the two.
 *
 * Shown even when the reading had no doubts: a misread 5 for a 6 looks exactly
 * like a well-read 6, and only the picture can tell them apart.
 */
export default function PhotoReviewCard({checks, onChecked}: Props) {
    const {palette, primary} = useAppearance();
    return (
        <YStack testID="photo-review" marginBottom="$3" padding="$3" gap="$2.5" borderRadius="$4"
                backgroundColor={palette.raised}
                borderLeftWidth={2} borderLeftColor={palette.warn}>
            <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.6} color={palette.warn}>
                CHECK AGAINST THE PICTURE
            </DotMatrixText>
            <Text fontSize={13} lineHeight={18} color={palette.text}>
                This recipe was read from a picture, and numbers can be misread. Saving,
                brewing and writing open once you have checked it.
            </Text>
            {checks.map((check) => (
                <Text key={check} fontSize={12} lineHeight={17} color={palette.dim}>
                    {`• ${check}`}
                </Text>
            ))}
            <Pressable accessibilityRole="button" accessibilityLabel="I have checked the recipe"
                       onPress={onChecked}
                       style={({pressed}) => ({opacity: pressed ? 0.7 : 1})}>
                <YStack minHeight={44} alignItems="center" justifyContent="center"
                        borderRadius="$4" backgroundColor={primary.fill}>
                    <DotMatrixText fontSize={12} weight="bold" letterSpacing={1.6}
                                   color={primary.ink}>
                        CHECKED
                    </DotMatrixText>
                </YStack>
            </Pressable>
        </YStack>
    );
}
