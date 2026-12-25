import React, {useState} from "react";
import {Pressable, ScrollView} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {YStack} from "tamagui";

import DotIcon from "@/components/DotIcon";
import DotMatrixText, {DOTO_MAX_FONT_SCALE} from "@/components/DotMatrixText";
import type {DotIconName} from "@/constants/dotIcons";
import {useAppearance} from "@/hooks/useAppearance";
import {useBottomInset} from "@/hooks/useBottomInset";
import {useScreenSize} from "@/hooks/useScreenSize";
import {RAIL_WIDTH} from "@/library/wideLayout";

export type RailAction = {
    key: string;
    icon: DotIconName;
    label: string;
    /** What a screen reader says, when the word on the button is too short. */
    accessibilityLabel?: string;
    /** Filled with the recipe's accent, where the others are drawn in it. One per rail. */
    primary?: boolean;
    disabled?: boolean;
    /** Kept under More where the rail is too short to show it. */
    extra?: boolean;
    /** Drawn in the colour of something that cannot be undone. */
    danger?: boolean;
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

/** What one action takes at the default text size, and what larger text adds. */
const ROOMY = 64;
const DENSE = 50;
const LABEL_LINE = 15;
const GAP = 6;
const FOOT_MIN = 12;

/**
 * The actions a rail shows in `space` points: all of them, or the first that
 * fit with More below them. An action that is not `extra` is never put away;
 * the rail scrolls instead.
 */
export function railRows(
    actions: readonly RailAction[], more: RailAction | undefined, space: number, row: number
): readonly RailAction[] {
    const room = Math.floor((space + GAP) / (row + GAP));
    if (more === undefined || actions.length <= room) return actions;
    const kept = Math.max(actions.filter((action) => !action.extra).length, room - 1);
    return [...actions.slice(0, kept), more];
}

type Props = {
    /** In the order they are kept in: any `extra` ones last. */
    actions: readonly RailAction[];
    /** Opens the actions there is no room for. Drawn only when some are left out. */
    more?: RailAction;
    /** The recipe the actions are about. */
    accent: string;
    /** The trailing safe-area inset. The rail stands inside it. */
    insetRight: number;
    /** Where the rail starts, when it stands in the lower half of a folded phone. */
    top?: number;
    /** What stands above the actions, and at the foot: the screen's own buttons. */
    header?: React.ReactNode;
    footer?: React.ReactNode;
    /** Over a `LowerPanel`, whose ground it then shows. */
    raised?: boolean;
    /** Lower boxes, for a rail that also carries a screen's worth of buttons. */
    dense?: boolean;
    /** A sheet or the NFC ceremony is over the screen. */
    covered?: boolean;
    testID?: string;
};

/**
 * What can be done, down the trailing side of a wide screen.
 *
 * The recipe's actions are boxes in its own colour; the screen's own buttons, which a narrow
 * screen keeps in its header, are bare icons above and below them.
 *
 * The bottom bar's job on a screen whose height is the scarce dimension. It
 * scrolls, because a large text size can make it taller than the screen and an
 * action must never be out of reach.
 */
export default function ActionRail({
    actions, more, accent, insetRight, top = 0, header, footer, dense = false, raised = false,
    covered = false, testID = "action-rail"
}: Props) {
    const appearance = useAppearance();
    const {palette} = appearance;
    const insets = useSafeAreaInsets();
    const bottomInset = useBottomInset();
    const {fill, onAccent, ink: recipeInk, edge} = appearance.recipe(accent);
    const {fontScale} = useScreenSize();
    // Unknown until the first layout, which then has More and nothing extra.
    const [height, setHeight] = useState(0);
    const [aroundHeight, setAroundHeight] = useState({header: 0, footer: 0});

    const paddingTop = top > 0 ? 0 : insets.top + GAP;
    const paddingBottom = Math.max(bottomInset, FOOT_MIN);
    const larger = LABEL_LINE * Math.max(0, Math.min(fontScale, DOTO_MAX_FONT_SCALE) - 1);
    const space = height - paddingTop - paddingBottom
        - (header === undefined ? 0 : aroundHeight.header + GAP)
        - (footer === undefined ? 0 : aroundHeight.footer + GAP);
    // The larger boxes where they all fit, the lower ones before anything is put away.
    const roomy = !dense && actions.length * (ROOMY + larger + GAP) - GAP <= space;
    const row = roomy ? ROOMY : DENSE;
    const rows = railRows(actions, more, space, row + larger);

    return (
        <YStack testID={testID} collapsable={false}
                onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
                position="absolute" top={top} bottom={0} right={insetRight} width={RAIL_WIDTH}
                backgroundColor={raised ? palette.none : palette.base}
                borderLeftWidth={1} borderLeftColor={palette.line}
                accessibilityElementsHidden={covered}
                importantForAccessibility={covered ? "no-hide-descendants" : "auto"}>
            <ScrollView showsVerticalScrollIndicator={false}
                        contentContainerStyle={{
                            flexGrow: 1, gap: GAP, paddingHorizontal: 8,
                            paddingTop, paddingBottom
                        }}>
                {header !== undefined && (
                    <YStack onLayout={(event) => {
                        const laid = event.nativeEvent.layout.height;
                        setAroundHeight((was) => ({...was, header: laid}));
                    }}>{header}</YStack>
                )}
                {rows.map((action) => {
                    const disabled = action.disabled ?? false;
                    const filled = (action.primary ?? false) && !disabled;
                    const ink = disabled ? palette.muted : filled ? onAccent.text
                        : action.danger ? palette.danger : recipeInk;
                    return (
                        <Pressable key={action.key} testID={`action-${action.key}`}
                                   accessibilityRole="button"
                                   accessibilityLabel={action.accessibilityLabel ?? action.label}
                                   accessibilityState={{disabled, expanded: action.expanded}}
                                   disabled={disabled}
                                   onPress={action.onPress}
                                   style={({pressed}) => ({opacity: pressed ? 0.6 : 1})}>
                            <YStack alignItems="center" justifyContent="center"
                                    gap={roomy ? "$2" : "$1"} minHeight={row}
                                    paddingVertical={roomy ? "$2" : "$1"} borderRadius="$4"
                                    borderWidth={1}
                                    borderColor={filled ? fill
                                        : disabled ? palette.line : action.expanded ? recipeInk : edge}
                                    backgroundColor={filled ? fill : palette.none}>
                                <DotIcon name={action.icon} size={20} color={ink}/>
                                <DotMatrixText fontSize={11} weight="bold"
                                               letterSpacing={action.label.length > 7 ? 0.2 : 1}
                                               color={ink} numberOfLines={1}>
                                    {action.label.toUpperCase()}
                                </DotMatrixText>
                            </YStack>
                        </Pressable>
                    );
                })}
                {footer !== undefined && (
                    <YStack marginTop="auto" onLayout={(event) => {
                        const laid = event.nativeEvent.layout.height;
                        setAroundHeight((was) => ({...was, footer: laid}));
                    }}>{footer}</YStack>
                )}
            </ScrollView>
        </YStack>
    );
}
