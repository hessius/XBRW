import React from "react";
import {screen} from "@testing-library/react-native";
import {StyleSheet, Text} from "react-native";
import {SafeAreaInsetsContext, useSafeAreaInsets} from "react-native-safe-area-context";

import SideSafeArea from "@/components/SideSafeArea";
import {renderWithProviders} from "@/test-utils/render";

function Insets() {
    const {top, right} = useSafeAreaInsets();
    return <Text testID="insets">{`${top}/${right}`}</Text>;
}

async function show(route: string) {
    await renderWithProviders(
        <SafeAreaInsetsContext.Provider value={{top: 24, bottom: 21, left: 0, right: 84}}>
            <SideSafeArea route={route}><Insets/></SideSafeArea>
        </SafeAreaInsetsContext.Provider>
    );
    return StyleSheet.flatten(screen.getByTestId("side-safe-area").props.style);
}

describe("SideSafeArea", () => {
    it("keeps a screen clear of the status column, and says so once", async () => {
        expect((await show("settings")).paddingRight).toBe(84);
        expect(screen.getByTestId("insets")).toHaveTextContent("24/0");
    });

    it.each(["index", "editRecipe", "brewHistory", "brewRecord", "brew"])(
        "leaves %s to lay out its own sides", async (route) => {
            expect((await show(route)).paddingRight).toBe(0);
            expect(screen.getByTestId("insets")).toHaveTextContent("24/84");
        }
    );
});
