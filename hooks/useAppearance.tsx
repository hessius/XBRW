import React, {createContext, useContext, useEffect, useRef, useSyncExternalStore} from "react";
import {Theme} from "tamagui";

import {resolveAppearance, type Appearance} from "@/constants/colors";
import {usePane} from "@/hooks/usePane";
import {useSavedMachines} from "@/hooks/useSavedMachines";
import {useSetting} from "@/hooks/useSetting";
import {readAppearanceChoice, type AppearanceChoice} from "@/library/appearance";
import {themedMachine} from "@/library/machine/savedMachines";
import type {Notice} from "@/library/notify";
import {columnsState, subscribeToColumns} from "@/library/panes/columnsState";
import type {Settings} from "@/library/Settings";

type AppearanceContextValue = Appearance & {
    solidControlLabels: boolean;
    /** The machine whose own theme is on, or null when the app's is. */
    themedBy: string | null;
};

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

export function AppearanceScope({choice, solidControlLabels = false, themedBy = null, children}: {
    choice: AppearanceChoice;
    solidControlLabels?: boolean;
    themedBy?: string | null;
    children: React.ReactNode;
}) {
    const appearance = resolveAppearance(choice);
    return (
        <AppearanceContext.Provider value={{...appearance, solidControlLabels, themedBy}}>
            <Theme name={appearance.scheme}>{children}</Theme>
        </AppearanceContext.Provider>
    );
}

export function useAppearance(): AppearanceContextValue {
    const appearance = useContext(AppearanceContext);
    if (appearance === null) throw new Error("AppearanceScope is missing");
    return appearance;
}

const severalShown = () => columnsState().shown.length > 1;

export function AppearanceProvider({settings, onInvalidPreferences, children}: {
    settings?: Settings;
    onInvalidPreferences: (notice: Notice) => void;
    children: React.ReactNode;
}) {
    const [appearanceTheme] = useSetting("appearanceTheme", settings);
    const [recipeColourMode] = useSetting("recipeColourMode", settings);
    const [solidControlLabels] = useSetting("solidControlLabels", settings);
    const {machines, activeId} = useSavedMachines(settings);
    // With several machines on screen each column has its machine's theme, and
    // what is around them the app's own: the machine in use changes at a touch.
    const several = useSyncExternalStore(subscribeToColumns, severalShown, severalShown);
    const pane = usePane();
    const themed = pane === null && several ? null : themedMachine(machines, activeId);
    const {choice, invalidKeys} = readAppearanceChoice(appearanceTheme, recipeColourMode);
    const invalidSignature = invalidKeys.length === 0
        ? null
        : JSON.stringify([appearanceTheme, recipeColourMode, invalidKeys]);
    const reported = useRef(new Set<string>());

    useEffect(() => {
        if (invalidSignature === null) {
            reported.current.clear();
        } else if (!reported.current.has(invalidSignature)) {
            reported.current.add(invalidSignature);
            onInvalidPreferences({
                tone: "error",
                message: "Some appearance preferences could not be read. Default choices are shown."
            });
        }
    }, [invalidSignature, onInvalidPreferences]);

    return (
        <AppearanceScope choice={themed === null ? choice : {...choice, theme: themed.theme}}
                         solidControlLabels={solidControlLabels} themedBy={themed?.name ?? null}>
            {children}
        </AppearanceScope>
    );
}
