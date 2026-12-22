import {File} from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import {useRef, useState} from "react";
import {Platform} from "react-native";

import {sharedSettings} from "@/hooks/useSetting";
import {asMachineModel} from "@/library/machine/machineModel";
import {recipeFromText, type Beverage, type PhotoReading} from "@/library/recipePhoto/recipeFromText";
import type {TextLine} from "@/library/recipePhoto/textLines";
import {asTemperatureUnit} from "@/library/units";
import {RecipeText} from "@/modules/recipe-text";

export type PhotoSource = "camera" | "library";

export type PhotoRecipeState =
    | {status: "idle"}
    | {status: "reading"}
    | {status: "read"; reading: PhotoReading; lines: TextLine[]}
    /** Text or not, there was no recipe in it. */
    | {status: "nothing"; lines: TextLine[]}
    | {status: "failed"; reason: "cameraDenied" | "unreadable"};

export type PhotoRecipe = {
    state: PhotoRecipeState;
    read: (source: PhotoSource) => Promise<void>;
    /** Coffee and tea are different recipes, and the editor cannot turn one into the other. */
    setBeverage: (beverage: Beverage) => void;
    reset: () => void;
};

/** Whether this build can read a picture at all. */
export function canReadPhotos(): boolean {
    return RecipeText !== null;
}

function interpret(lines: TextLine[], beverage?: Beverage): PhotoReading | null {
    const settings = sharedSettings();
    return recipeFromText(lines, {
        machineModel:    asMachineModel(settings.get("machineModel")),
        temperatureUnit: asTemperatureUnit(settings.get("temperatureUnit")),
        beverage
    });
}

/** @returns the picture's address, or null when the user backed out. */
async function pick(source: PhotoSource): Promise<string | null> {
    if (source === "camera" && Platform.OS === "android") {
        return await RecipeText?.takePhoto?.() ?? null;
    }
    const options: ImagePicker.ImagePickerOptions = {mediaTypes: ["images"], quality: 1};
    const result = source === "camera"
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    return result.canceled ? null : result.assets[0]?.uri ?? null;
}

/**
 * The picture handed over is a copy in this app's cache, and it is not needed
 * once it has been read. The user's own photo is somewhere else, untouched.
 */
function discardCopy(uri: string): void {
    if (!uri.startsWith("file:")) return;
    try {
        new File(uri).delete();
    } catch {
        // The system clears the cache in its own time.
    }
}

/** From a picture to a recipe the editor can open. The picture never leaves the phone. */
export function usePhotoRecipe(): PhotoRecipe {
    const [state, setState] = useState<PhotoRecipeState>({status: "idle"});
    // A reading that finishes after the sheet was closed or restarted is dropped.
    const attempt = useRef(0);

    async function read(source: PhotoSource): Promise<void> {
        if (RecipeText === null) return;
        const mine = ++attempt.current;
        const settle = (next: PhotoRecipeState) => {
            if (attempt.current === mine) setState(next);
        };
        try {
            if (source === "camera" && Platform.OS === "ios") {
                const permission = await ImagePicker.requestCameraPermissionsAsync();
                if (!permission.granted) {
                    settle({status: "failed", reason: "cameraDenied"});
                    return;
                }
            }
            const uri = await pick(source);
            if (uri === null) return;
            settle({status: "reading"});
            try {
                const lines = await RecipeText.recognise(uri);
                const reading = interpret(lines);
                settle(reading === null
                    ? {status: "nothing", lines} : {status: "read", reading, lines});
            } finally {
                discardCopy(uri);
            }
        } catch {
            settle({status: "failed", reason: "unreadable"});
        }
    }

    function setBeverage(beverage: Beverage): void {
        if (state.status !== "read" || state.reading.beverage === beverage) return;
        const reading = interpret(state.lines, beverage);
        if (reading !== null) setState({...state, reading});
    }

    function reset(): void {
        attempt.current++;
        setState({status: "idle"});
    }

    return {state, read, setBeverage, reset};
}
