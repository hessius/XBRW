import * as Clipboard from "expo-clipboard";
import React, {useEffect, useState} from "react";
import {Keyboard, Linking, Pressable, TextInput} from "react-native";
import {ScrollView, Spinner, Text, XStack, YStack} from "tamagui";

import DotMatrixText from "@/components/DotMatrixText";
import PasteOverlay from "@/components/PasteOverlay";
import SegmentedControl from "@/components/SegmentedControl";
import XbrwSheet from "@/components/XbrwSheet";
import {notify} from "@/components/XbrwToast";
import {useAppearance} from "@/hooks/useAppearance";
import {canReadPictures, type ConversionState, type RecipeConversion} from "@/hooks/useRecipeConversion";
import {SOURCE_NOUN, type Beverage, type RecipeReading} from "@/library/recipeConversion/recipeFromText";
import type {TextLine} from "@/library/recipeConversion/textLines";

const BEVERAGES = [
    {value: "coffee", label: "COFFEE"},
    {value: "tea", label: "TEA"}
] as const;

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    conversion: RecipeConversion;
    onOpenRecipe: () => void;
};

function ActionFace({label, primary = false}: {label: string; primary?: boolean}) {
    const appearance = useAppearance();
    const {palette} = appearance;
    return (
        <YStack minHeight={48} alignItems="center" justifyContent="center"
                paddingHorizontal="$3" borderRadius="$6"
                backgroundColor={primary ? appearance.primary.fill : palette.raised}
                borderWidth={1}
                borderColor={primary ? appearance.primary.fill : palette.line}>
            <DotMatrixText fontSize={12} weight="bold" letterSpacing={1.5}
                           color={primary ? appearance.primary.ink : palette.text}>
                {label}
            </DotMatrixText>
        </YStack>
    );
}

function Action({label, spoken, primary, onPress}: {
    label: string; spoken: string; primary?: boolean; onPress: () => void;
}) {
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={spoken} onPress={onPress}
                   style={({pressed}) => ({flex: 1, opacity: pressed ? 0.7 : 1})}>
            <ActionFace label={label} primary={primary}/>
        </Pressable>
    );
}

function copyText(lines: readonly TextLine[]): void {
    // With the boxes, because where a figure stood is half of how it was read.
    Clipboard.setStringAsync(JSON.stringify(lines)).then(
        () => notify({tone: "success", message: "Text copied"}),
        () => notify({tone: "error", message: "Could not copy the text."})
    );
}

/** For a report: what was seen, as opposed to what was made of it. */
function CopyText({lines}: {lines: readonly TextLine[]}) {
    const {palette} = useAppearance();
    if (lines.length === 0) return null;
    return (
        <Pressable accessibilityRole="button" accessibilityLabel="Copy the text that was read"
                   onPress={() => copyText(lines)}
                   style={{minHeight: 44, justifyContent: "center", alignItems: "center"}}>
            <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.6} color={palette.dim}>
                COPY THE TEXT THAT WAS READ
            </DotMatrixText>
        </Pressable>
    );
}

function summaryOf({recipe}: RecipeReading): string {
    const stages = recipe.pours.length;
    const noun = recipe.isTea() ? "steep" : "stage";
    return `${recipe.dosage} g · 1:${recipe.ratio} · ${stages} ${noun}${stages === 1 ? "" : "s"}`;
}

/** Why there is no recipe to show, and what to try instead. */
function trouble(state: Extract<ConversionState, {status: "nothing" | "failed"}>): string {
    if (state.status === "nothing") {
        switch (state.extract.source) {
            case "website":
                return "No recipe was found on that page. Some pages only fill in their text in a browser. Copy the recipe's text and paste it here, or use a screenshot.";
            case "text":
                return "No recipe was found in that text. It needs a dose and some water, or the pours.";
            case "pdf":
                return "No recipe was found in that PDF. A screenshot of the page with the recipe may work better.";
            case "photo":
                return "No recipe was found in that picture. Try a closer, straighter photo with the dose and the pours in view.";
        }
    }
    switch (state.reason) {
        case "cameraDenied":
            return "XBRW++ is not allowed to use the camera. You can allow it in the phone's settings, or choose a picture instead.";
        case "unreachable":
            return "That page could not be opened. Check the link and your connection, or copy the recipe's text and paste it here.";
        case "notAPage":
            return "That link is not a web page. If it is a PDF or a picture, download it and choose the file here.";
        case "unreadable":
            return `That ${SOURCE_NOUN[state.source]} could not be read. Try another one.`;
    }
}

