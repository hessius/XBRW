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
    /** Over a `LowerPanel`. */
    raised?: boolean;
    /** With no machine saved yet, the brew screen finds and saves one. */
    onBrew: () => void;
    onTune: () => void;
    onEdit: () => void;
    /** Absent when no card would take the recipe. */
    onWrite?: () => void;
    /** Whether this device writes cards at all. */
    cards?: boolean;
    onShare: () => void;
    onDuplicate: () => void;
    onToggleFavourite: () => void;
    onHistory: () => void;
    /** Absent with no machine whose slots it could go in. */
    onEasyMode?: () => void;
    /** Asks first: the button is always in reach, and there is no undo. */
    onDelete: () => void;
    onMore: () => void;
};

/**
 * What can be done with the recipe shown beside the library.
 *
 * All of it where the rail is tall enough, and the everyday half with More
 * where it is not. BREW is always here, unlike on the swipe tray: this is the
 * recipe's own page on a wide screen, and TUNE beside it leads to a brew too.
 */
export default function RecipeRail({
    recipe, onBrew, onTune, onEdit, onWrite, cards = true, onShare, onDuplicate,
    onToggleFavourite, onHistory, onEasyMode, onDelete, onMore, ...rail
}: Props) {
    const {palette} = useAppearance();
    const name = recipe?.displayName() ?? "";
    const starred = recipe?.favourite ?? false;
    const actions: RailAction[] = recipe === undefined ? [] : [
        {key: "brew", icon: "brew", label: "Brew", primary: true,
            accessibilityLabel: `Brew ${name}`, onPress: onBrew},
        {key: "tune", icon: "settings", label: "Tune",
            accessibilityLabel: `Tune ${name} for one brew`, onPress: onTune},
        {key: "edit", icon: "edit", label: "Edit",
            accessibilityLabel: `Edit ${name}`, onPress: onEdit},
        ...(cards ? [{
            key: "write", icon: "write" as const, label: "Write",
            accessibilityLabel: `Write ${name} to a card`,
            disabled: onWrite === undefined, onPress: () => onWrite?.()
        }] : []),
        {key: "share", icon: "share", label: "Share", extra: true,
            accessibilityLabel: `Share ${name}`, onPress: onShare},
        {key: "history", icon: "history", label: "History", extra: true,
            accessibilityLabel: `Every brew of ${name}`, onPress: onHistory},
        {key: "star", icon: "favourite", label: starred ? "Starred" : "Star", extra: true,
            accessibilityLabel: starred ? `Take the star off ${name}` : `Give ${name} a star`,
            onPress: onToggleFavourite},
        {key: "duplicate", icon: "duplicate", label: "Duplicate", extra: true,
            accessibilityLabel: `Duplicate ${name}`, onPress: onDuplicate},
        ...(onEasyMode === undefined ? [] : [{
            key: "easy-mode", icon: "list" as const, label: "Easy Mode", extra: true,
            accessibilityLabel: `Assign ${name} to Easy Mode`, onPress: onEasyMode
        }]),
        {key: "delete", icon: "delete", label: "Delete", extra: true, danger: true,
            accessibilityLabel: `Delete ${name}`, onPress: onDelete}
    ];
    const more: RailAction | undefined = recipe === undefined ? undefined : {
        key: "more", icon: "overflow", label: "More",
        accessibilityLabel: `More actions for ${name}`, onPress: onMore
    };
    return <ActionRail testID="home-rail" dense={rail.header !== undefined} {...rail}
                       actions={actions} more={more}
                       accent={recipe === undefined ? palette.dim : resolveAccent(recipe)}/>;
}
