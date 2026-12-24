import React from "react";
import {Pressable} from "react-native";
import {XStack, YStack} from "tamagui";

import DotMatrixText from "@/components/DotMatrixText";
import FillLabel from "@/components/FillLabel";
import {useAppearance} from "@/hooks/useAppearance";

export type SplitBrewButtonProps = {
    enabled: boolean;
    accent: string;
    flex: number;
    /** The machine it brews on, with two or more saved. */
    machine?: string;
    /** Whether the quick edit panel this button opens is showing. */
    quickEditOpen: boolean;
    onBrew: () => void;
    onToggleQuickEdit: () => void;
};

/**
 * BREW, with the quick edit panel's handle on its right.
 *
 * One control rather than two, because the arrow opens an adjustment to the
 * very brew the other half starts. While the panel is open the arrow is the
 * way back: the panel carries no BREW of its own, so there is exactly one BREW
 * on screen and it always brews what the panel currently says.
 */
export default function SplitBrewButton({
    enabled, accent, flex, machine, quickEditOpen, onBrew, onToggleQuickEdit
}: SplitBrewButtonProps) {
    const appearance = useAppearance();
    const {palette} = appearance;
    const {fill: displayFill, onAccent} = appearance.recipe(accent);
    const brewFill = enabled ? displayFill : palette.none;

    return (
        <XStack flex={flex} borderRadius="$4" overflow="hidden"
                borderWidth={1} borderColor={displayFill} backgroundColor={palette.none}>
            <Pressable accessibilityRole="button" accessibilityLabel={machine === undefined ? "Brew" : `Brew on ${machine}`}
                       accessibilityState={{disabled: !enabled}}
                       onPress={() => enabled && onBrew()}
                       style={{flex: 1.55}}>
                <YStack flex={1} alignItems="center" justifyContent="center"
                        // Less with two lines, so the bar keeps nearly its height.
                        paddingVertical={machine === undefined ? "$3.5" : "$2"} paddingHorizontal="$2"
                        backgroundColor={brewFill}>
                    <FillLabel filled={enabled} fontSize={12} letterSpacing={2}
                               color={enabled ? onAccent.text : palette.muted}>
                        BREW
                    </FillLabel>
                    {machine !== undefined && (
                        <DotMatrixText testID="split-brew-machine" fontSize={11} weight="bold"
                                       letterSpacing={0.5} numberOfLines={1}
                                       color={enabled ? onAccent.text : palette.muted}>
                            {`ON ${machine.toUpperCase()}`}
                        </DotMatrixText>
                    )}
                </YStack>
            </Pressable>
            <Pressable accessibilityRole="button"
                       accessibilityLabel={quickEditOpen ? "Close quick edit" : "Quick edit brew"}
                       accessibilityState={{expanded: quickEditOpen}}
                       onPress={onToggleQuickEdit}
                       style={{flex: 0.45}}>
                {/* The hairline is where one tap target ends and the next
                    begins, so it has to be visible against both fills. It was
                    drawn in the accent on an accent fill, which is to say not
                    drawn at all. The resolved foreground is the ink the labels use on
                    an accent fill, so the boundary reads as part of the
                    control rather than as a new colour. */}
                {/* Both halves fill their pressable rather than sizing to
                    their own glyph. The arrow is a shorter run of dots than
                    BREW, so a content-sized half left a couple of points of
                    the control's own backing showing under it: a stray dark
                    line across the bottom of the arrow, with the hairline
                    stopping short of it. */}
                <YStack testID="split-brew-divider"
                        flex={1} alignItems="center" justifyContent="center"
                        paddingVertical="$3.5"
                        borderLeftWidth={1} borderLeftColor={onAccent.text}
                        backgroundColor={displayFill}>
                    <FillLabel fontSize={12} letterSpacing={1.6}
                               color={onAccent.text}>
                        {quickEditOpen ? "▼" : "▲"}
                    </FillLabel>
                </YStack>
            </Pressable>
        </XStack>
    );
}
