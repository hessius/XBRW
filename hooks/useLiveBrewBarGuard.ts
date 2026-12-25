import {useLayoutEffect, useSyncExternalStore} from "react";

import {usePane} from "@/hooks/usePane";

type BarGuard = {
    covered: boolean;
    requestNavigation?: (navigate: () => void) => void;
};

// Only focused Easy Mode/tool hosts register here. This does not own or stop a brew.
// Each stands for its own machine's column, or for the app's own screens under "".
const guards = new Set<BarGuard & {where: string}>();
const listeners = new Set<() => void>();
const covered = (where: string) => [...guards].some(guard => guard.where === where && guard.covered);
const useWhere = () => usePane()?.machineId ?? "";
function publish(): void {
    for (const listener of listeners) listener();
}
function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function useLiveBrewBarGuard(enabled: boolean, guard: BarGuard): void {
    const {covered, requestNavigation} = guard;
    const where = useWhere();
    useLayoutEffect(() => {
        if (!enabled) return;
        const entry = {where, covered, requestNavigation};
        guards.add(entry);
        publish();
        return () => {
            guards.delete(entry);
            publish();
        };
    }, [enabled, where, covered, requestNavigation]);
}

export function useLiveBrewBarCovered(): boolean {
    const where = useWhere();
    const read = () => covered(where);
    return useSyncExternalStore(subscribe, read, read);
}

export function performLiveBrewBarAction(action: () => void, where = ""): void {
    if (!covered(where)) action();
}

export function requestLiveBrewBarNavigation(navigate: () => void, where = ""): void {
    if (covered(where)) return;
    const guard = [...guards].find(entry => entry.where === where && entry.requestNavigation !== undefined);
    if (guard?.requestNavigation !== undefined) guard.requestNavigation(navigate);
    else navigate();
}
