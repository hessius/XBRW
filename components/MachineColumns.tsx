import React, {useLayoutEffect, useState} from "react";
import {StyleSheet, useWindowDimensions, View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import MachinePane from "@/components/MachinePane";
import {useAppearance} from "@/hooks/useAppearance";
import {useSavedMachines} from "@/hooks/useSavedMachines";
import {useSetting} from "@/hooks/useSetting";
import {arrange, columnsOf} from "@/library/panes/arrangement";
import {closeColumns, publishColumns} from "@/library/panes/columnsState";
import {machineColumns} from "@/library/wideLayout";

/**
 * Home, or a column for each machine in its place.
 *
 * Put around the first screen of the app's stack. The columns open when they
 * are asked for and two machines fit. From then on they stay, be it one at a
 * time: a column holds a recipe being edited or a brew being watched, and
 * neither a narrower window nor asking for one machine may throw that away.
 */
export default function MachineColumns({children}: {children: React.ReactNode}) {
    const {width, height} = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const {machines, activeId} = useSavedMachines();
    const [wanted] = useSetting("machinesSideBySide");
    const saved = machines.map(({id}) => id);
    const room = machineColumns({width, height}, insets);

    const [open, setOpen] = useState(false);
    const several = saved.length > 1;
    const opens = several && (open || (wanted && room > 1));
    if (opens !== open) setOpen(opens);

    // Nothing in use, as after forgetting the machine that was: the first will do.
    const inUse = saved.includes(activeId) ? activeId : saved[0] ?? "";
    const count = wanted ? Math.min(room, saved.length) : 1;
    const [held, setHeld] = useState(() => arrange({order: [], inUse}, saved, inUse, count));
    const arrangement = arrange(held, saved, inUse, count);
    if (arrangement !== held) setHeld(arrangement);
    const shown = opens ? columnsOf(arrangement, count) : [];
    const each = width / Math.max(1, shown.length);

    // Before the frame is painted, so the brew bar and the theme around the
    // columns do not draw one frame of their own.
    useLayoutEffect(() => {
        publishColumns({room, open: opens, shown, inUse, width: each});
    });
    useLayoutEffect(() => closeColumns, []);

    if (!opens) return children;
    return <Columns shown={shown} saved={saved} width={each} height={height}/>;
}

function Columns({shown, saved, width, height}: {
    shown: readonly string[]; saved: readonly string[]; width: number; height: number;
}) {
    const {palette} = useAppearance();
    const insets = useSafeAreaInsets();
    // A column that lost its place to another machine is kept, out of sight.
    const [visited, setVisited] = useState<readonly string[]>(shown);
    const mounted = [
        ...visited.filter((id) => saved.includes(id)), ...shown.filter((id) => !visited.includes(id))
    ];
    if (mounted.length !== visited.length) setVisited(mounted);

    return (
        <View testID="machine-columns" style={{flex: 1}}>
            {mounted.map((id) => {
                const at = shown.indexOf(id);
                const leads = at === 0;
                const ends = at === shown.length - 1;
                return (
                    <View key={id} testID={`machine-column-${id}`}
                          style={at < 0 ? {display: "none"}
                              : {position: "absolute", top: 0, bottom: 0, left: at * width, width}}>
                        <MachinePane machineId={id} width={width} height={height} leads={leads} ends={ends}
                                     insets={{
                                         top: insets.top, bottom: insets.bottom,
                                         left: leads ? insets.left : 0, right: ends ? insets.right : 0
                                     }}/>
                        {at > 0 && <View pointerEvents="none" style={{
                            position: "absolute", top: 0, bottom: 0, left: 0,
                            width: StyleSheet.hairlineWidth, backgroundColor: palette.line
                        }}/>}
                    </View>
                );
            })}
        </View>
    );
}
