import {requireNativeView, requireOptionalNativeModule} from "expo";
import type {ComponentType} from "react";
import {Platform, type NativeSyntheticEvent, type ViewProps} from "react-native";

type Props = ViewProps & {
    /** The corner to keep out of, from the top left: the controls', or a rounded corner's. */
    onControls: (event: NativeSyntheticEvent<{width: number; height: number}>) => void;
};

/** Null off iOS, and in a build made before this module was added. */
export const WindowControlsView: ComponentType<Props> | null =
    Platform.OS === "ios" && requireOptionalNativeModule("WindowControls") !== null
        ? requireNativeView<Props>("WindowControls") : null;
