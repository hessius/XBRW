import {useWindowDimensions} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import {useHalfFolded} from "@/hooks/useHalfFolded";
import {foldOf, wideWidth, type Box, type Fold, type SideInsets} from "@/library/wideLayout";

export type WideLayout = {
    /** The width between the side insets when two panes fit, or null. */
    wide: number | null;
    /**
     * The side insets. Zero on a phone held upright. On an unfolded iPhone Duo
     * only the side with the camera and status column has one, so the two are
     * never assumed equal.
     */
    insets: SideInsets;
    /**
     * The two halves of a phone standing half folded, or of an upright screen the
     * size of an iPad's, or null. Never with `wide`.
     */
    fold: Fold | null;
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
    const halfFolded = useHalfFolded();
    const space = box ?? {width, height};
    return {
        wide: wideWidth(space, insets, fontScale), insets,
        fold: foldOf(space, height, halfFolded, fontScale)
    };
}
