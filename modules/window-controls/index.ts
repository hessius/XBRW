import {requireNativeView, requireOptionalNativeModule} from "expo";
import type {ComponentType} from "react";
import {Platform, type NativeSyntheticEvent, type ViewProps} from "react-native";

type Props = ViewProps & {
    /** The corner they cover, from the top left. Zero when they cover none of the view. */
    onControls: (event: NativeSyntheticEvent<{width: number; height: number}>) => void;
};

/** Null off iOS, and in a build made before this module was added. */
export const WindowControlsView: ComponentType<Props> | null =
    Platform.OS === "ios" && requireOptionalNativeModule("WindowControls") !== null
        ? requireNativeView<Props>("WindowControls") : null;
