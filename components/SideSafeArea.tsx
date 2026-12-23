import React, {useMemo} from "react";
import {Dimensions, Platform, View} from "react-native";
import {
    SafeAreaFrameContext, SafeAreaInsetsContext, useSafeAreaFrame, useSafeAreaInsets
} from "react-native-safe-area-context";

import {CameraCornerContext} from "@/hooks/useCameraCorner";
import {cameraCorner, hidesStatusBar, HIDDEN_STATUS_TOP, NO_CORNER} from "@/library/foldingPhone";

/**
 * The routes that lay out their own sides: they run a rail or a header's colour
 * up to the inset, so a margin around the whole screen would be wrong.
 */
const OWN_SIDES: ReadonlySet<string> = new Set([
    "index", "editRecipe", "brewHistory", "brewRecord", "brew"
]);

type Props = {route: string; children: React.ReactNode};

/**
 * Keeps a screen clear of what the system or the hardware puts at its sides.
 *
 * Once around the navigator's screens rather than in each of them, so a new
 * screen has it without asking. The insets below it read zero at the sides, or
 * a child that clears them itself would do it twice, and the frame is the width
 * that is left. A screen that sizes a chart reads that frame and not the window.
 *
 * On a closed iPhone Duo there is no side to clear, only the camera's corner,
 * and that is the headers' business (`useCameraCorner`).
 *
 * Always the same tree: a phone that folds must not remount its screen.
 */
export default function SideSafeArea({route, children}: Props) {
    const {top, bottom, left, right} = useSafeAreaInsets();
    const {x, y, width, height} = useSafeAreaFrame();
    const folding = hidesStatusBar(Platform.OS, Dimensions.get("screen"));
    const corner = useMemo(
        () => folding ? cameraCorner({width, height}, right) : NO_CORNER,
        [folding, width, height, right]
    );

    const own = OWN_SIDES.has(route);
    const clearTop = folding ? Math.max(top, HIDDEN_STATUS_TOP) : top;
    // What the screen is left to clear, and what is cleared around it.
    const insetLeft = own ? left : 0;
    const insetRight = own && corner.width === 0 ? right : 0;
    const paddingLeft = left - insetLeft;
    const paddingRight = corner.width > 0 ? 0 : right - insetRight;

    const inner = useMemo(
        () => ({top: clearTop, bottom, left: insetLeft, right: insetRight}),
        [clearTop, bottom, insetLeft, insetRight]
    );
    const innerFrame = useMemo(
        () => ({x: x + paddingLeft, y, width: width - paddingLeft - paddingRight, height}),
        [x, y, width, height, paddingLeft, paddingRight]
    );

    return (
        <View testID="side-safe-area" style={{flex: 1, paddingLeft, paddingRight}}>
            <SafeAreaInsetsContext.Provider value={inner}>
                <SafeAreaFrameContext.Provider value={innerFrame}>
                    <CameraCornerContext.Provider value={corner}>
                        {children}
                    </CameraCornerContext.Provider>
                </SafeAreaFrameContext.Provider>
            </SafeAreaInsetsContext.Provider>
        </View>
    );
}
