import React from "react";
import {Pressable, View} from "react-native";
import {XStack, YStack} from "tamagui";

import BrewStars, {spokenRating} from "@/components/BrewStars";
import DotMatrixText from "@/components/DotMatrixText";
import HistoricalColourNotice from "@/components/HistoricalColourNotice";
import {isValidColour} from "@/constants/colors";
import {useAppearance} from "@/hooks/useAppearance";
import type {StoredBrew} from "@/library/BrewDatabase";
import {formatBrewDate, formatBrewDuration, formatBrewTime} from "@/library/brew/brewFormat";
import {dialNote} from "@/library/brew/dialAfterBrew";
import {historicalAccent, HISTORICAL_COLOUR_WARNING} from "@/library/brew/historicalColour";

/** Shares of the row. The header and every row read the same ones. */
const COLUMN = {brew: 4.3, dose: 1, grind: 1.15, time: 1.15, rating: 1.7} as const;
/** A figure nobody has. Never a nought, which would be a reading. */
const NONE = "–";

const ENDING: Partial<Record<StoredBrew["outcome"], string>> = {
    cancelled: "STOPPED", failed: "STOPPED", lostContact: "STOPPED", endedOnMachine: "ENDED EARLY"
};

/** A lost brew its owner says finished. The same words as `BrewHistoryRow`. */
const FINISHED_UNSEEN = "LOST CONTACT, FINISHED";

/** What is missing from the brew's record. Nothing to say when nothing is. */
function traceWord(brew: StoredBrew): string | undefined {
    if (brew.watched === false) return "NOT WATCHED";
    return brew.hasStream ? undefined : "NO TRACE KEPT";
}

/** What the row's grind cell says, and whether the machine confirmed it. */
function grindCell(brew: StoredBrew): {text: string; asked: boolean} {
    const grind = dialNote(brew);
    if (grind === null) return {text: NONE, asked: false};
    if (grind.kind === "off") return {text: "OFF", asked: false};
    return grind.kind === "dial"
        ? {text: String(grind.dial), asked: false}
        : {text: String(grind.recipe), asked: true};
}

/** The table's column names, above the rows. */
export function BrewTableHeader() {
    const {palette} = useAppearance();
    const name = (key: keyof typeof COLUMN, text: string) => (
        <YStack flex={COLUMN[key]} minWidth={0}>
            <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.2} color={palette.dim}
                           numberOfLines={1}>
                {text}
            </DotMatrixText>
        </YStack>
    );
    return (
        // Silent: every row names its own figures.
        <XStack testID="brew-table-header" paddingHorizontal="$4" paddingVertical="$2" gap="$2"
                borderBottomWidth={1} borderColor={palette.line}
                accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {name("brew", "BREW")}
            {name("dose", "DOSE")}
            {name("grind", "GRIND")}
            {name("time", "TIME")}
            {name("rating", "RATING")}
        </XStack>
    );
}

/**
 * One past brew as a row of a table, in the list beside its record.
 *
 * The same facts as `BrewHistoryRow` and the same rules about them. A figure
 * the record lacks is a dash, a brew nobody rated says so rather than showing
 * no stars, and a recipe's own grind is drawn dashed because no dial reading
 * confirmed it.
 */
