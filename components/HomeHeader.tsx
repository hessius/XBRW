import React, {useEffect} from "react";
import Animated, {useAnimatedStyle, useSharedValue, withTiming} from "react-native-reanimated";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {XStack, YStack} from "tamagui";

import DotIcon from "@/components/DotIcon";
import HomeTitle from "@/components/HomeTitle";
import MachineDot from "@/components/MachineDot";
import MachineTabs from "@/components/MachineTabs";
import {TITLE_FONT_SIZE, TITLE_FONT_SIZE_COMPACT} from "@/components/ScreenTitle";
import type {MachineColour} from "@/constants/colors";
import {useAppearance} from "@/hooks/useAppearance";
import {useTitleBar} from "@/hooks/useTitleBar";
import {useCameraCorner} from "@/hooks/useCameraCorner";
import type {DotIconName} from "@/constants/dotIcons";
import {DURATION, EASING, useReducedMotion} from "@/constants/motion";
import type {LinkStatus} from "@/hooks/useMachine";
import type {SavedMachine} from "@/library/machine/savedMachines";

const ACTION_ICON_SIZE = 20;

/**
 * The smallest comfortable touch target, per the HIG. The glyphs are padded out
 * to this rather than given `hitSlop`, because hit slop on adjacent controls
 * overlaps into the gap between them and the later sibling wins — which here
 * would put "settings" under a tap aimed at "import".
 */
const TOUCH_TARGET = 44;
const ACTION_PADDING = (TOUCH_TARGET - ACTION_ICON_SIZE) / 2;

/**
 * The width the arriving glyphs occupy once they have landed.
 *
 * It is stated rather than measured because the animation has to know the
 * target before the glyphs have anywhere to be measured in: they start at zero
 * width, so an `onLayout` would report zero and the slide would never leave.
 * Each glyph is exactly one touch target wide by construction above.
 */
const slideWidth = (glyphs: number) => TOUCH_TARGET * glyphs;

type ActionProps = {
    icon: DotIconName;
    label: string;
    onPress: () => void;
    active?: boolean;
    disabled?: boolean;
};

function Action({icon, label, onPress, active = false, disabled = false}: ActionProps) {
    const {palette} = useAppearance();
    return (
        <XStack
            testID="home-header-action"
            accessible
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{disabled}}
            onPress={disabled ? undefined : onPress}
            padding={ACTION_PADDING}
            opacity={disabled ? 0.4 : 1}
            pressStyle={disabled ? undefined : {opacity: 0.6}}>
            <DotIcon name={icon} size={ACTION_ICON_SIZE}
                     color={active ? palette.success : palette.dim}/>
        </XStack>
    );
}

/** What {@link HomeKeys} draws, in the header or on the rail. */
type KeysProps = {
    collapsed: boolean;
    /** The machine link status, for the dot. */
    machineStatus?: LinkStatus;
    /** The tank is low on a machine with no tap, for the dot's one-off warning. */
    machineAlarm?: boolean;
    /** Called when the user taps the machine dot. */
    onMachinePress?: () => void;
    /**
     * The machine in use, with two or more saved: the dot draws in its display colour
     * while connected and says its name. Absent with one or none.
     */
    machine?: {name: string; colour: MachineColour};
    /**
     * Called when the user holds the machine dot. With two or more saved this
     * opens the machine picker; absent, a hold does what a tap does.
     */
    onMachineLongPress?: () => void;
    /**
     * Opens the brew history.
     *
     * Optional so a caller that has no history to show can leave the slot
     * empty rather than draw a button onto a screen with nothing behind it.
     */
    onBrewHistory?: () => void;
    onSettings: () => void;
    /** Puts the machines side by side, or gives this one the window. Absent without the room. */
    columns?: {open: boolean; toggle: () => void};
};

/** The buttons that leave the library, or ask about the machine. */
export function HomeKeys({
    collapsed, machineStatus, machineAlarm = false, onMachinePress = () => undefined,
    machine, onMachineLongPress, onBrewHistory, onSettings, columns
}: KeysProps) {
    return (
        <>
            {/* Not while the header is short: the machine's name needs the width. */}
            {columns !== undefined && !collapsed && (
                <Action icon="columns" active={columns.open}
                        label={columns.open ? "Show one machine" : "Show machines side by side"}
                        onPress={columns.toggle}/>
            )}
            {machineStatus !== undefined && (
                <MachineDot
                    status={machineStatus}
                    collapsed={collapsed}
                    alarm={machineAlarm}
                    machine={machine}
                    onPress={onMachinePress}
                    onLongPress={onMachineLongPress}
                    accessibilityHint={onMachineLongPress === undefined
                        ? undefined
                        : "Shows the machine panel. Hold to switch machines."}
                    longPressActionLabel={onMachineLongPress === undefined
                        ? undefined
                        : "Switch machine"}
                />
            )}
            {/* History belongs here rather than beside the search and the
                filters: those act on the library that is on screen, and this
                leaves it for a different screen. */}
            {onBrewHistory !== undefined && (
                <Action icon="history" label="Brew history" onPress={onBrewHistory}/>
            )}
            <Action icon="settings" label="Settings" onPress={onSettings}/>
        </>
    );
}

