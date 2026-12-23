import {act, renderHook} from "@testing-library/react-native";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import {Platform} from "react-native";

import {useRecipeConversion} from "@/hooks/useRecipeConversion";
import type {TextLine} from "@/library/recipeConversion/textLines";

const mockRecognise = jest.fn();
const mockTakePhoto = jest.fn();
const mockDocument = jest.fn();
jest.mock("@/modules/recipe-text", () => ({
    RecipeText: {
        recognise: (...args: unknown[]) => mockRecognise(...args),
        recogniseDocument: (...args: unknown[]) => mockDocument(...args),
        takePhoto: () => mockTakePhoto()
    }
}));
jest.mock("@/hooks/useSetting", () => ({
    sharedSettings: () => ({get: (key: string) => key === "machineModel" ? "studio" : "C"})
}));
jest.mock("expo-document-picker", () => ({getDocumentAsync: jest.fn()}));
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
    const {result} = await renderHook(() => useRecipeConversion());
    await act(() => result.current.read("library"));

    expect(result.current.state).toMatchObject({status: "read", reading: {beverage: "coffee"}});
    expect(mockDelete).toHaveBeenCalledWith("file:///cache/picked.jpg");
});

it("stays where it was when the user backs out", async () => {
    library.mockResolvedValue({canceled: true, assets: null});
    const {result} = await renderHook(() => useRecipeConversion());
    await act(() => result.current.read("library"));

    expect(result.current.state.status).toBe("idle");
    expect(mockRecognise).not.toHaveBeenCalled();
});

it("says there was nothing, and keeps what was read for a report", async () => {
    mockRecognise.mockResolvedValue(page("Hello"));
    const {result} = await renderHook(() => useRecipeConversion());
    await act(() => result.current.read("library"));

    expect(result.current.state).toMatchObject({status: "nothing", extract: {lines: [{text: "Hello"}]}});
});

it("deletes the copy even when it cannot be read", async () => {
    mockRecognise.mockRejectedValue(new Error("bad file"));
    const {result} = await renderHook(() => useRecipeConversion());
    await act(() => result.current.read("library"));

    expect(result.current.state).toEqual({status: "failed", reason: "unreadable", source: "photo"});
    expect(mockDelete).toHaveBeenCalledTimes(1);
});

it("reads the same text again as tea when told to", async () => {
    const {result} = await renderHook(() => useRecipeConversion());
    await act(() => result.current.read("library"));
    await act(async () => result.current.setBeverage("tea"));

    expect(result.current.state).toMatchObject({status: "read", reading: {beverage: "tea"}});
    expect(mockRecognise).toHaveBeenCalledTimes(1);
});

it("drops a reading that lands after the sheet was reset", async () => {
    let finish: (lines: TextLine[]) => void = () => {};
    mockRecognise.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const {result} = await renderHook(() => useRecipeConversion());
    let running: Promise<void> = Promise.resolve();
    await act(async () => { running = result.current.read("library"); });
    await act(async () => result.current.reset());
    await act(async () => { finish(RECIPE); await running; });

    expect(result.current.state.status).toBe("idle");
});

it("asks for the camera on iOS and says so when refused", async () => {
    Platform.OS = "ios";
    permission.mockResolvedValue({granted: false});
    const {result} = await renderHook(() => useRecipeConversion());
    await act(() => result.current.read("camera"));

    expect(result.current.state).toEqual({status: "failed", reason: "cameraDenied"});
    expect(camera).not.toHaveBeenCalled();
});

it("leaves the photo to the camera app on Android, with no permission", async () => {
    Platform.OS = "android";
    mockTakePhoto.mockResolvedValue("file:///cache/recipe-photos/photo.jpg");
    const {result} = await renderHook(() => useRecipeConversion());
    await act(() => result.current.read("camera"));

    expect(permission).not.toHaveBeenCalled();
    expect(camera).not.toHaveBeenCalled();
    expect(mockRecognise).toHaveBeenCalledWith("file:///cache/recipe-photos/photo.jpg");
});

