import {fireEvent, screen} from "@testing-library/react-native";
import React from "react";
import {Linking, StyleSheet} from "react-native";

import {LINK_OPEN_FAILED} from "@/components/openLink";
import SupportTile, {SupportAction, SUPPORT_BODY, SUPPORT_TITLE, SUPPORT_URL} from "@/components/SupportTile";
import {renderWithProviders} from "@/test-utils/render";

const mockNotify = jest.fn();
jest.mock("@/components/XbrwToast", () => ({
    ...jest.requireActual("@/components/XbrwToast"),
    notify: (...args: unknown[]) => mockNotify(...args)
}));

describe("SupportTile", () => {
    beforeEach(() => {
        mockNotify.mockClear();
    });

    describe("the compact support action", () => {
        it("keeps its full label, browser announcement and accessible target", async () => {
            expect(typeof SupportAction).toBe("function");
            await renderWithProviders(<SupportAction/>);
            expect(screen.getByText(SUPPORT_TITLE)).toBeTruthy();
            expect(screen.getByRole("link", {name: "Buy me a coffee. Opens in your browser."}))
                .toBeTruthy();
            expect(StyleSheet.flatten(screen.getByTestId("support-action").props.style).minHeight)
                .toBeGreaterThanOrEqual(44);
        });

        it("opens the same support destination from the header action", async () => {
            expect(typeof SupportAction).toBe("function");
            const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
            await renderWithProviders(<SupportAction/>);
            await fireEvent.press(screen.getByRole("link"));
            expect(openURL).toHaveBeenCalledWith("https://buymeacoffee.com/hsus");
            openURL.mockRestore();
        });

        it("reports when the header action cannot open a browser", async () => {
            expect(typeof SupportAction).toBe("function");
            mockNotify.mockClear();
            const openURL = jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("no handler"));
            await renderWithProviders(<SupportAction/>);
            await fireEvent.press(screen.getByRole("link"));
            await Promise.resolve();
            expect(mockNotify).toHaveBeenCalledWith({tone: "error", message: LINK_OPEN_FAILED});
            openURL.mockRestore();
        });
    });

    it("says who built the app and what the tap is for", async () => {
        await renderWithProviders(<SupportTile/>);

        expect(screen.getByText(SUPPORT_TITLE)).toBeTruthy();
        expect(screen.getByText(SUPPORT_BODY)).toBeTruthy();
    });

    // The URL is the whole feature. Pinned rather than read off the component,
    // so a typo in the handle is a failing test and not a 404 in someone's
    // browser.
    it("opens the tip jar", async () => {
        const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
        await renderWithProviders(<SupportTile/>);

        await fireEvent.press(screen.getByTestId("support-tile"));

        expect(openURL).toHaveBeenCalledWith("https://buymeacoffee.com/hsus");
        expect(SUPPORT_URL).toBe("https://buymeacoffee.com/hsus");
        openURL.mockRestore();
    });

    // A managed device with no browser rejects the open. Unhandled that is a
    // red box in development and silence in production, and silence is what a
    // user would read as the tile doing nothing at all.
    it("says so when the system will not take the link", async () => {
        const openURL = jest.spyOn(Linking, "openURL")
            .mockRejectedValue(new Error("no handler"));
        await renderWithProviders(<SupportTile/>);

        await fireEvent.press(screen.getByTestId("support-tile"));
        await Promise.resolve();

        expect(mockNotify).toHaveBeenCalledWith({
            tone: "error", message: LINK_OPEN_FAILED
        });
        openURL.mockRestore();
    });

    // It unlocks nothing, so it has nothing to remember. A tile that grew a
    // "thanks" state would need a setting, and a setting that is not in the
    // backup snapshot is the way `showHints` once went missing.
    it("carries no state of its own", async () => {
        const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
        await renderWithProviders(<SupportTile/>);

        await fireEvent.press(screen.getByTestId("support-tile"));

        expect(screen.getByText(SUPPORT_TITLE)).toBeTruthy();
        expect(screen.getByText(SUPPORT_BODY)).toBeTruthy();
        openURL.mockRestore();
    });

    describe("in a build without the donation link", () => {
        const before = process.env.EXPO_PUBLIC_DISTRIBUTION;
        beforeEach(() => {
            process.env.EXPO_PUBLIC_DISTRIBUTION = "play";
        });
        afterEach(() => {
            if (before === undefined) delete process.env.EXPO_PUBLIC_DISTRIBUTION;
            else process.env.EXPO_PUBLIC_DISTRIBUTION = before;
        });

        it("shows neither the header action nor the tile", async () => {
            await renderWithProviders(<><SupportAction/><SupportTile/></>);
            expect(screen.queryByText(SUPPORT_TITLE)).toBeNull();
            expect(screen.queryByRole("link")).toBeNull();
        });
    });
});
