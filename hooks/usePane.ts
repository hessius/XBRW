import {createContext, useContext} from "react";

import type {MoveGuard, ScreenRouter} from "@/hooks/steadyRouter";
import type {Settings} from "@/library/Settings";

/**
 * One machine's column: a whole phone view beside others in the same window.
 *
 * What is here never changes while the column is open, so reading it costs a
 * screen no repaint. What does change is in the two contexts below.
 */
export type Pane = {
    /** The saved machine this column is for, for as long as it exists. */
    machineId: string;
    settings: Settings;
    /** Moves this column's own stack and no other. */
    router: ScreenRouter;
    guard: MoveGuard;
    /** Make this column's machine the one in use, as touching it does. */
    focus: () => void;
    /** Whether it is. Asked when something arrives that only one column may take. */
    isInUse: () => boolean;
};

/** What changes in a column as it is used. */
export type PaneNow = {
    /** The route on top, as `usePathname` would say it. */
    path: string;
    /** The leftmost column on screen, which asks what the app only asks once. */
    leads: boolean;
    ratingNoteOpen: boolean;
    setRatingNoteOpen: (open: boolean) => void;
};

export const PaneContext = createContext<Pane | null>(null);
export const PaneNowContext = createContext<PaneNow | null>(null);

/** The column this is drawn in, or null when the app has the window to itself. */
export function usePane(): Pane | null {
    return useContext(PaneContext);
}

export function usePaneNow(): PaneNow | null {
    return useContext(PaneNowContext);
}
