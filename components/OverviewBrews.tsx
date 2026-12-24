import React, {useState} from "react";
import {YStack} from "tamagui";

import BrewTableRow, {BrewTableHeader} from "@/components/BrewTableRow";
import DeckSection from "@/components/DeckSection";
import {useAppearance} from "@/hooks/useAppearance";
import {sharedBrewDatabase} from "@/hooks/useBrewHistory";
import type {StoredBrew} from "@/library/BrewDatabase";

/** The brews worth seeing at a glance. The rest are one tap away, in the history. */
const SHOWN = 5;

export type RecipeBrewStore = {brewsFor: (recipeUuid: string) => StoredBrew[]};

type Props = {
    recipeUuid: string;
    onOpen: (brew: StoredBrew) => void;
    store?: RecipeBrewStore;
};

/**
 * A recipe's latest brews, under its profile.
 *
 * Read once, when it mounts, so the caller keys it on whatever says that the
 * brews may have changed. Nothing is drawn for a recipe never brewed.
 */
export default function OverviewBrews({recipeUuid, onOpen, store}: Props) {
    const {palette} = useAppearance();
    const [brews] = useState(() =>
        (store ?? sharedBrewDatabase()).brewsFor(recipeUuid).slice(0, SHOWN));
    if (brews.length === 0) return null;
    return (
        <DeckSection title="LATEST BREWS" testID="overview-brews">
            <YStack borderWidth={1} borderColor={palette.line} borderRadius="$4" overflow="hidden">
                <BrewTableHeader/>
                {brews.map((brew) => (
                    <BrewTableRow key={brew.id} brew={brew} named={false}
                                  onPress={() => onOpen(brew)}/>
                ))}
            </YStack>
        </DeckSection>
    );
}