type Props = KeysProps & {
    count: number;
    /** Whether the list has scrolled far enough for the tiles to have gone. */
    collapsed: boolean;
    /**
     * The title and every key stand on the rail beside this column, which
     * leaves the header the machine panel alone.
     */
    inRail?: boolean;
    /** False until sub-project 5 gives import a way to be handed a recipe. */
    canImport?: boolean;
    /** With two or more saved, their names take the wordmark's place. */
    tabs?: {
        machines: SavedMachine[]; activeId: string;
        onChoose: (id: string) => void; onOpenList: () => void;
    };
    /** Called when the user taps TRY NOW in the popover. */
    onMachineConnect?: () => void;
    /**
     * Rendered directly beneath the header row.
     *
     * A node rather than the machine's readings themselves: the header should
     * not have to know what a water level is to be able to make room for one.
     */
    machinePanel?: React.ReactNode;
    /** Absent on a device that reads no cards. */
    onScan?: () => void;
    onImport: () => void;
    onNew: () => void;
};

/**
 * The home screen's header, in both of its two states.
 *
 * Collapsed, it takes in the two primary actions that were CTA tiles a moment
 * ago and shrinks the title to make room. Expanded, it deliberately does not
 * show them: the tiles below are those actions, and showing both would be two
 * affordances for one job.
 *
 * Settings and the edit toggle are present in both states. No action is ever
 * only reachable in one of them — that is what allows the collapse to be this
 * aggressive.
 */
export default function HomeHeader({
    count,
    collapsed,
    inRail = false,
    canImport = true,
    machineStatus,
    machineAlarm,
    onMachinePress,
    machine,
    onMachineLongPress,
    tabs,
    onMachineConnect = () => undefined,
    onBrewHistory,
    machinePanel,
    onScan,
    onImport,
    onNew,
    onSettings,
    columns
}: Props) {
    const insets = useSafeAreaInsets();
    const corner = useCameraCorner();
    const named = useTitleBar();

    const reduced = useReducedMotion();
    const arrivingWidth = slideWidth(onScan === undefined ? 2 : 3);

    // Two values, not one. Under Reduced Motion the glyphs must still fade, so
    // the user sees that the header changed — but they must not travel, so the
    // width is set outright. Driving both from a single progress value would
    // make one of the two behaviours impossible to express.
    const travel = useSharedValue(collapsed ? 1 : 0);
    const fade = useSharedValue(collapsed ? 1 : 0);

    useEffect(() => {
        const target = collapsed ? 1 : 0;
        travel.value = reduced
            ? target
            : withTiming(target, {duration: DURATION.base, easing: EASING.out});
        fade.value = withTiming(target, {
            duration: reduced ? DURATION.fast : DURATION.base,
            easing:   EASING.out
        });
    }, [collapsed, reduced, travel, fade]);

    const slide = useAnimatedStyle(() => ({
        width:   travel.value * arrivingWidth,
        opacity: fade.value
    }));

    const arriving = (
        <XStack alignItems="center" width={arrivingWidth}>
            {onScan !== undefined && (
                <Action icon="scan" label="Read a card" onPress={onScan}/>
            )}
            <Action icon="import" label="Import a recipe"
                    disabled={!canImport} onPress={onImport}/>
            <Action icon="plus" label="Create a recipe" onPress={onNew}/>
        </XStack>
    );

    return (
        // The screen has no navigation bar to clear the status bar for it, so
        // the header carries the top inset itself -- on the wrapper now, so
        // that the panel below the row is inside the header's box and pushes
        // the list down rather than covering it.
        <YStack testID="home-header-inset" paddingTop={insets.top + 8}>
            {/* The row's spacing is bottom-only: the top spacing is the wrapper's
                inset, and a top padding here would add to it rather than be
                overridden by it, dropping the header lower than it used to sit. */}
            {!inRail && (
            <XStack testID="home-header"
                    alignItems="center" justifyContent="space-between" gap="$2"
                    paddingLeft="$3" paddingRight={12 + corner.width} paddingBottom="$2"
                    minHeight={Math.max(0, corner.height - insets.top - 8)}>
                {/* In a window the bar at its top has the name, but not the machines. */}
                {tabs !== undefined
                    ? <MachineTabs {...tabs}
                                   fontSize={collapsed ? TITLE_FONT_SIZE_COMPACT : TITLE_FONT_SIZE}/>
                    : named ? <YStack/> : (
                        <HomeTitle count={count} collapsed={collapsed}
                                   fontSize={collapsed ? TITLE_FONT_SIZE_COMPACT : TITLE_FONT_SIZE}/>
                    )}

                <XStack alignItems="center">
                    {/* The arriving glyphs go at the left edge of the group. The
                        group is right-aligned, so it grows leftwards and edit and
                        settings stay exactly where the user last saw them —
                        inserting in the middle would slide them sideways every
                        time the list crossed the threshold.

                        They stay mounted at zero width rather than being added and
                        removed, so the width is something that can be animated;
                        mounting them made the slot appear in one frame, and no
                        amount of fading hid that. Zero width is only a visual
                        absence, so they are also taken out of the accessibility
                        tree and made untappable while parked. */}
                    <Animated.View testID="home-header-slide"
                                   style={[slide, {overflow: "hidden"}]}
                                   pointerEvents={collapsed ? "auto" : "none"}
                                   accessibilityElementsHidden={!collapsed}
                                   importantForAccessibility={
                                       collapsed ? "auto" : "no-hide-descendants"
                                   }>
                        {arriving}
                    </Animated.View>
                    <HomeKeys collapsed={collapsed} machineStatus={machineStatus}
                              machineAlarm={machineAlarm} machine={machine}
                              onMachinePress={onMachinePress}
                              onMachineLongPress={onMachineLongPress}
                              onBrewHistory={onBrewHistory} onSettings={onSettings} columns={columns}/>
                </XStack>
            </XStack>
            )}
            {machinePanel}
        </YStack>
    );
}
