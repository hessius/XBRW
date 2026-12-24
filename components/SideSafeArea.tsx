import React, {useMemo, useState} from "react";
import {Dimensions, Platform, StyleSheet, View} from "react-native";
import {
    SafeAreaFrameContext, SafeAreaInsetsContext, useSafeAreaFrame, useSafeAreaInsets
} from "react-native-safe-area-context";

import WindowTitleBar from "@/components/WindowTitleBar";
import {CameraCornerContext} from "@/hooks/useCameraCorner";
import {TitleBarContext} from "@/hooks/useTitleBar";
import {cameraCorner, type Corner, hidesStatusBar, HIDDEN_STATUS_TOP, NO_CORNER} from "@/library/foldingPhone";
import {WindowControlsView} from "@/modules/window-controls";

/**
 * The routes that lay out their own sides: they run a rail or a header's colour
 * up to the inset, so a margin around the whole screen would be wrong.
 */
const OWN_SIDES: ReadonlySet<string> = new Set([
    "index", "editRecipe", "brewHistory", "brewRecord", "brew"
]);

/**
 * The least width that is the window's three buttons, which take 66. In full
 * screen, and in a sheet, the same measure answers for the rounded corner of
 * the display instead: 9 to 14 on the iPads tried.
 */
const CONTROLS_MIN_WIDTH = 40;

/**
 * What the last screen measured, for the next one to start from: a pushed
 * screen would otherwise draw one frame under the controls and then move.
 */
let lastControls: Corner = NO_CORNER;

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
 * In a window on an iPad the system draws its three buttons in the top left
 * corner. A bar with the app's name takes that strip, and the top inset below
 * it covers the bar, so every header clears it as it clears a status bar.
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

    // The brew screen can be a sheet that starts lower down, so it measures first.
    const [controls, setControls] = useState(route === "brew" ? NO_CORNER : lastControls);
    const bar = controls.width >= CONTROLS_MIN_WIDTH ? controls.height : 0;

    const own = OWN_SIDES.has(route);
    const clearTop = Math.max(top, bar, folding ? HIDDEN_STATUS_TOP : 0);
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
                        <TitleBarContext.Provider value={bar > 0}>
                            {children}
                        </TitleBarContext.Provider>
                    </CameraCornerContext.Provider>
                </SafeAreaFrameContext.Provider>
            </SafeAreaInsetsContext.Provider>
            {bar > 0 && <WindowTitleBar height={bar} top={top} clear={controls.width}/>}
            {WindowControlsView !== null && (
                <WindowControlsView style={StyleSheet.absoluteFill} pointerEvents="none"
                                    onControls={({nativeEvent: {width: w, height: h}}) => {
                                        const next = {width: w, height: h};
                                        if (route !== "brew") lastControls = next;
                                        setControls(next);
                                    }}/>
            )}
        </View>
    );
}
