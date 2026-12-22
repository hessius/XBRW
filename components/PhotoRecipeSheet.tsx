import * as Clipboard from "expo-clipboard";
import React from "react";
import {Linking, Pressable} from "react-native";
import {ScrollView, Spinner, Text, XStack, YStack} from "tamagui";

import DotMatrixText from "@/components/DotMatrixText";
import SegmentedControl from "@/components/SegmentedControl";
import XbrwSheet from "@/components/XbrwSheet";
import {notify} from "@/components/XbrwToast";
import {useAppearance} from "@/hooks/useAppearance";
import type {PhotoRecipe} from "@/hooks/usePhotoRecipe";
import type {Beverage, PhotoReading} from "@/library/recipePhoto/recipeFromText";
import type {TextLine} from "@/library/recipePhoto/textLines";

const BEVERAGES = [
    {value: "coffee", label: "COFFEE"},
    {value: "tea", label: "TEA"}
] as const;

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    photo: PhotoRecipe;
    onOpenRecipe: () => void;
};

function Action({label, spoken, primary = false, onPress}: {
    label: string; spoken: string; primary?: boolean; onPress: () => void;
}) {
    const appearance = useAppearance();
    const {palette} = appearance;
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={spoken} onPress={onPress}
                   style={({pressed}) => ({flex: 1, opacity: pressed ? 0.7 : 1})}>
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

function summaryOf({recipe}: PhotoReading): string {
    const stages = recipe.pours.length;
    const noun = recipe.isTea() ? "steep" : "stage";
    return `${recipe.dosage} g · 1:${recipe.ratio} · ${stages} ${noun}${stages === 1 ? "" : "s"}`;
}

/**
 * From a picture to the editor.
 *
 * Coffee or tea is settled here and not in the editor, which cannot turn one
 * into the other. Everything else about the reading is the editor's to fix.
 */
export default function PhotoRecipeSheet({open, onOpenChange, photo, onOpenRecipe}: Props) {
    const {palette} = useAppearance();
    const {state} = photo;

    const sources = (again: boolean) => (
        <XStack gap="$3">
            <Action label="TAKE PHOTO" spoken="Take a photo of a recipe" primary={!again}
                    onPress={() => void photo.read("camera")}/>
            <Action label="CHOOSE" spoken="Choose a picture of a recipe"
                    onPress={() => void photo.read("library")}/>
        </XStack>
    );

    return (
        <XbrwSheet open={open} onOpenChange={onOpenChange}
                   title="From a photo" heightPercent={56}>
            <ScrollView contentContainerStyle={{paddingBottom: 16}}>
                {state.status === "reading" ? (
                    <YStack alignItems="center" gap="$3" paddingVertical="$6">
                        <Spinner color={palette.text}/>
                        <Text fontSize={14} color={palette.dim}>Reading the picture</Text>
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
                                          onChange={(value) => photo.setBeverage(value as Beverage)}/>
                        <Text fontSize={13} lineHeight={19} color={palette.dim}>
                            Coffee or tea cannot be changed later. Everything else can be
                            corrected in the editor, before anything is saved or brewed.
                        </Text>
                        <XStack>
                            <Action label="OPEN IN EDITOR" spoken="Open the recipe in the editor"
                                    primary onPress={onOpenRecipe}/>
                        </XStack>
                        {sources(true)}
                        <CopyText lines={state.lines}/>
                    </YStack>
                ) : (
                    <YStack gap="$4">
                        {state.status === "idle" ? (
                            <Text fontSize={14} lineHeight={20} color={palette.text}>
                                Take a photo of a coffee bag or a brew guide, or choose a
                                screenshot. The dose, water, temperature and pours are read
                                on this phone, and the picture is not uploaded.
                            </Text>
                        ) : (
                            <Text accessibilityRole="alert" fontSize={14} lineHeight={20}
                                  color={palette.text}>
                                {state.status === "nothing"
                                    ? "No recipe was found in that picture. Try a closer, straighter photo with the dose and the pours in view."
                                    : state.reason === "cameraDenied"
                                        ? "XBRW++ is not allowed to use the camera. You can allow it in the phone's settings, or choose a picture instead."
                                        : "That picture could not be read. Try another one."}
                            </Text>
                        )}
                        {sources(false)}
                        {state.status === "failed" && state.reason === "cameraDenied" && (
                            <XStack>
                                <Action label="OPEN SETTINGS" spoken="Open the phone's settings"
                                        onPress={() => void Linking.openSettings()}/>
                            </XStack>
                        )}
                        {state.status === "nothing" && <CopyText lines={state.lines}/>}
                    </YStack>
                )}
            </ScrollView>
        </XbrwSheet>
    );
}
