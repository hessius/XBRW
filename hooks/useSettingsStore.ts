import {usePane} from "@/hooks/usePane";
import {sharedSettings} from "@/hooks/useSetting";
import type {Settings} from "@/library/Settings";

/**
 * The store to read at the moment something happens, rather than as state.
 *
 * Inside a machine's column that is the store that answers for its machine. A
 * function, so that a screen which may never ask does not open the store.
 */
export function useSettingsStore(): () => Settings {
    const pane = usePane();
    return () => pane?.settings ?? sharedSettings();
}

export default useSettingsStore;
