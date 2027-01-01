import {useSyncExternalStore} from "react";
import {sharedMachineControls} from "@/hooks/useMachine";
import {usePane} from "@/hooks/usePane";
import {sharedSettings} from "@/hooks/useSetting";
import type MachineControls from "@/library/machine/MachineControls";

/** Route subscriptions do not own the controller or its lease. */
export function useMachineControls(injected?: MachineControls) {
    // Read as state, so a screen follows the machine in use when it changes. Not
    // with a controller handed in, which must not open the settings store.
    const inUse = useSyncExternalStore(
        (listener) => injected === undefined ? sharedSettings().subscribe(listener) : () => {},
        () => injected === undefined ? sharedSettings().get("machineDeviceId") : ""
    );
    const pane = usePane();
    const controls = injected ?? sharedMachineControls(pane?.machineId ?? inUse);
    const snapshot = useSyncExternalStore(controls.subscribe, controls.getSnapshot, controls.getSnapshot);
    return {controls, snapshot};
}
