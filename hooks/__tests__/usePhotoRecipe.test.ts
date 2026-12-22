import {act, renderHook} from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import {Platform} from "react-native";

import {usePhotoRecipe} from "@/hooks/usePhotoRecipe";
import type {TextLine} from "@/library/recipePhoto/textLines";

const mockRecognise = jest.fn();
const mockTakePhoto = jest.fn();
jest.mock("@/modules/recipe-text", () => ({
    RecipeText: {
        recognise: (...args: unknown[]) => mockRecognise(...args),
        takePhoto: () => mockTakePhoto()
    }
}));
jest.mock("@/hooks/useSetting", () => ({
    sharedSettings: () => ({get: (key: string) => key === "machineModel" ? "studio" : "C"})
}));
const mockDelete = jest.fn();
jest.mock("expo-file-system", () => ({
    File: jest.fn(function MockFile(this: {delete: () => void}, uri: string) {
        this.delete = () => mockDelete(uri);
    })
}));

const page = (...rows: string[]): TextLine[] => rows.map((text, index) => ({
    text, x: 0.1, y: 0.1 + index * 0.1, width: 0.6, height: 0.04
}));
const RECIPE = page("Dose 15 g", "Bloom 45 g", "Pour 2 195 g");
const picked = {canceled: false, assets: [{uri: "file:///cache/picked.jpg"}]};
const library = ImagePicker.launchImageLibraryAsync as jest.Mock;
const camera = ImagePicker.launchCameraAsync as jest.Mock;
const permission = ImagePicker.requestCameraPermissionsAsync as jest.Mock;

const platform = Platform.OS;
beforeEach(() => {
    jest.clearAllMocks();
    library.mockResolvedValue(picked);
    camera.mockResolvedValue(picked);
    permission.mockResolvedValue({granted: true});
    mockRecognise.mockResolvedValue(RECIPE);
});
afterEach(() => { Platform.OS = platform; });

it("reads a chosen picture, then deletes the copy it was given", async () => {
    const {result} = await renderHook(() => usePhotoRecipe());
    await act(() => result.current.read("library"));

    expect(result.current.state).toMatchObject({status: "read", reading: {beverage: "coffee"}});
    expect(mockDelete).toHaveBeenCalledWith("file:///cache/picked.jpg");
});

it("stays where it was when the user backs out", async () => {
    library.mockResolvedValue({canceled: true, assets: null});
    const {result} = await renderHook(() => usePhotoRecipe());
    await act(() => result.current.read("library"));

    expect(result.current.state.status).toBe("idle");
    expect(mockRecognise).not.toHaveBeenCalled();
});

it("says there was nothing, and keeps what was read for a report", async () => {
    mockRecognise.mockResolvedValue(page("Hello"));
    const {result} = await renderHook(() => usePhotoRecipe());
    await act(() => result.current.read("library"));

    expect(result.current.state).toMatchObject({status: "nothing", lines: [{text: "Hello"}]});
});

it("deletes the copy even when it cannot be read", async () => {
    mockRecognise.mockRejectedValue(new Error("bad file"));
    const {result} = await renderHook(() => usePhotoRecipe());
    await act(() => result.current.read("library"));

    expect(result.current.state).toEqual({status: "failed", reason: "unreadable"});
    expect(mockDelete).toHaveBeenCalledTimes(1);
});

it("reads the same text again as tea when told to", async () => {
    const {result} = await renderHook(() => usePhotoRecipe());
    await act(() => result.current.read("library"));
    await act(async () => result.current.setBeverage("tea"));

    expect(result.current.state).toMatchObject({status: "read", reading: {beverage: "tea"}});
    expect(mockRecognise).toHaveBeenCalledTimes(1);
});

it("drops a reading that lands after the sheet was reset", async () => {
    let finish: (lines: TextLine[]) => void = () => {};
    mockRecognise.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const {result} = await renderHook(() => usePhotoRecipe());
    let running: Promise<void> = Promise.resolve();
    await act(async () => { running = result.current.read("library"); });
    await act(async () => result.current.reset());
    await act(async () => { finish(RECIPE); await running; });

    expect(result.current.state.status).toBe("idle");
});

it("asks for the camera on iOS and says so when refused", async () => {
    Platform.OS = "ios";
    permission.mockResolvedValue({granted: false});
    const {result} = await renderHook(() => usePhotoRecipe());
    await act(() => result.current.read("camera"));

    expect(result.current.state).toEqual({status: "failed", reason: "cameraDenied"});
    expect(camera).not.toHaveBeenCalled();
});

it("leaves the photo to the camera app on Android, with no permission", async () => {
    Platform.OS = "android";
    mockTakePhoto.mockResolvedValue("file:///cache/recipe-photos/photo.jpg");
    const {result} = await renderHook(() => usePhotoRecipe());
    await act(() => result.current.read("camera"));

    expect(permission).not.toHaveBeenCalled();
    expect(camera).not.toHaveBeenCalled();
    expect(mockRecognise).toHaveBeenCalledWith("file:///cache/recipe-photos/photo.jpg");
});
