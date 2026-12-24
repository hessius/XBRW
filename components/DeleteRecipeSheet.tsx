import {useAppearance} from "@/hooks/useAppearance";
import React from "react";
import {Pressable} from "react-native";
import {Text, XStack, YStack} from "tamagui";

import DotMatrixText from "@/components/DotMatrixText";
import FillLabel from "@/components/FillLabel";
import XbrwSheet from "@/components/XbrwSheet";


/**
 * Asks before a recipe is deleted from the rail beside it.
 *
 * The swipe tray and the More sheet delete at once, because a swipe or a menu
 * comes first. On the rail the button is in plain sight a few points from the
 * others, and a slip must not cost a recipe.
 */
export default function DeleteRecipeSheet({open, name, onOpenChange, onDelete}: {
    open: boolean;
    name: string;
    onOpenChange: (open: boolean) => void;
    onDelete: () => void;
}) {
    const appearance = useAppearance();
    const {palette} = appearance;
    const onAccent = appearance.onFill(palette.danger);
    return (
        <XbrwSheet open={open} onOpenChange={onOpenChange}
                   title="Delete this recipe?" heightPercent={34}>
            <YStack gap="$3" paddingHorizontal="$4" paddingBottom="$4">
                <Text fontSize={13} color={palette.dim}>
                    {`${name} will be removed from the app. This cannot be undone.`}
                </Text>

                <Pressable accessibilityRole="button"
                           accessibilityLabel={`Delete ${name}`}
                           testID="delete-recipe-confirm"
                           onPress={onDelete}>
                    <XStack height={48} alignItems="center" justifyContent="center"
                            borderRadius="$4" backgroundColor={palette.danger}>
                        <FillLabel fontSize={13} letterSpacing={1.5}
                                   color={onAccent.text}>
                            DELETE
                        </FillLabel>
                    </XStack>
                </Pressable>

                <Pressable accessibilityRole="button"
                           accessibilityLabel="Keep this recipe"
                           testID="delete-recipe-cancel"
                           onPress={() => onOpenChange(false)}>
                    <XStack height={48} alignItems="center" justifyContent="center"
                            borderRadius="$4" borderWidth={1} borderColor={palette.line}>
                        <DotMatrixText fontSize={13} weight="bold" letterSpacing={1.5}
                                       color={palette.dim}>
                            KEEP IT
                        </DotMatrixText>
                    </XStack>
                </Pressable>
            </YStack>
        </XbrwSheet>
    );
}
