import {Dimensions, Platform} from "react-native";

import {isHalfFolded} from "@/hooks/useHalfFolded";
import {foldOf, wideWidth} from "@/library/wideLayout";

export type BrewPresentation = "modal" | "fullScreenModal";

const chosen = new Map<string, BrewPresentation>();

/**
 * How the brew screen is put up, decided once for each time it is opened.
 *
 * iOS draws `modal` on a wide screen as a sheet narrower than the window, which
 * leaves no room for the graph beside the ladder. Decided once, because a
 * presentation that changed when the phone was folded would take down and
 * rebuild a screen that is showing a live brew.
 *
 * @param key the route's key, which is new each time the screen is opened
 */
export function brewPresentation(key: string): BrewPresentation {
    const known = chosen.get(key);
    if (known !== undefined) return known;
    const {width, height, fontScale} = Dimensions.get("window");
    const wide = Platform.OS === "ios"
        && (wideWidth({width, height}, {left: 0, right: 0}, fontScale) !== null
            || foldOf({width, height}, height, isHalfFolded(), fontScale) !== null);
    const presentation = wide ? "fullScreenModal" : "modal";
    chosen.set(key, presentation);
    return presentation;
}