export default function BrewTableRow({
    brew, named, onPress, selectionMode = false, selected = false, shown = false
}: {
    brew: StoredBrew;
    /** Whether the row says which recipe it was. Not needed in one recipe's history. */
    named: boolean;
    onPress: () => void;
    selectionMode?: boolean;
    /** Ticked, while brews are being selected. */
    selected?: boolean;
    /** The brew whose record is beside the table. */
    shown?: boolean;
}) {
    const appearance = useAppearance();
    const {palette} = appearance;
    const accent = appearance.recipe(historicalAccent(brew.accent));

    const watched = brew.watched !== false;
    // Its measured clock stops where contact did, so it is not the brew's time.
    const unseen = brew.outcome === "lostContact" && brew.finishedUnseen !== undefined;
    const ending = unseen ? FINISHED_UNSEEN : ENDING[brew.outcome];
    const trace = traceWord(brew);
    const grind = grindCell(brew);
    const dose = watched && (brew.dose ?? 0) > 0 ? String(brew.dose) : NONE;
    const time = watched && !unseen ? formatBrewDuration(brew.startedAt, brew.endedAt) : NONE;
    const rating = brew.rating ?? 0;
    const when = `${formatBrewDate(brew.startedAt)} ${formatBrewTime(brew.startedAt)}`;

    const label = [
        brew.recipeName,
        when,
        dose === NONE ? undefined : `${brew.dose} grams of ${brew.beverageKind === "tea" ? "tea" : "coffee"}`,
        grind.text === NONE ? undefined : grind.text === "OFF" ? "grinder off" : `grind ${grind.text}`,
        time === NONE ? undefined : time,
        rating > 0 ? spokenRating(rating) : "unrated",
        watched ? undefined : "not watched",
        !watched || brew.hasStream ? undefined : "no trace kept",
        ending?.toLowerCase(),
        isValidColour(brew.accent) ? undefined : HISTORICAL_COLOUR_WARNING
    ].filter((part) => part !== undefined).join(", ");

    const cell = (key: keyof typeof COLUMN, text: string, color: string = palette.text) => (
        <YStack flex={COLUMN[key]} minWidth={0}>
            <DotMatrixText fontSize={12} letterSpacing={1} color={color} numberOfLines={1}>
                {text}
            </DotMatrixText>
        </YStack>
    );

    return (
        <Pressable testID="brew-table-row" accessibilityRole="button" accessibilityLabel={label}
                   accessibilityState={{selected: selectionMode ? selected : shown}}
                   onPress={onPress}
                   style={({pressed}) => ({opacity: pressed ? 0.6 : 1})}>
            <XStack paddingHorizontal="$4" minHeight={48} paddingVertical="$2" gap="$2"
                    alignItems="center" borderBottomWidth={1} borderColor={palette.line}
                    backgroundColor={shown && !selectionMode ? palette.surface : palette.base}>
                {shown && !selectionMode && (
                    <View testID="brew-table-shown"
                          style={{position: "absolute", left: 0, top: 0, bottom: 0, width: 4,
                                  backgroundColor: accent.fill}}/>
                )}
                <XStack flex={COLUMN.brew} minWidth={0} gap="$2" alignItems="center">
                    {selectionMode && (
                        <View testID={selected ? "history-row-selected" : "history-row-unselected"}
                              style={{width: 18, height: 18, borderRadius: 9, borderWidth: 2,
                                      borderColor: selected ? palette.text : palette.dim,
                                      backgroundColor: selected ? palette.text : palette.base}}/>
                    )}
                    <View style={{width: 8, height: 8, borderRadius: 4,
                                  backgroundColor: accent.fill}}/>
                    <YStack flex={1} minWidth={0} gap="$1">
                        <HistoricalColourNotice accent={brew.accent}/>
                        {named && (
                            <DotMatrixText fontSize={12} weight="bold" letterSpacing={1}
                                           color={palette.text} numberOfLines={1}>
                                {brew.recipeName}
                            </DotMatrixText>
                        )}
                        <DotMatrixText fontSize={named ? 11 : 12} letterSpacing={1}
                                       color={named ? palette.dim : palette.text}
                                       numberOfLines={1}>
                            {when}
                        </DotMatrixText>
                        {(ending !== undefined || trace !== undefined) && (
                            <XStack gap="$2">
                                {ending !== undefined && (
                                    <DotMatrixText fontSize={11} weight="bold" letterSpacing={1}
                                                   color={unseen ? palette.dim
                                                       : ending === "STOPPED"
                                                       ? palette.danger : palette.warn}
                                                   numberOfLines={1}>
                                        {ending}
                                    </DotMatrixText>
                                )}
                                {trace !== undefined && (
                                    <DotMatrixText fontSize={11} letterSpacing={1}
                                                   color={palette.dim} numberOfLines={1}>
                                        {trace}
                                    </DotMatrixText>
                                )}
                            </XStack>
                        )}
                    </YStack>
                </XStack>
                {cell("dose", dose)}
                <XStack flex={COLUMN.grind} minWidth={0}>
                    <YStack testID={grind.asked ? "grind-asked" : undefined}
                            borderWidth={grind.asked ? 1 : 0} borderStyle="dashed"
                            borderColor={palette.dim} borderRadius="$2"
                            paddingHorizontal={grind.asked ? "$1" : 0}>
                        <DotMatrixText fontSize={12} letterSpacing={1} color={palette.text}
                                       numberOfLines={1}>
                            {grind.text}
                        </DotMatrixText>
                    </YStack>
                </XStack>
                {cell("time", time)}
                {rating > 0 ? (
                    <YStack flex={COLUMN.rating} minWidth={0}>
                        <BrewStars rating={rating} size={11} announce={false}/>
                    </YStack>
                ) : cell("rating", "UNRATED", palette.dim)}
            </XStack>
        </Pressable>
    );
}
