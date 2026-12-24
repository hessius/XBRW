import React from "react";
import {fireEvent, screen, waitFor} from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";

import ConvertRecipeSheet from "@/components/ConvertRecipeSheet";
import type {ConversionState} from "@/hooks/useRecipeConversion";
import {recipeFromText} from "@/library/recipeConversion/recipeFromText";
import {renderWithProviders} from "@/test-utils/render";

let mockCanRead = true;
jest.mock("@/hooks/useRecipeConversion", () => ({canReadPictures: () => mockCanRead}));

const lines = ["Kiambu", "Dose 15 g", "Bloom 45 g", "Pour 2 195 g"].map((text, index) => ({
    text, x: 0.1, y: 0.1 + index * 0.1, width: 0.6, height: 0.04
}));
const extract = {source: "photo", lines} as const;
const convertText = jest.fn(async () => {});
const reset = jest.fn();

function sheet(state: ConversionState) {
    return renderWithProviders(
        <ConvertRecipeSheet open onOpenChange={() => {}} onOpenRecipe={() => {}}
                            conversion={{state, read: jest.fn(), convertText, setBeverage: jest.fn(), reset}}/>);
}

beforeEach(() => { jest.clearAllMocks(); mockCanRead = true; });

it("offers every way in, and says nothing is uploaded", async () => {
    await sheet({status: "idle"});
    expect(await screen.findByText(/nothing you add is uploaded/)).toBeTruthy();
    for (const door of ["Take a photo of a recipe", "Choose a picture of a recipe", "Choose a PDF or picture file"]) {
        expect(screen.getByLabelText(door)).toBeTruthy();
    }
});

it("still takes links and text where pictures cannot be read", async () => {
    mockCanRead = false;
    await sheet({status: "idle"});
    expect(await screen.findByLabelText("Link or recipe text")).toBeTruthy();
    expect(screen.queryByLabelText("Take a photo of a recipe")).toBeNull();
});

it("converts what was typed, and nothing when the field is empty", async () => {
    await sheet({status: "idle"});
    const convert = await screen.findByLabelText("Convert the link or text");
    await fireEvent.press(convert);
    expect(convertText).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText("Link or recipe text"), "roaster.com/guji");
    await fireEvent.press(convert);
    expect(convertText).toHaveBeenCalledWith("roaster.com/guji");
});

it("converts a paste straight away", async () => {
    (Clipboard.getStringAsync as jest.Mock).mockResolvedValueOnce("Dose 15 g");
    await sheet({status: "idle"});
    await fireEvent.press(await screen.findByLabelText("Paste a link or recipe text"));
    await waitFor(() => expect(convertText).toHaveBeenCalledWith("Dose 15 g"));
});

it("summarises what it found and asks coffee or tea", async () => {
    const reading = recipeFromText(lines, {machineModel: "studio", temperatureUnit: "C"})!;
    await sheet({status: "read", reading, extract});
    expect(await screen.findByText("Kiambu")).toBeTruthy();
    expect(screen.getByText("15 g · 1:16 · 2 stages")).toBeTruthy();
    expect(screen.getByText("TEA")).toBeTruthy();
    expect(screen.getByLabelText("Open the recipe in the editor")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Convert something else"));
    expect(reset).toHaveBeenCalled();
});

it.each([
    ["photo", /closer, straighter photo/], ["website", /only fill in their text in a browser/],
    ["text", /needs a dose/], ["pdf", /screenshot of the page/]
] as const)("offers another try and the text when there was no recipe in a %s", async (source, advice) => {
    await sheet({status: "nothing", extract: {source, lines}});
    expect(await screen.findByText(advice)).toBeTruthy();
    expect(screen.getByLabelText("Copy the text that was read")).toBeTruthy();
    expect(screen.getByLabelText("Choose a picture of a recipe")).toBeTruthy();
});

it("offers the settings and the library when the camera is refused", async () => {
    await sheet({status: "failed", reason: "cameraDenied"});
    expect(await screen.findByLabelText("Open the phone's settings")).toBeTruthy();
    expect(screen.getByLabelText("Choose a picture of a recipe")).toBeTruthy();
});