describe("a file", () => {
    const pickFile = DocumentPicker.getDocumentAsync as jest.Mock;
    const file = (name: string, mimeType?: string) => pickFile.mockResolvedValue(
        {canceled: false, assets: [{uri: `file:///cache/${name}`, name, mimeType}]});

    it("reads a PDF as one long page, and says what it left out", async () => {
        file("guide.pdf", "application/pdf");
        mockDocument.mockResolvedValue({pages: [page("Dose 15 g", "Bloom 45 g"), page("Pour 2 195 g")], pageCount: 12});
        const {result} = await renderHook(() => useRecipeConversion());
        await act(() => result.current.read("file"));

        expect(result.current.state).toMatchObject({status: "read", reading: {recipe: {source: "pdf"}}});
        const {state} = result.current;
        if (state.status !== "read") throw new Error("not read");
        expect(state.reading.recipe.pours.map((pour) => pour.volume)).toEqual([45, 195]);
        expect(state.reading.checks[0]).toBe("Only the first 2 of the PDF's 12 pages were read.");
        expect(mockDelete).toHaveBeenCalledWith("file:///cache/guide.pdf");
    });

    it("reads a picture file as a picture", async () => {
        file("card.png", "image/png");
        const {result} = await renderHook(() => useRecipeConversion());
        await act(() => result.current.read("file"));

        expect(mockRecognise).toHaveBeenCalledWith("file:///cache/card.png");
        expect(mockDocument).not.toHaveBeenCalled();
    });

    it("says a PDF could not be read", async () => {
        file("locked.pdf");
        mockDocument.mockRejectedValue(new Error("locked"));
        const {result} = await renderHook(() => useRecipeConversion());
        await act(() => result.current.read("file"));
        expect(result.current.state).toEqual({status: "failed", reason: "unreadable", source: "pdf"});
    });
});

describe("links and text", () => {
    const original = global.fetch;
    const mockFetch = jest.fn();
    beforeEach(() => { global.fetch = mockFetch as unknown as typeof fetch; });
    afterEach(() => { global.fetch = original; });
    const html = "<title>Guji | Roaster</title><p>Dose 15 g</p><p>Bloom 45 g</p><p>Pour 2 195 g</p>";
    const answer = () => mockFetch.mockResolvedValue({ok: true, headers: {get: () => "text/html"}, text: async () => html});

    it("reads text without a request", async () => {
        const {result} = await renderHook(() => useRecipeConversion());
        await act(() => result.current.convertText("Dose 15 g\nBloom 45 g\nPour 2 195 g"));
        expect(result.current.state).toMatchObject({status: "read", reading: {recipe: {source: "text"}}});
        expect(mockFetch).not.toHaveBeenCalled();
    });

    it.each(["roaster.com/guji", "Guji by Roaster\nhttps://roaster.com/guji"])("opens the page for %j", async (text) => {
        answer();
        const {result} = await renderHook(() => useRecipeConversion());
        await act(() => result.current.convertText(text));
        expect(mockFetch).toHaveBeenCalledWith("https://roaster.com/guji", expect.anything());
        expect(result.current.state).toMatchObject({status: "read", reading: {recipe: {source: "website", name: "Guji"}}});
    });

    it("keeps to the text when it holds a recipe and a link", async () => {
        const {result} = await renderHook(() => useRecipeConversion());
        await act(() => result.current.convertText("Dose 15 g\nBloom 45 g\nhttps://roaster.com"));
        expect(mockFetch).not.toHaveBeenCalled();
    });

    it("says a page could not be reached", async () => {
        mockFetch.mockRejectedValue(new TypeError("Network request failed"));
        const {result} = await renderHook(() => useRecipeConversion());
        await act(() => result.current.convertText("https://roaster.com"));
        expect(result.current.state).toEqual({status: "failed", reason: "unreachable"});
    });
});
