import React from "react";
import {Pressable, ScrollView} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {YStack} from "tamagui";

import DotIcon from "@/components/DotIcon";
import DotMatrixText from "@/components/DotMatrixText";
import type {DotIconName} from "@/constants/dotIcons";
import {useAppearance} from "@/hooks/useAppearance";
import {useBottomInset} from "@/hooks/useBottomInset";
import {railPlace} from "@/library/wideLayout";

export type RailAction = {
    key: string;
    icon: DotIconName;
    label: string;
    /** What a screen reader says, when the word on the button is too short. */
    accessibilityLabel?: string;
    /** Filled with the recipe's accent. One per rail. */
    primary?: boolean;
    disabled?: boolean;
    /** For an action that opens and closes something. */
    expanded?: boolean;
    onPress: () => void;
};

type Props = {
    actions: readonly RailAction[];
    /** The recipe the actions are about. */
    accent: string;
    /** The trailing safe-area inset. `railPlace` says whether the rail stands in it. */
    insetRight: number;
    /** A sheet or the NFC ceremony is over the screen. */
    covered?: boolean;
    testID?: string;
};

/**
 * What can be done with the recipe, down the trailing side of a wide screen.
 *
 * The bottom bar's job on a screen whose height is the scarce dimension. It
 * scrolls, because a large text size can make it taller than the screen and an
 * action must never be out of reach.
 */
export default function ActionRail({
    actions, accent, insetRight, covered = false, testID = "action-rail"
}: Props) {
    const appearance = useAppearance();
    const {palette} = appearance;
    const insets = useSafeAreaInsets();
    const bottomInset = useBottomInset();
    const {fill, onAccent} = appearance.recipe(accent);
    const place = railPlace(insetRight);
    const inColumn = place.beside === 0;

    return (
        <YStack testID={testID} collapsable={false}
                position="absolute" top={0} bottom={0} right={inColumn ? 0 : insetRight} width={place.width}
                backgroundColor={palette.base}
                // The system draws no line beside its own column.
                borderLeftWidth={inColumn ? 0 : 1} borderLeftColor={palette.line}
                accessibilityElementsHidden={covered}
                importantForAccessibility={covered ? "no-hide-descendants" : "auto"}>
            {/* A margin and not padding, so a rail too tall for the screen
                scrolls under the clock's lower edge and never behind it. */}
            <ScrollView showsVerticalScrollIndicator={false}
                        style={{marginTop: place.clearTop}}
                        contentContainerStyle={{
                            gap: 8, paddingLeft: place.paddingLeft,
                            paddingRight: place.paddingRight,
                            paddingTop: Math.max(0, insets.top - place.clearTop) + 12, paddingBottom: bottomInset + 12
                        }}>
                {actions.map((action) => {
                    const disabled = action.disabled ?? false;
                    const filled = (action.primary ?? false) && !disabled;
                    const ink = disabled ? palette.muted : filled ? onAccent.text : palette.text;
                    return (
                        <Pressable key={action.key} testID={`action-${action.key}`}
                                   accessibilityRole="button"
                                   accessibilityLabel={action.accessibilityLabel ?? action.label}
                                   accessibilityState={{disabled, expanded: action.expanded}}
                                   disabled={disabled}
                                   onPress={action.onPress}
                                   style={({pressed}) => ({opacity: pressed ? 0.6 : 1})}>
                            <YStack alignItems="center" justifyContent="center" gap="$2"
                                    minHeight={64} paddingVertical="$2" borderRadius="$4"
                                    borderWidth={1}
                                    borderColor={filled ? fill
                                        : action.expanded ? palette.text : palette.line}
                                    backgroundColor={filled ? fill : palette.none}>
                                <DotIcon name={action.icon} size={20} color={ink}/>
                                <DotMatrixText fontSize={11} weight="bold" letterSpacing={1}
                                               color={ink} numberOfLines={1}>
                                    {action.label.toUpperCase()}
                                </DotMatrixText>
                            </YStack>
                        </Pressable>
                    );
                })}
            </ScrollView>
        </YStack>
    );
}
