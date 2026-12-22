import React from "react";
import {screen} from "@testing-library/react-native";

import PhotoRecipeSheet from "@/components/PhotoRecipeSheet";
import type {PhotoRecipeState} from "@/hooks/usePhotoRecipe";
import {recipeFromText} from "@/library/recipePhoto/recipeFromText";
import {renderWithProviders} from "@/test-utils/render";

const lines = ["Kiambu", "Dose 15 g", "Bloom 45 g", "Pour 2 195 g"].map((text, index) => ({
    text, x: 0.1, y: 0.1 + index * 0.1, width: 0.6, height: 0.04
}));

function sheet(state: PhotoRecipeState) {
    return renderWithProviders(
        <PhotoRecipeSheet open onOpenChange={() => {}} onOpenRecipe={() => {}}
                          photo={{state, read: jest.fn(), setBeverage: jest.fn(), reset: jest.fn()}}/>);
}

it("says the picture is not uploaded before asking for one", async () => {
    await sheet({status: "idle"});
    expect(await screen.findByText(/picture is not uploaded/)).toBeTruthy();
    expect(screen.getByLabelText("Take a photo of a recipe")).toBeTruthy();
    expect(screen.getByLabelText("Choose a picture of a recipe")).toBeTruthy();
});

it("summarises what it found and asks coffee or tea", async () => {
    const reading = recipeFromText(lines, {machineModel: "studio", temperatureUnit: "C"})!;
    await sheet({status: "read", reading, lines});
    expect(await screen.findByText("Kiambu")).toBeTruthy();
    expect(screen.getByText("15 g · 1:16 · 2 stages")).toBeTruthy();
    expect(screen.getByText("TEA")).toBeTruthy();
    expect(screen.getByLabelText("Open the recipe in the editor")).toBeTruthy();
});

it("offers another try and the text when there was no recipe", async () => {
    await sheet({status: "nothing", lines});
    expect(await screen.findByText(/No recipe was found/)).toBeTruthy();
    expect(screen.getByLabelText("Copy the text that was read")).toBeTruthy();
    expect(screen.getByLabelText("Choose a picture of a recipe")).toBeTruthy();
});

it("offers the settings and the library when the camera is refused", async () => {
    await sheet({status: "failed", reason: "cameraDenied"});
    expect(await screen.findByLabelText("Open the phone's settings")).toBeTruthy();
    expect(screen.getByLabelText("Choose a picture of a recipe")).toBeTruthy();
});
