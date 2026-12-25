import React, {useState} from "react";
import {Pressable, ScrollView} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {Text, XStack, YStack} from "tamagui";

import DotIcon from "@/components/DotIcon";
import DotMatrixText from "@/components/DotMatrixText";
import PourProfile from "@/components/PourProfile";
import {useAppearance} from "@/hooks/useAppearance";
import {useBottomInset} from "@/hooks/useBottomInset";
import {useScreenSize} from "@/hooks/useScreenSize";
import {resolveAccent} from "@/library/accent";
import {varietyProcessLine} from "@/library/coffeeDetails";
import type {RecipeEvidence} from "@/library/libraryQuery";
import type Recipe from "@/library/Recipe";
import {evidenceLine, spokenEvidence} from "@/library/recipeEvidence";

const PADDING = 20;
const HERO_PADDING = 16;
/** The profile's share of the pane, between these, so what is below it shows too. */
const HERO_MIN = 110;
const HERO_MAX = 260;
const HERO_SHARE = 0.28;
const STAR = 24;
/** The least pane that holds the brews and the details beside each other. */
const TWO_COLUMNS = 740;
const COLUMN_GAP = 24;
/** The least the table of brews needs to show a whole date and time. */
const BREWS_MIN = 420;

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
    onHistory: () => void;
    /** Its latest brews, below the figures. */
    brews?: React.ReactNode;
    /** Its note, coffee, source and tags: beside its brews, or below them. */
    details?: React.ReactNode;
    /** Whether the pane starts at the top of the screen, and so clears its inset. */
    clearTop?: boolean;
};

/**
 * The recipe selected in the library, beside the library.
 *
 * To look at and not to edit: every action on it is on the rail, so selecting
 * a recipe commits to nothing. The profile is the recipe's silhouette, with
 * time divided evenly between pours, exactly as its card draws it.
 */
export default function RecipeOverview({
    recipe, evidence, dottedProfile = false, onToggleFavourite, onHistory, brews, details,
    clearTop = true
}: Props) {
    const appearance = useAppearance();
    const {palette} = appearance;
    const insets = useSafeAreaInsets();
    const {fontScale} = useScreenSize();
    const bottomInset = useBottomInset();
    const accent = resolveAccent(recipe);
    const {fill, ink, onAccent} = appearance.recipe(accent);
    // The profile is an SVG of a fixed size, so it waits for one layout.
    const [heroWidth, setHeroWidth] = useState(0);
    const [pane, setPane] = useState({width: 0, height: 0});
    // The brews have the whole width when there is nothing to put beside them.
    const beside = pane.width >= TWO_COLUMNS * Math.max(1, fontScale)
        && details !== undefined && evidence !== undefined;
    // In points, not shares: a share is a wish, and long text in one column
    // pushed the other one narrower than its table can be read at.
    const both = pane.width - PADDING * 2 - COLUMN_GAP;
    const brewsWidth = Math.max(BREWS_MIN * Math.max(1, fontScale), Math.round(both * 4 / 7));
    const heroHeight = Math.min(HERO_MAX, Math.max(HERO_MIN, Math.round(pane.height * HERO_SHARE)));

    const isTea = recipe.isTea();
    const stages = recipe.pours.length;
    const coffee = varietyProcessLine(recipe.coffee);
    const brewed = evidenceLine(evidence);
    const known = (value: number, text: string) => (value > 0 ? text : "–");

    return (
        <ScrollView testID="recipe-overview" showsVerticalScrollIndicator={false}
                    onLayout={(event) => {
                        const {width, height} = event.nativeEvent.layout;
                        setPane({width, height});
                    }}
                    contentContainerStyle={{
                        paddingHorizontal: PADDING, paddingTop: clearTop ? insets.top + 16 : 0,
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
                    minHeight={heroHeight + HERO_PADDING * 2} style={{backgroundColor: fill}}
                    onLayout={(event) => setHeroWidth(event.nativeEvent.layout.width)}>
                {heroWidth > HERO_PADDING * 2 && (
                    <PourProfile pours={recipe.pours} dotted={dottedProfile}
                                 width={heroWidth - HERO_PADDING * 2 - 2} height={heroHeight}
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
                <Pressable testID="overview-history" accessibilityRole="button"
                           accessibilityLabel={`Brew history of ${recipe.displayName()}`}
                           accessibilityValue={{text: spokenEvidence(evidence).join(", ")}}
                           onPress={onHistory} hitSlop={8}>
                    <XStack alignItems="center" gap="$1.5" minHeight={44}
                            borderWidth={1} borderColor={palette.line} borderRadius="$4"
                            paddingHorizontal="$3">
                        {(evidence?.avgRating ?? 0) > 0 && (
                            <DotIcon name="favourite" size={10} color={palette.dim}/>
                        )}
                        <DotMatrixText fontSize={12} weight="bold" letterSpacing={1.2}
                                       color={palette.dim}>
                            {brewed}
                        </DotMatrixText>
                        <XStack flex={1}/>
                        <DotMatrixText fontSize={12} weight="bold" letterSpacing={1.2}
                                       color={palette.text}>
                            HISTORY
                        </DotMatrixText>
                        <DotIcon name="chevron-right" size={12} color={palette.dim}/>
                    </XStack>
                </Pressable>
            )}
            {/* One tree either way, so turning the screen remounts neither. */}
            <YStack testID="overview-more" flexDirection={beside ? "row" : "column"}
                    columnGap={COLUMN_GAP}>
                <YStack {...(beside ? {width: brewsWidth} : {})}>
                    {brews}
                </YStack>
                <YStack {...(beside ? {width: both - brewsWidth} : {})}>
                    {details}
                </YStack>
            </YStack>
        </ScrollView>
    );
}
