import {useWindowDimensions} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import {wideWidth, type Box, type SideInsets} from "@/library/wideLayout";

export type WideLayout = {
    /** The width between the side insets when two panes fit, or null. */
    wide: number | null;
    /**
     * The side insets. Zero on a phone held upright. On an unfolded iPhone Duo
     * only the side with the camera and status column has one, so the two are
     * never assumed equal.
     */
    insets: SideInsets;
};

/**
 * Whether this screen has room for its two-pane layout.
 *
 * @param box the space the screen really has, for one that may not fill the
 *            window. Absent means the window.
 */
export function useWideLayout(box?: Box): WideLayout {
    const {width, height, fontScale} = useWindowDimensions();
    const {left, right} = useSafeAreaInsets();
    const insets = {left, right};
    return {wide: wideWidth(box ?? {width, height}, insets, fontScale), insets};
}
