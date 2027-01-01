import * as DocumentPicker from "expo-document-picker";
import {File} from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import {useRef, useState} from "react";
import {Platform} from "react-native";

import {useSettingsStore} from "@/hooks/useSettingsStore";
import {asMachineModel} from "@/library/machine/machineModel";
import type {Settings} from "@/library/Settings";
import {linesFromText} from "@/library/recipeConversion/plainText";
import {
    recipeFromText, type Beverage, type ConversionSource, type RecipeReading
} from "@/library/recipeConversion/recipeFromText";
import type {TextLine} from "@/library/recipeConversion/textLines";
import {fetchPage, linkIn, PageError} from "@/library/recipeConversion/webPage";
import {asTemperatureUnit} from "@/library/units";
import {RecipeText} from "@/modules/recipe-text";

export type PictureSource = "camera" | "library" | "file";

/** What was read, before any of it is taken for a recipe. */
type Extract = {
    source: ConversionSource;
    lines: TextLine[];
    /** A page's own heading. */
    name?: string;
    /** Set when a PDF was longer than what is read of one. */
    pagesLeftOut?: {read: number; all: number};
};

export type ConversionState =
    | {status: "idle"}
    | {status: "reading"; source: ConversionSource}
    | {status: "read"; reading: RecipeReading; extract: Extract}
    /** Text or not, there was no recipe in it. */
    | {status: "nothing"; extract: Extract}
    | {status: "failed"; reason: "cameraDenied" | "unreachable" | "notAPage"}
    | {status: "failed"; reason: "unreadable"; source: ConversionSource};

export type RecipeConversion = {
    state: ConversionState;
    /** From a picture or a PDF, which the user is asked for. */
    read: (source: PictureSource) => Promise<void>;
    /** From a link or from the text of a recipe. Which of the two is worked out here. */
    convertText: (text: string) => Promise<void>;
    /** Coffee and tea are different recipes, and the editor cannot turn one into the other. */
    setBeverage: (beverage: Beverage) => void;
    reset: () => void;
};

/** Longer than any brew guide, and short enough to draw page by page while someone waits. */
const MOST_PAGES = 10;

/** Whether this build can read a picture or a PDF at all. Text and links need nothing extra. */
export function canReadPictures(): boolean {
    return RecipeText !== null;
}

function interpret(settings: Settings, extract: Extract, beverage?: Beverage): RecipeReading | null {
    const reading = recipeFromText(extract.lines, {
        machineModel:    asMachineModel(settings.get("machineModel")),
        temperatureUnit: asTemperatureUnit(settings.get("temperatureUnit")),
        source: extract.source,
        name:   extract.name,
        beverage
    });
    if (reading !== null && extract.pagesLeftOut !== undefined) {
        const {read, all} = extract.pagesLeftOut;
        reading.checks.unshift(`Only the first ${read} of the PDF's ${all} pages were read.`);
    }
    return reading;
}

function settled(settings: Settings, extract: Extract): ConversionState {
    const reading = interpret(settings, extract);
    return reading === null ? {status: "nothing", extract} : {status: "read", reading, extract};
}

type Picked = {uri: string; source: ConversionSource};

/** @returns the file's address, or null when the user backed out. */
async function pick(source: PictureSource): Promise<Picked | null> {
    if (source === "file") {
        const result = await DocumentPicker.getDocumentAsync({
            type: ["application/pdf", "image/*"], copyToCacheDirectory: true
        });
        const file = result.canceled ? undefined : result.assets[0];
        if (file === undefined) return null;
        const pdf = file.mimeType === "application/pdf" || /\.pdf$/i.test(file.name);
        return {uri: file.uri, source: pdf ? "pdf" : "photo"};
    }
    const photo = (uri: string | null | undefined): Picked | null =>
        uri == null ? null : {uri, source: "photo"};
    if (source === "camera" && Platform.OS === "android") {
        return photo(await RecipeText?.takePhoto?.());
    }
    const options: ImagePicker.ImagePickerOptions = {mediaTypes: ["images"], quality: 1};
    const result = source === "camera"
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    return result.canceled ? null : photo(result.assets[0]?.uri);
}

