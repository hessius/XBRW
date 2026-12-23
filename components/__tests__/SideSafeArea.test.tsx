import React from "react";
import {screen} from "@testing-library/react-native";
import {StyleSheet, Text} from "react-native";
import {
    SafeAreaFrameContext, SafeAreaInsetsContext, useSafeAreaFrame, useSafeAreaInsets
} from "react-native-safe-area-context";

import SideSafeArea from "@/components/SideSafeArea";
import {renderWithProviders} from "@/test-utils/render";

function Insets() {
    const {top, right} = useSafeAreaInsets();
    const {width} = useSafeAreaFrame();
    return <Text testID="insets">{`${top}/${right}/${width}`}</Text>;
}

async function show(route: string) {
    await renderWithProviders(
        <SafeAreaInsetsContext.Provider value={{top: 24, bottom: 21, left: 0, right: 84}}>
            <SafeAreaFrameContext.Provider value={{x: 0, y: 0, width: 951, height: 669}}>
                <SideSafeArea route={route}><Insets/></SideSafeArea>
            </SafeAreaFrameContext.Provider>
        </SafeAreaInsetsContext.Provider>
    );
    return StyleSheet.flatten(screen.getByTestId("side-safe-area").props.style);
}

describe("SideSafeArea", () => {
    it("keeps a screen clear of the status column, and says so once", async () => {
        expect((await show("settings")).paddingRight).toBe(84);
        expect(screen.getByTestId("insets")).toHaveTextContent("24/0/867");
    });

    it.each(["index", "editRecipe", "brewHistory", "brewRecord", "brew"])(
        "leaves %s to lay out its own sides", async (route) => {
            expect((await show(route)).paddingRight).toBe(0);
            expect(screen.getByTestId("insets")).toHaveTextContent("24/84/951");
        }
    );
});
