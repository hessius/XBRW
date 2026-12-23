import {act} from "@testing-library/react-native";
import {Dimensions} from "react-native";

/** iPhone Duo's inner display on its side, and its cover. */
export const UNFOLDED = {width: 951, height: 669};
/** The same display held upright, as it is when it stands half folded. */
export const UPRIGHT = {width: 669, height: 951};
export const FOLDED = {width: 466, height: 678};

const before = Dimensions.get("window");

/** Set the window before a render. */
export function setWindow({width, height}: {width: number; height: number}, fontScale = 1): void {
    const window = {width, height, scale: 3, fontScale};
    Dimensions.set({window, screen: window});
}

/** Fold or unfold a phone whose screen is already drawn. */
export async function fold(to: {width: number; height: number}): Promise<void> {
    await act(async () => setWindow(to));
}

/** Bend an unfolded phone to stand half folded, or flatten it again. */
export async function halfFold(half: boolean): Promise<void> {
    await act(async () => jest.requireMock("expo-hinge").__setHalfFolded(half));
}

export function restoreWindow(): void {
    jest.requireMock("expo-hinge").__setHalfFolded(false);
    Dimensions.set({window: before, screen: before});
}
