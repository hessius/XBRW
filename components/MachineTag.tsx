import React from "react";
import {XStack} from "tamagui";

import DotMatrixText from "@/components/DotMatrixText";
import MachineColourDot from "@/components/MachineColourDot";
import {useAppearance} from "@/hooks/useAppearance";
import type {MachineTagValue} from "@/hooks/useMachineTag";

/** Which machine a brew is on: its colour and its name, on one quiet line. */
export default function MachineTag({machine}: {machine: MachineTagValue}) {
    const {palette} = useAppearance();
    return (
        <XStack testID="machine-tag" alignItems="center" gap={6} accessible
                accessibilityLabel={`On ${machine.name}`}>
            <MachineColourDot colour={machine.colour.ink}/>
            <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.4} color={palette.text}
                           numberOfLines={1} style={{flexShrink: 1}}>
                {machine.name.toUpperCase()}
            </DotMatrixText>
        </XStack>
    );
}
