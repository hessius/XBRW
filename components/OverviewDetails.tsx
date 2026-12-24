import React from "react";
import {Text, XStack, YStack} from "tamagui";

import DeckSection from "@/components/DeckSection";
import FromSection, {hasSource} from "@/components/FromSection";
import PodCoffeeRows from "@/components/PodCoffeeRows";
import {useAppearance} from "@/hooks/useAppearance";
import {coffeeDetails} from "@/library/coffeeDetails";
import type {BagBadge} from "@/library/readyToBrew";
import type Recipe from "@/library/Recipe";
import {tagKey} from "@/library/tagKey";

type Props = {
    recipe: Recipe;
    accent: string;
    showAvatar: boolean;
    /** The bag it brews from, when bags are tracked and there is something to say. */
    bagBadge?: BagBadge;
};

function hasCoffee(recipe: Recipe, bagBadge?: BagBadge): boolean {
    const pod = recipe.xbloomName.trim();
    return pod.length > 0 || bagBadge !== undefined
        || coffeeDetails(recipe.coffee, {podName: pod, recipeUrl: recipe.recipeUrl}) !== null;
}

/** Whether a recipe says anything about itself, and so needs room for it. */
export function hasOverviewDetails(recipe: Recipe, bagBadge?: BagBadge): boolean {
    return recipe.description.length > 0 || recipe.tags.length > 0
        || hasSource(recipe) || hasCoffee(recipe, bagBadge);
}

/**
 * What is known about a recipe besides how it brews: its note, its coffee, where
 * it came from and its tags.
 *
 * Only what there is. A recipe written here with nothing filled in draws none
 * of it, because an empty heading asks for something nobody has to give.
 */
export default function OverviewDetails({recipe, accent, showAvatar, bagBadge}: Props) {
    const {palette} = useAppearance();
    const pod = recipe.xbloomName.trim();
    return (
        <YStack testID="overview-details">
            {recipe.description.length > 0 && (
                <DeckSection title="NOTE">
                    <Text testID="overview-note" fontSize={14} lineHeight={20} color={palette.text}>
                        {recipe.description}
                    </Text>
                </DeckSection>
            )}
            {hasCoffee(recipe, bagBadge) && (
                <DeckSection title={recipe.isTea() ? "TEA" : "COFFEE"} testID="overview-coffee">
                    {pod.length > 0 && <Text fontSize={16} color={palette.text}>{pod}</Text>}
                    {bagBadge !== undefined && (
                        <Text fontSize={13} color={palette.dim}>{`${bagBadge.spoken}.`}</Text>
                    )}
                    <PodCoffeeRows recipe={recipe}/>
                </DeckSection>
            )}
            <FromSection recipe={recipe} accent={accent} showAvatar={showAvatar}/>
            {recipe.tags.length > 0 && (
                <DeckSection title="TAGS" testID="overview-tags">
                    <XStack flexWrap="wrap" gap="$2">
                        {recipe.tags.map((tag) => (
                            <YStack key={tagKey(tag)} paddingHorizontal="$3" paddingVertical="$2"
                                    borderRadius="$4" borderWidth={1} borderColor={palette.line}
                                    backgroundColor={palette.raised}>
                                <Text fontSize={13} color={palette.text}>{tag}</Text>
                            </YStack>
                        ))}
                    </XStack>
                </DeckSection>
            )}
        </YStack>
    );
}