/**
 * What the pickers hand over is a copy in this app's cache, and it is not needed
 * once it has been read. The user's own photo or file is somewhere else, untouched.
 */
function discardCopy(uri: string): void {
    if (!uri.startsWith("file:")) return;
    try {
        new File(uri).delete();
    } catch {
        // The system clears the cache in its own time.
    }
}

async function extractFrom({uri, source}: Picked, reader: NonNullable<typeof RecipeText>): Promise<Extract> {
    if (source !== "pdf") return {source, lines: await reader.recognise(uri)};
    const {pages, pageCount} = await reader.recogniseDocument(uri, MOST_PAGES);
    // One long page, so a recipe that runs over a page break stays whole.
    const lines = pages.flatMap((page, index) => page.map((line) => ({
        ...line, y: (index + line.y) / pages.length, height: line.height / pages.length
    })));
    return {
        source, lines,
        ...(pageCount > pages.length ? {pagesLeftOut: {read: pages.length, all: pageCount}} : {})
    };
}

/** The one link in a short piece of text, as a share from a browser often arrives. */
function onlyLinkIn(text: string): string | undefined {
    const links = text.length > 500 ? [] : text.match(/https?:\/\/\S+/gi) ?? [];
    return links.length === 1 ? linkIn(links[0]) : undefined;
}

/**
 * From a picture, a PDF, a web page or copied text to a recipe the editor can
 * open. All of the reading happens on the phone. A link is the one thing that
 * makes a request, and it goes to the page and nowhere else.
 */
export function useRecipeConversion(): RecipeConversion {
    const settingsStore = useSettingsStore();
    const [state, setState] = useState<ConversionState>({status: "idle"});
    // A reading that finishes after the sheet was closed or restarted is dropped.
    const attempt = useRef(0);

    function start(): (next: ConversionState) => void {
        const mine = ++attempt.current;
        return (next) => {
            if (attempt.current === mine) setState(next);
        };
    }

    async function read(from: PictureSource): Promise<void> {
        if (RecipeText === null) return;
        const settle = start();
        let source: ConversionSource = "photo";
        try {
            if (from === "camera" && Platform.OS === "ios") {
                const permission = await ImagePicker.requestCameraPermissionsAsync();
                if (!permission.granted) {
                    settle({status: "failed", reason: "cameraDenied"});
                    return;
                }
            }
            const picked = await pick(from);
            if (picked === null) return;
            source = picked.source;
            settle({status: "reading", source});
            try {
                settle(settled(settingsStore(), await extractFrom(picked, RecipeText)));
            } finally {
                discardCopy(picked.uri);
            }
        } catch {
            settle({status: "failed", reason: "unreadable", source});
        }
    }

    async function convertText(text: string): Promise<void> {
        if (text.trim() === "") return;
        const settle = start();
        let link = linkIn(text);
        if (link === undefined) {
            const next = settled(settingsStore(), {source: "text", lines: linesFromText(text)});
            link = next.status === "nothing" ? onlyLinkIn(text) : undefined;
            if (link === undefined) {
                settle(next);
                return;
            }
        }
        settle({status: "reading", source: "website"});
        try {
            const page = await fetchPage(link);
            settle(settled(settingsStore(), {source: "website", lines: linesFromText(page.text), name: page.title}));
        } catch (cause) {
            settle({status: "failed", reason: cause instanceof PageError ? cause.reason : "unreachable"});
        }
    }

    function setBeverage(beverage: Beverage): void {
        if (state.status !== "read" || state.reading.beverage === beverage) return;
        const reading = interpret(settingsStore(), state.extract, beverage);
        if (reading !== null) setState({...state, reading});
    }

    function reset(): void {
        attempt.current++;
        setState({status: "idle"});
    }

    return {state, read, convertText, setBeverage, reset};
}
