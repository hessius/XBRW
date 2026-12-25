import {createContext, useContext} from "react";
import {useWindowDimensions, type ScaledSize} from "react-native";

import type {Box} from "@/library/wideLayout";

/** The size of a machine's column. Null outside one. */
export const PaneSizeContext = createContext<Box | null>(null);

/**
 * The size a screen has to itself: the window, or its column of it.
 *
 * Every layout decision reads this and never `useWindowDimensions`, which
 * would answer for the whole iPad inside a column as wide as a phone.
 */
export function useScreenSize(): ScaledSize {
    const window = useWindowDimensions();
    const pane = useContext(PaneSizeContext);
    return pane === null ? window : {...window, width: pane.width, height: pane.height};
}