/** The one field for a link or for text. The app can see which it was given. */
function TextDoor({open, text, setText, onConvert}: {
    open: boolean; text: string; setText: (text: string) => void; onConvert: (text: string) => void;
}) {
    const {palette} = useAppearance();
    const [nativePaste, setNativePaste] = useState(false);

    useEffect(() => {
        if (!open || !Clipboard.isPasteButtonAvailable) return;
        let cancelled = false;
        // Only whether there is text. Reading it is what would prompt.
        void Clipboard.hasStringAsync().then((has) => {
            if (!cancelled) setNativePaste(has);
        });
        return () => { cancelled = true; };
    }, [open]);

    function convert(value: string): void {
        if (value.trim() === "") return;
        Keyboard.dismiss();
        onConvert(value);
    }

    function pasted(value: string): void {
        if (value.trim() === "") return;
        setText(value);
        convert(value);
    }

    return (
        <YStack gap="$3">
            <TextInput testID="convert-text" accessibilityLabel="Link or recipe text"
                       value={text} onChangeText={setText} multiline textAlignVertical="top"
                       placeholder="A link, or the recipe's text"
                       placeholderTextColor={palette.placeholder}
                       autoCapitalize="none" autoCorrect={false}
                       style={{
                           minHeight: 72, maxHeight: 132, fontSize: 15, color: palette.text,
                           backgroundColor: palette.raised, borderWidth: 1, borderColor: palette.line,
                           borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10
                       }}/>
            <XStack gap="$3">
                <PasteOverlay style={{flex: 1}} native={nativePaste}
                              accessibilityLabel="Paste a link or recipe text"
                              onPress={() => void Clipboard.getStringAsync().then(pasted, () => {})}
                              onPaste={pasted}>
                    <ActionFace label="PASTE"/>
                </PasteOverlay>
                <Action label="CONVERT" spoken="Convert the link or text" primary
                        onPress={() => convert(text)}/>
            </XStack>
        </YStack>
    );
}

/**
 * From a link, text, a picture or a PDF to the editor.
 *
 * Coffee or tea is settled here and not in the editor, which cannot turn one
 * into the other. Everything else about the reading is the editor's to fix.
 */
export default function ConvertRecipeSheet({open, onOpenChange, conversion, onOpenRecipe}: Props) {
    const {palette} = useAppearance();
    const {state} = conversion;
    // Held here and not in the field, which leaves the screen while a page is
    // read and has to come back with its text when that fails.
    const [text, setText] = useState("");
    const [wasOpen, setWasOpen] = useState(open);
    if (open !== wasOpen) {
        setWasOpen(open);
        if (!open) setText("");
    }

    function startOver(): void {
        setText("");
        conversion.reset();
    }

    return (
        <XbrwSheet open={open} onOpenChange={onOpenChange}
                   title="Convert a recipe" heightPercent={72}>
            <ScrollView keyboardShouldPersistTaps="handled"
                        contentContainerStyle={{paddingHorizontal: 16, paddingBottom: 16}}>
                {state.status === "reading" ? (
                    <YStack alignItems="center" gap="$3" paddingVertical="$6">
                        <Spinner color={palette.text}/>
                        <Text fontSize={14} color={palette.dim}>
                            {`Reading the ${SOURCE_NOUN[state.source]}`}
                        </Text>
                    </YStack>
                ) : state.status === "read" ? (
                    <YStack gap="$4">
                        <YStack gap="$1.5">
                            <Text fontSize={18} fontWeight="700" color={palette.text}>
                                {state.reading.recipe.name || "Recipe found"}
                            </Text>
                            <Text fontSize={14} color={palette.dim}>{summaryOf(state.reading)}</Text>
                        </YStack>
                        <SegmentedControl value={state.reading.beverage} options={BEVERAGES}
                                          accessibilityLabel="Coffee or tea"
                                          onChange={(value) => conversion.setBeverage(value as Beverage)}/>
                        <Text fontSize={13} lineHeight={19} color={palette.dim}>
                            Coffee or tea cannot be changed later. Everything else can be
                            corrected in the editor, before anything is saved or brewed.
                        </Text>
                        <XStack gap="$3">
                            <Action label="START OVER" spoken="Convert something else"
                                    onPress={startOver}/>
                            <Action label="OPEN IN EDITOR" spoken="Open the recipe in the editor"
                                    primary onPress={onOpenRecipe}/>
                        </XStack>
                        <CopyText lines={state.extract.lines}/>
                    </YStack>
                ) : (
                    <YStack gap="$4">
                        {state.status === "idle" ? (
                            <Text fontSize={14} lineHeight={20} color={palette.text}>
                                Give it a recipe from somewhere else, and get a draft for
                                xBloom. It is read on this phone. A link is opened from here,
                                and nothing you add is uploaded.
                            </Text>
                        ) : (
                            <Text accessibilityRole="alert" fontSize={14} lineHeight={20}
                                  color={palette.text}>
                                {trouble(state)}
                            </Text>
                        )}
                        {state.status === "failed" && state.reason === "cameraDenied" && (
                            <XStack>
                                <Action label="OPEN SETTINGS" spoken="Open the phone's settings"
                                        onPress={() => void Linking.openSettings()}/>
                            </XStack>
                        )}
                        <TextDoor open={open} text={text} setText={setText}
                                  onConvert={(value) => void conversion.convertText(value)}/>
                        {canReadPictures() && (
                            <XStack gap="$3">
                                <Action label="CAMERA" spoken="Take a photo of a recipe"
                                        onPress={() => void conversion.read("camera")}/>
                                <Action label="PHOTOS" spoken="Choose a picture of a recipe"
                                        onPress={() => void conversion.read("library")}/>
                                <Action label="PDF" spoken="Choose a PDF or picture file"
                                        onPress={() => void conversion.read("file")}/>
                            </XStack>
                        )}
                        {state.status === "nothing" && <CopyText lines={state.extract.lines}/>}
                    </YStack>
                )}
            </ScrollView>
        </XbrwSheet>
    );
}
