import React from "react";
import {Pressable, ScrollView} from "react-native";
import {Text, XStack, YStack} from "tamagui";

import DotIcon from "@/components/DotIcon";
import DotMatrixText from "@/components/DotMatrixText";
import {useAppearance} from "@/hooks/useAppearance";
import {resolveAccent} from "@/library/accent";
import type {RecipeEvidence} from "@/library/libraryQuery";
import type Recipe from "@/library/Recipe";
import {evidenceLine} from "@/library/recipeEvidence";

const LAST_BREWED = 3;

type Props = {
    recipes: readonly Recipe[];
    evidence: Readonly<Record<string, RecipeEvidence>>;
    onChoose: (recipe: Recipe) => void;
};

/**
 * What stands beside the library before a recipe is chosen from it.
 *
 * It says what the pane is for, and offers the recipes brewed last, which are
 * the ones most likely to be wanted.
 */
export default function OverviewPrompt({recipes, evidence, onChoose}: Props) {
    const appearance = useAppearance();
    const {palette} = appearance;
    const brewedAt = (recipe: Recipe) => evidence[recipe.uuid]?.lastBrewedAt ?? 0;
    const last = recipes.filter((recipe) => brewedAt(recipe) > 0)
        .sort((a, b) => brewedAt(b) - brewedAt(a)).slice(0, LAST_BREWED);

    return (
        <ScrollView testID="overview-prompt" showsVerticalScrollIndicator={false}
                    contentContainerStyle={{
                        flexGrow: 1, alignItems: "center", justifyContent: "center",
                        gap: 28, padding: 24
                    }}>
            <YStack alignItems="center" gap="$2">
                <DotMatrixText fontSize={16} weight="bold" letterSpacing={1.8}
                               color={palette.text}>
                    CHOOSE A RECIPE
                </DotMatrixText>
                <Text fontSize={14} color={palette.dim} textAlign="center">
                    Tap one in the library to see it here.
                </Text>
            </YStack>

            {last.length > 0 && (
                <YStack width="100%" maxWidth={360} gap="$2">
                    <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.8}
                                   color={palette.dim}>
                        BREWED LAST
                    </DotMatrixText>
                    {last.map((recipe) => (
                        <Pressable key={recipe.uuid} accessibilityRole="button"
                                   accessibilityLabel={`Show ${recipe.displayName()}`}
                                   onPress={() => onChoose(recipe)}
                                   style={({pressed}) => ({opacity: pressed ? 0.6 : 1})}>
                            <XStack alignItems="center" gap="$3" minHeight={56} overflow="hidden"
                                    paddingHorizontal="$4" borderRadius="$5"
                                    backgroundColor={palette.surface}>
                                <YStack position="absolute" left={0} top={0} bottom={0} width={4}
                                        backgroundColor={
                                            appearance.recipe(resolveAccent(recipe)).fill}/>
                                <YStack flex={1} gap={2}>
                                    <Text fontSize={16} fontWeight="600" numberOfLines={1}
                                          color={palette.text}>
                                        {recipe.displayName()}
                                    </Text>
                                    <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.2}
                                                   color={palette.dim}>
                                        {evidenceLine(evidence[recipe.uuid]) ?? ""}
                                    </DotMatrixText>
                                </YStack>
                                <DotIcon name="chevron-right" size={12} color={palette.dim}/>
                            </XStack>
                        </Pressable>
                    ))}
                </YStack>
            )}
        </ScrollView>
    );
}
