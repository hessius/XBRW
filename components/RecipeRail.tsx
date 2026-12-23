import React from "react";

import ActionRail, {type RailAction} from "@/components/ActionRail";
import {resolveAccent} from "@/library/accent";
import type Recipe from "@/library/Recipe";

type Props = {
    recipe: Recipe;
    insetRight: number;
    covered: boolean;
    /** Absent with no machine to brew on. */
    onBrew?: () => void;
    onTune: () => void;
    onEdit: () => void;
    /** Absent when no card would take the recipe. */
    onWrite?: () => void;
    onHistory: () => void;
    onMore: () => void;
};

/**
 * What can be done with the recipe shown beside the library.
 *
 * The swipe tray's own rules: a BREW with nothing to brew on is worse than
 * none, and WRITE is then the primary act, as it is in the editor.
 */
export default function RecipeRail({
    recipe, insetRight, covered, onBrew, onTune, onEdit, onWrite, onHistory, onMore
}: Props) {
    const name = recipe.displayName();
    const actions: RailAction[] = [
        ...(onBrew === undefined ? [] : [{
            key: "brew", icon: "brew" as const, label: "Brew", primary: true,
            accessibilityLabel: `Brew ${name}`, onPress: onBrew
        }]),
        {key: "tune", icon: "settings", label: "Tune",
            accessibilityLabel: `Tune ${name} for one brew`, onPress: onTune},
        {key: "edit", icon: "edit", label: "Edit",
            accessibilityLabel: `Edit ${name}`, onPress: onEdit},
        {key: "write", icon: "write", label: "Write", primary: onBrew === undefined,
            accessibilityLabel: `Write ${name} to a card`,
            disabled: onWrite === undefined, onPress: () => onWrite?.()},
        {key: "history", icon: "history", label: "History",
            accessibilityLabel: `Brew history of ${name}`, onPress: onHistory},
        {key: "more", icon: "overflow", label: "More",
            accessibilityLabel: `More actions for ${name}`, onPress: onMore}
    ];
    return <ActionRail testID="home-rail" accent={resolveAccent(recipe)}
                       insetRight={insetRight} covered={covered} actions={actions}/>;
}
