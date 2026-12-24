import React from "react";
import {screen} from "@testing-library/react-native";

import LowerPanel from "@/components/LowerPanel";
import {renderWithProviders} from "@/test-utils/render";

describe("LowerPanel", () => {
    it("raises the lower half of a flat screen", async () => {
        await renderWithProviders(<LowerPanel fold={{top: 590, bottom: 614, bent: false}}/>);
        expect(screen.getByTestId("lower-panel")).toBeTruthy();
    });

    it("leaves a folded phone to its fold, and a screen without halves alone", async () => {
        await renderWithProviders(<LowerPanel fold={{top: 590, bottom: 630, bent: true}}/>);
        expect(screen.queryByTestId("lower-panel")).toBeNull();
        await screen.rerender(<LowerPanel fold={null}/>);
        expect(screen.queryByTestId("lower-panel")).toBeNull();
    });
});
