import {useSyncExternalStore} from "react";

import {usePane} from "@/hooks/usePane";
import {Settings} from "@/library/Settings";

const values = new Map(Object.entries({
    machineDeviceId: "DEMO", machineName: "Demo xBloom", firstBrewDone: true
}).map(([key, value]) => [key, JSON.stringify(value)]));

const shared = new Settings({
    read:  (key) => values.get(key) ?? null,
    write: (key, value) => { values.set(key, value); }
});

export const sharedSettings = () => shared;

export function useSetting(key, given) {
    const settings = given ?? usePane()?.settings ?? shared;
    const value = useSyncExternalStore(settings.subscribe, () => settings.get(key));
    return [value, (next) => settings.set(key, next)];
}

export default useSetting;
