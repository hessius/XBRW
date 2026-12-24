import {Platform} from "react-native";

const os = Platform.OS;
const isPad = Object.getOwnPropertyDescriptor(Platform, "isPad");

/** An 11-inch iPad on its side, and upright. */
export const PAD_LANDSCAPE = {width: 1210, height: 834};
export const PAD_UPRIGHT = {width: 834, height: 1210};

/** Be an iPad until `restorePlatform`, in both Jest projects. */
export function beAnIPad(): void {
    Platform.OS = "ios";
    Object.defineProperty(Platform, "isPad", {configurable: true, get: () => true});
}

export function restorePlatform(): void {
    Platform.OS = os;
    if (isPad === undefined) delete (Platform as {isPad?: boolean}).isPad;
    else Object.defineProperty(Platform, "isPad", isPad);
}
