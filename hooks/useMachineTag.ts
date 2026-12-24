import type {MachineColour} from "@/constants/colors";
import {useAppearance} from "@/hooks/useAppearance";
import {useSavedMachines} from "@/hooks/useSavedMachines";
import {machineColourOf, machineLabel} from "@/library/machine/savedMachines";
import type {Settings} from "@/library/Settings";

export type MachineTagValue = {name: string; colour: MachineColour};

/**
 * What to call one machine where a brew is about it.
 *
 * Undefined with fewer than two saved, when naming it would be the same word
 * everywhere, and for a machine that has been forgotten since.
 *
 * @param id a saved machine's id. The machine in use when left out.
 */
export function useMachineTag(id?: string, settings?: Settings): MachineTagValue | undefined {
    const appearance = useAppearance();
    const {machines, activeId} = useSavedMachines(settings);
    const wanted = id ?? activeId;
    const index = machines.findIndex((machine) => machine.id === wanted);
    if (machines.length < 2 || index < 0) return undefined;
    return {
        name: machineLabel(machines[index], index),
        colour: appearance.machineColour(machineColourOf(machines[index]))
    };
}

export default useMachineTag;
