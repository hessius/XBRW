import React, {useEffect, useState} from "react";
import {Pressable, View} from "react-native";
import {useSharedValue, withTiming} from "react-native-reanimated";

import DotMatrixText from "@/components/DotMatrixText";
import {themeSwatch} from "@/constants/colors";
import {DURATION, EASING, useReducedMotion} from "@/constants/motion";
import {OVER} from "@/constants/brewCopy";
import {useAppearance} from "@/hooks/useAppearance";
import {useLiveBrews} from "@/hooks/useLiveBrew";
import {
    machineColourOf, machineLabel, machineMarks, type SavedMachine
} from "@/library/machine/savedMachines";

/** The HIG's smallest comfortable target, as in `HomeHeader`. */
const TOUCH_TARGET = 44;
const BUTTON = 30;
/** Round the button of a machine that is brewing. */
const RING = 38;
/** What the name keeps for itself before any other machine gets a button. */
const NAME_ROOM = 120;
/** A single other machine is worth a tighter name, so it keeps its button here. */
const TIGHT_NAME_ROOM = 96;
/** A name longer than this is set smaller, or most of it would be cut off. */
const LONG_NAME = 7;
const LONG_NAME_FONT_SIZE = 20;

type Props = {
    machines: SavedMachine[];
    activeId: string;
    /** Machines with a column of their own beside this one, which get no button. */
    beside?: readonly string[];
    fontSize: number;
    /** One above the other, for the rail, whose height the caller knows. */
    vertical?: boolean;
    /** The most buttons to draw, on top of what the width allows. */
    most?: number;
    onChoose: (id: string) => void;
    /** Every machine, with who is nearby and a rescan. */
    onOpenList: () => void;
};

/** How many round buttons fit beside the name in `width`. */
export function buttonsThatFit(width: number): number {
    const roomy = Math.floor((width - NAME_ROOM) / TOUCH_TARGET);
    return Math.max(roomy, width >= TIGHT_NAME_ROOM + TOUCH_TARGET ? 1 : 0);
}

function RoundButton({mark, label, fill, ink, ringed = false, onPress}: {
    mark: string; label: string; fill: string; ink: string; ringed?: boolean; onPress: () => void;
}) {
    const {palette} = useAppearance();
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
                   style={({pressed}) => ({
                       width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: "center",
                       justifyContent: "center", transform: [{scale: pressed ? 0.94 : 1}]
                   })}>
            {ringed && <View testID="machine-tab-brewing" style={{
                position: "absolute", width: RING, height: RING, borderRadius: RING / 2,
                borderWidth: 2, borderColor: palette.text
            }}/>}
            <View style={{
                width: BUTTON, height: BUTTON, borderRadius: BUTTON / 2, borderWidth: 1.5,
                borderColor: palette.dim, backgroundColor: fill,
                alignItems: "center", justifyContent: "center"
            }}>
                <DotMatrixText fontSize={mark.length > 1 ? 11 : 15} weight="extrabold" letterSpacing={0}
                               maxFontSizeMultiplier={1} color={ink}>
                    {mark}
                </DotMatrixText>
            </View>
        </Pressable>
    );
}

/**
 * The saved machines, in the row the wordmark otherwise has.
 *
 * Only with two or more saved. The machine in use says its name, and each of
 * the others is a round button that switches to it in one tap. The name comes
 * first and the rest keep their order, so with two machines the button to go
 * back is always where the last tap was.
 *
 * A button wears its machine's theme when it has one, and its colour when not,
 * which is what the whole app will look like after the tap. A ring round it
 * says that machine is brewing.
 *
 * The name opens the full list. Machines there is no room for are only there,
 * and a last button says how many. Scrolled, the header needs the width for
 * its own keys and only the name is left.
 */
export default function MachineTabs({
    machines, activeId, beside = [], fontSize, vertical = false, most = Infinity, onChoose, onOpenList
}: Props) {
    const appearance = useAppearance();
    const {palette} = appearance;
    const reduced = useReducedMotion();
    // The count rather than the width, so the slide of the keys beside it does
    // not repaint this on every frame. Before the first layout, what a phone fits.
    const [fits, setFits] = useState(2);

    const brewing = useLiveBrews().filter(({run}) => !OVER.has(run.phase.name))
        .map(({run}) => run.machineId);

    const marks = machineMarks(machines);
    const all = machines.map((machine, index) => ({machine, name: machineLabel(machine, index), mark: marks[index]}));
    const active = all.find(({machine}) => machine.id === activeId);
    const others = all.filter(({machine}) => machine.id !== activeId && !beside.includes(machine.id));
    const room = Math.min(most, vertical ? Infinity : fits);
    const shown = others.length <= room ? others : others.slice(0, Math.max(0, room - 1));
    const hidden = others.length - shown.length;
    const name = active?.name ?? "No machine";

    const drawn = Array.from(name).length > LONG_NAME ? Math.min(fontSize, LONG_NAME_FONT_SIZE) : fontSize;
    const size = useSharedValue(drawn);
    useEffect(() => {
        size.value = reduced
            ? drawn
            : withTiming(drawn, {duration: DURATION.base, easing: EASING.inOut});
    }, [drawn, reduced, size]);

    return (
        <View testID="machine-tabs"
              onLayout={vertical ? undefined : (event) => setFits(buttonsThatFit(event.nativeEvent.layout.width))}
              style={vertical ? {width: "100%", alignItems: "center"}
                  : {flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center"}}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${name}, machine in use`}
                       accessibilityHint="Shows all your machines" onPress={onOpenList}
                       style={({pressed}) => ({
                           minHeight: TOUCH_TARGET, justifyContent: "center", flexShrink: 1,
                           maxWidth: "100%", opacity: pressed ? 0.7 : 1
                       })}>
                <DotMatrixText testID="machine-tabs-name" fontSize={drawn} animatedFontSize={size}
                               weight="extrabold" letterSpacing={vertical ? 0 : 1} color={palette.text}
                               numberOfLines={1}>
                    {name.toUpperCase()}
                </DotMatrixText>
            </Pressable>
            {shown.map(({machine, name: label, mark}) => {
                const busy = brewing.includes(machine.id);
                const swatch = machine.theme === undefined ? undefined : themeSwatch(machine.theme);
                const fill = swatch?.fill ?? appearance.machineColour(machineColourOf(machine)).ink;
                return <RoundButton key={machine.id} mark={mark} fill={fill}
                                    label={busy ? `Switch to ${label}, brewing` : `Switch to ${label}`}
                                    ringed={busy}
                                    ink={swatch?.ink ?? appearance.onFill(fill).text}
                                    onPress={() => onChoose(machine.id)}/>;
            })}
            {hidden > 0 && room > 0 && (
                <RoundButton mark={`+${hidden}`} label={`${hidden} more machine${hidden === 1 ? "" : "s"}`}
                             fill={palette.raised} ink={palette.text} onPress={onOpenList}/>
            )}
        </View>
    );
}
