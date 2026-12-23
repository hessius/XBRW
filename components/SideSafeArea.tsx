import React, {useMemo} from "react";
import {View} from "react-native";
import {SafeAreaInsetsContext, useSafeAreaInsets} from "react-native-safe-area-context";

/**
 * The routes that lay out their own sides: they run a rail or a header's colour
 * up to the inset, so a margin around the whole screen would be wrong.
 */
const OWN_SIDES: ReadonlySet<string> = new Set([
    "index", "editRecipe", "brewHistory", "brewRecord", "brew"
]);

type Props = {route: string; children: React.ReactNode};

/**
 * Keeps a screen out from under the clock and battery at the side.
 *
 * An iPhone Duo puts them in a column down one side, closed and unfolded, and
 * they were drawn over the buttons at the right of Settings, Compare, Easy Mode
 * and Machine. Once around the navigator's screens rather than in each of them,
 * so a new screen has it without asking. The insets below it read zero at the
 * sides, or a child that clears them itself would do it twice.
 *
 * Always the same tree: a phone that folds must not remount its screen.
 */
export default function SideSafeArea({route, children}: Props) {
    const insets = useSafeAreaInsets();
    const own = OWN_SIDES.has(route);
    const {top, bottom, left, right} = insets;
    const inner = useMemo(
        () => own ? {top, bottom, left, right} : {top, bottom, left: 0, right: 0},
        [own, top, bottom, left, right]
    );

    return (
        <View testID="side-safe-area" style={{
            flex: 1, paddingLeft: left - inner.left, paddingRight: right - inner.right
        }}>
            <SafeAreaInsetsContext.Provider value={inner}>
                {children}
            </SafeAreaInsetsContext.Provider>
        </View>
    );
}
