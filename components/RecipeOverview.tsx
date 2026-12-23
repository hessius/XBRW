import React, {useState} from "react";
import {Pressable, ScrollView} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {Text, XStack, YStack} from "tamagui";

import DotIcon from "@/components/DotIcon";
import DotMatrixText from "@/components/DotMatrixText";
import PourProfile from "@/components/PourProfile";
import {useAppearance} from "@/hooks/useAppearance";
import {useBottomInset} from "@/hooks/useBottomInset";
import {resolveAccent} from "@/library/accent";
import {varietyProcessLine} from "@/library/coffeeDetails";
import type {RecipeEvidence} from "@/library/libraryQuery";
import type Recipe from "@/library/Recipe";
import {evidenceLine, spokenEvidence} from "@/library/recipeEvidence";

const PADDING = 20;
const HERO_PADDING = 16;
const HERO_HEIGHT = 170;
const STAR = 24;

function Figure({label, value}: {label: string; value: string}) {
    const {palette} = useAppearance();
    return (
        <YStack gap="$1" accessible accessibilityLabel={`${label}, ${value}`}>
            <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.6} color={palette.dim}>
                {label}
            </DotMatrixText>
            <DotMatrixText fontSize={26} weight="bold" color={palette.text} numberOfLines={1}>
                {value}
            </DotMatrixText>
        </YStack>
    );
}

type Props = {
    recipe: Recipe;
    /** What its brews add up to. Absent on a recipe never brewed. */
    evidence?: RecipeEvidence;
    dottedProfile?: boolean;
    onToggleFavourite: () => void;
};

/**
 * The recipe selected in the library, beside the library.
 *
 * To look at and not to edit: every action on it is on the rail, so selecting
 * a recipe commits to nothing. The profile is the recipe's silhouette, with
 * time divided evenly between pours, exactly as its card draws it.
 */
export default function RecipeOverview({recipe, evidence, dottedProfile = false, onToggleFavourite}: Props) {
    const appearance = useAppearance();
    const {palette} = appearance;
    const insets = useSafeAreaInsets();
    const bottomInset = useBottomInset();
    const accent = resolveAccent(recipe);
    const {fill, ink, onAccent} = appearance.recipe(accent);
    // The profile is an SVG of a fixed size, so it waits for one layout.
    const [heroWidth, setHeroWidth] = useState(0);

    const isTea = recipe.isTea();
    const stages = recipe.pours.length;
    const coffee = varietyProcessLine(recipe.coffee);
    const brewed = evidenceLine(evidence);
    const known = (value: number, text: string) => (value > 0 ? text : "–");

    return (
        <ScrollView testID="recipe-overview" showsVerticalScrollIndicator={false}
                    contentContainerStyle={{
                        paddingHorizontal: PADDING, paddingTop: insets.top + 16,
                        paddingBottom: bottomInset + 16, gap: 14
                    }}>
            <XStack alignItems="flex-start" gap="$3">
                <YStack flex={1} gap="$2">
                    <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.8} color={palette.dim}>
                        {`${isTea ? "TEA" : "COFFEE"} · ${stages} ${stages === 1 ? "STAGE" : "STAGES"}`}
                    </DotMatrixText>
                    <Text testID="overview-name" accessibilityRole="header"
                          fontSize={28} lineHeight={33} fontWeight="700" numberOfLines={3}
                          color={recipe.hasName() ? palette.text : palette.dim}>
                        {recipe.displayName()}
                    </Text>
                    {coffee !== undefined && (
                        <Text fontSize={14} color={palette.dim} numberOfLines={2}>{coffee}</Text>
                    )}
                </YStack>
                <Pressable accessibilityRole="button"
                           accessibilityLabel={recipe.favourite
                               ? `Remove star from ${recipe.displayName()}`
                               : `Star ${recipe.displayName()}`}
                           accessibilityState={{selected: recipe.favourite}}
                           onPress={onToggleFavourite} style={{padding: 10, margin: -10}}>
                    <DotIcon name="favourite" size={STAR}
                             color={recipe.favourite ? ink : palette.muted}/>
                </Pressable>
            </XStack>

            <YStack testID="overview-profile" borderRadius="$8" padding={HERO_PADDING}
                    minHeight={HERO_HEIGHT + HERO_PADDING * 2} style={{backgroundColor: fill}}
                    onLayout={(event) => setHeroWidth(event.nativeEvent.layout.width)}>
                {heroWidth > HERO_PADDING * 2 && (
                    <PourProfile pours={recipe.pours} dotted={dottedProfile}
                                 width={heroWidth - HERO_PADDING * 2 - 2} height={HERO_HEIGHT}
                                 stroke={onAccent.profileStroke} fill={onAccent.profileFill}
                                 dot={onAccent.profileDot}/>
                )}
            </YStack>

            <XStack testID="overview-figures" flexWrap="wrap" columnGap="$5" rowGap="$3">
                <Figure label="DOSE" value={known(recipe.dosage, `${recipe.dosage}g`)}/>
                <Figure label="RATIO" value={known(recipe.ratio, `1:${recipe.ratio}`)}/>
                {!isTea && <Figure label="GRIND" value={recipe.grinder
                    ? known(recipe.grindSize, String(recipe.grindSize)) : "OFF"}/>}
                <Figure label="WATER" value={`${recipe.getPourTotalVolume()}ml`}/>
            </XStack>

            {brewed !== null && brewed !== undefined && (
                <YStack accessible accessibilityLabel={spokenEvidence(evidence).join(", ")}
                        borderLeftWidth={2} borderLeftColor={ink} paddingLeft="$3">
                    <XStack alignItems="center" gap="$1.5">
                        {(evidence?.avgRating ?? 0) > 0 && (
                            <DotIcon name="favourite" size={10} color={palette.dim}/>
                        )}
                        <DotMatrixText fontSize={12} weight="bold" letterSpacing={1.2}
                                       color={palette.dim}>
                            {brewed}
                        </DotMatrixText>
                    </XStack>
                </YStack>
            )}
            {recipe.description.length > 0 && (
                <Text testID="overview-note" fontSize={14} lineHeight={20} color={palette.dim}>
                    {recipe.description}
                </Text>
            )}
        </ScrollView>
    );
}
