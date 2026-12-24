import {requireOptionalNativeModule} from "expo";

import type {TextLine} from "@/library/recipeConversion/textLines";

type RecipeTextNative = {
    recognise(uri: string): Promise<TextLine[]>;
    /** A PDF, one list of lines for each page read. */
    recogniseDocument(uri: string, mostPages: number): Promise<{pages: TextLine[][]; pageCount: number}>;
    /** Android only. The photo's address, or null when the user backed out. */
    takePhoto?(): Promise<string | null>;
};

/**
 * Null where the app was built before this module existed, and on the web, so
 * the screens can leave the door out rather than open it onto a crash.
 */
export const RecipeText = requireOptionalNativeModule<RecipeTextNative>("RecipeText");
