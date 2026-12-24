import React from "react";
import {act, screen} from "@testing-library/react-native";
import {Platform, StyleSheet, Text} from "react-native";
import {
    SafeAreaFrameContext, SafeAreaInsetsContext, useSafeAreaFrame, useSafeAreaInsets
} from "react-native-safe-area-context";

import ScreenHeader from "@/components/ScreenHeader";
import SideSafeArea from "@/components/SideSafeArea";
import {FOLDED, restoreWindow, setWindow, UNFOLDED} from "@/test-utils/foldable";
import {renderWithProviders} from "@/test-utils/render";

type Report = (event: {nativeEvent: {width: number; height: number}}) => void;
let mockReport: Report = () => {};
jest.mock("@/modules/window-controls", () => ({
    WindowControlsView: ({onControls}: {onControls: Report}) => {
        mockReport = onControls;
        return null;
    }
}));

const OWN = ["index", "editRecipe", "brewHistory", "brewRecord", "brew"];
const LANDSCAPE = {width: 956, height: 440};

function Insets() {
    const {top, right} = useSafeAreaInsets();
    const {width} = useSafeAreaFrame();
    return <Text testID="insets">{`${top}/${right}/${width}`}</Text>;
}

async function show(route: string, size: {width: number; height: number},
                    insets: {top: number; right: number}) {
    setWindow(size);
    await renderWithProviders(
        <SafeAreaInsetsContext.Provider value={{bottom: 21, left: 0, ...insets}}>
            <SafeAreaFrameContext.Provider value={{x: 0, y: 0, ...size}}>
                <SideSafeArea route={route}>
                    <ScreenHeader title="Settings" onBack={() => {}}/>
                    <Insets/>
                </SideSafeArea>
            </SafeAreaFrameContext.Provider>
        </SafeAreaInsetsContext.Provider>
    );
    return StyleSheet.flatten(screen.getByTestId("side-safe-area").props.style);
}

const header = () => StyleSheet.flatten(screen.getByTestId("screen-header").props.style);

describe("SideSafeArea", () => {
    afterEach(restoreWindow);

    describe("in a window with the system's buttons in its corner", () => {
        const WINDOW = {width: 700, height: 800};
        const report = (width: number, height: number) =>
            act(async () => mockReport({nativeEvent: {width, height}}));
        // The next screen starts from what the last one measured.
        afterEach(async () => {
            await show("settings", WINDOW, {top: 10, right: 0});
            await report(0, 0);
        });

        it("names the app beside them, and moves the header below", async () => {
            await show("settings", WINDOW, {top: 10, right: 0});
            expect(screen.queryByTestId("window-title-bar")).toBeNull();
            await report(66, 53);
            expect(screen.getByTestId("window-title-bar")).toBeTruthy();
            expect(screen.getByLabelText("XBRW++")).toBeTruthy();
            // Level with the buttons, which stand below the safe area.
            expect(StyleSheet.flatten(screen.getByTestId("window-title-bar").props.style))
                .toEqual(expect.objectContaining({height: 53, paddingTop: 10}));
            expect(screen.getByTestId("insets")).toHaveTextContent("53/0/700");
        });

        it.each([[9.5, 32], [14, 32], [11, 11]])(
            "takes %d wide for the display's rounded corner, not for buttons", async (w, h) => {
                await show("settings", WINDOW, {top: 10, right: 0});
                await report(w, h);
                expect(screen.queryByTestId("window-title-bar")).toBeNull();
                expect(screen.getByTestId("insets")).toHaveTextContent("10/0/700");
            });

        it("goes away in full screen", async () => {
            await show("settings", WINDOW, {top: 10, right: 0});
            await report(66, 53);
            await report(0, 0);
            expect(screen.queryByTestId("window-title-bar")).toBeNull();
            expect(screen.getByTestId("insets")).toHaveTextContent("10/0/700");
        });

        it("lets the brew screen measure for itself, as it can start lower", async () => {
            await show("settings", WINDOW, {top: 10, right: 0});
            await report(66, 53);
            await screen.unmount();
            await show("brew", WINDOW, {top: 10, right: 0});
            expect(screen.queryByTestId("window-title-bar")).toBeNull();
        });
    });

    it("keeps a screen clear of a side inset, and says so once", async () => {
        expect((await show("settings", LANDSCAPE, {top: 24, right: 60})).paddingRight).toBe(60);
        expect(screen.getByTestId("insets")).toHaveTextContent("24/0/896");
        expect(header().paddingRight).toBe(0);
    });

    it.each(OWN)("leaves %s to lay out its own sides", async (route) => {
        expect((await show(route, LANDSCAPE, {top: 24, right: 60})).paddingRight).toBe(0);
        expect(screen.getByTestId("insets")).toHaveTextContent("24/60/956");
    });

    // Android puts the clock at the top of every phone, so nothing changes there.
    if (Platform.OS === "ios") {
        it.each(["settings", ...OWN])(
            "gives %s the closed phone's full width, but for the camera's corner",
            async (route) => {
                expect((await show(route, FOLDED, {top: 0, right: 84})).paddingRight).toBe(0);
                expect(screen.getByTestId("insets")).toHaveTextContent("10/0/466");
                expect(header().paddingRight).toBe(84);
                expect(header().minHeight).toBeGreaterThan(0);
            }
        );

        it("holds content off the rounded corners when unfolded", async () => {
            await show("settings", UNFOLDED, {top: 0, right: 0});
            expect(screen.getByTestId("insets")).toHaveTextContent("10/0/951");
            expect(header().paddingRight).toBe(0);
        });
    }
});
