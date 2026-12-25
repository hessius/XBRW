import {createContext, useContext} from "react";
import {useLocalSearchParams} from "expo-router";

export type RouteParams = Record<string, string>;

/** The parameters of the screen this is in, inside a machine's column. */
export const PaneParamsContext = createContext<RouteParams | null>(null);

/**
 * What the screen was opened with.
 *
 * Expo Router answers for its own stack. A machine's column has a stack of its
 * own, which it knows nothing about.
 */
export function useRouteParams<T extends Record<string, string | string[] | undefined>>(): Partial<T> {
    const routed = useLocalSearchParams();
    const pane = useContext(PaneParamsContext);
    return (pane ?? routed) as Partial<T>;
}
