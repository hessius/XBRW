import React from "react";
import {Pressable, ScrollView} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {YStack} from "tamagui";

import DotIcon from "@/components/DotIcon";
import DotMatrixText from "@/components/DotMatrixText";
import type {DotIconName} from "@/constants/dotIcons";
import {useAppearance} from "@/hooks/useAppearance";
import {useBottomInset} from "@/hooks/useBottomInset";
import {RAIL_WIDTH} from "@/library/wideLayout";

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

/** A button of the screen rather than of the recipe: Back, Help, Settings. */
export function RailKey({icon, label, onPress}: {
    icon: DotIconName; label: string; onPress: () => void;
}) {
    const {palette} = useAppearance();
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
                   style={({pressed}) => ({
                       height: 44, alignItems: "center", justifyContent: "center",
                       opacity: pressed ? 0.6 : 1
                   })}>
            <DotIcon name={icon} size={20} color={palette.dim}/>
        </Pressable>
    );
}

type Props = {
    actions: readonly RailAction[];
    /** The recipe the actions are about. */
    accent: string;
    /** The trailing safe-area inset. The rail stands inside it. */
    insetRight: number;
    /** Where the rail starts, when it stands in the lower half of a folded phone. */
    top?: number;
    /** What stands above the actions, and at the foot: the screen's own buttons. */
    header?: React.ReactNode;
    footer?: React.ReactNode;
    /** Lower boxes, for a rail that also carries a screen's worth of buttons. */
    dense?: boolean;
    /** A sheet or the NFC ceremony is over the screen. */
    covered?: boolean;
    testID?: string;
};

/**
 * What can be done, down the trailing side of a wide screen.
 *
 * The recipe's actions are boxes; the screen's own buttons, which a narrow
 * screen keeps in its header, are bare icons above and below them.
 *
 * The bottom bar's job on a screen whose height is the scarce dimension. It
 * scrolls, because a large text size can make it taller than the screen and an
 * action must never be out of reach.
 */
export default function ActionRail({
    actions, accent, insetRight, top = 0, header, footer, dense = false,
    covered = false, testID = "action-rail"
}: Props) {
    const appearance = useAppearance();
    const {palette} = appearance;
    const insets = useSafeAreaInsets();
    const bottomInset = useBottomInset();
    const {fill, onAccent} = appearance.recipe(accent);

    return (
        <YStack testID={testID} collapsable={false}
                position="absolute" top={top} bottom={0} right={insetRight} width={RAIL_WIDTH}
                backgroundColor={palette.base}
                borderLeftWidth={1} borderLeftColor={palette.line}
                accessibilityElementsHidden={covered}
                importantForAccessibility={covered ? "no-hide-descendants" : "auto"}>
            <ScrollView showsVerticalScrollIndicator={false}
                        contentContainerStyle={{
                            flexGrow: 1, gap: 8, paddingHorizontal: 8,
                            paddingTop: top > 0 ? 0 : insets.top + 8,
                            paddingBottom: Math.max(bottomInset, 12)
                        }}>
                {header}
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
                            <YStack alignItems="center" justifyContent="center"
                                    gap={dense ? "$1" : "$2"} minHeight={dense ? 52 : 64}
                                    paddingVertical={dense ? "$1" : "$2"} borderRadius="$4"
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
                {footer !== undefined && (
                    <YStack marginTop="auto">{footer}</YStack>
                )}
            </ScrollView>
        </YStack>
    );
}
