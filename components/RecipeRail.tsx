import React from "react";

import ActionRail, {type RailAction} from "@/components/ActionRail";
import {useAppearance} from "@/hooks/useAppearance";
import {resolveAccent} from "@/library/accent";
import type Recipe from "@/library/Recipe";

type Props = {
    /** Absent before one is chosen: the screen's own buttons then stand alone. */
    recipe?: Recipe;
    insetRight: number;
    top?: number;
    header?: React.ReactNode;
    footer?: React.ReactNode;
    covered: boolean;
    /** Absent with no machine to brew on. */
    onBrew?: () => void;
    onTune: () => void;
    onEdit: () => void;
    /** Absent when no card would take the recipe. */
    onWrite?: () => void;
    /** Whether this device writes cards at all. */
    cards?: boolean;
    onMore: () => void;
};

/**
 * What can be done with the recipe shown beside the library.
 *
 * The swipe tray's own rules: a BREW with nothing to brew on is worse than
 * none, and WRITE is then the primary act, as it is in the editor.
 */
export default function RecipeRail({
    recipe, onBrew, onTune, onEdit, onWrite, onMore, cards = true, ...rail
}: Props) {
    const {palette} = useAppearance();
    const name = recipe?.displayName() ?? "";
    const actions: RailAction[] = recipe === undefined ? [] : [
        ...(onBrew === undefined ? [] : [{
            key: "brew", icon: "brew" as const, label: "Brew", primary: true,
            accessibilityLabel: `Brew ${name}`, onPress: onBrew
        }]),
        {key: "tune", icon: "settings", label: "Tune",
            accessibilityLabel: `Tune ${name} for one brew`, onPress: onTune},
        {key: "edit", icon: "edit", label: "Edit",
            accessibilityLabel: `Edit ${name}`, onPress: onEdit},
        ...(cards ? [{
            key: "write", icon: "write" as const, label: "Write", primary: onBrew === undefined,
            accessibilityLabel: `Write ${name} to a card`,
            disabled: onWrite === undefined, onPress: () => onWrite?.()
        }] : []),
        {key: "more", icon: "overflow", label: "More",
            accessibilityLabel: `More actions for ${name}`, onPress: onMore}
    ];
    return <ActionRail testID="home-rail" dense={rail.header !== undefined} {...rail} actions={actions}
                       accent={recipe === undefined ? palette.dim : resolveAccent(recipe)}/>;
}
