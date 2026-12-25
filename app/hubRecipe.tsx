import React from "react";
import {YStack} from "tamagui";

import HubRecipeDetail from "@/components/HubRecipeDetail";
import ScreenHeader from "@/components/ScreenHeader";
import {useAppearance} from "@/hooks/useAppearance";
import {useScreenRouter} from "@/hooks/useScreenRouter";
import {useBottomInset} from "@/hooks/useBottomInset";
import {rowFromDetail, useHubDetail} from "@/hooks/useHubDetail";
import {useRouteParams} from "@/hooks/useRouteParams";

/**
 * The catalogue id a link carries, or NaN if it does not carry one.
 *
 * `Number` is too generous to ask on its own: it reads "" and " " as 0, which
 * passes `Number.isFinite` and sends a real request for recipe zero, and it
 * accepts "1.5" and "-3". A community recipe id is a positive whole number.
 */
function hubIdIn(id: string | undefined): number {
    if (typeof id !== "string" || id.trim() === "") return NaN;
    const value = Number(id.trim());
    return Number.isInteger(value) && value > 0 ? value : NaN;
}

/** One catalogue recipe on its own screen, on a phone or from a link. */
export default function HubRecipeScreen() {
    const router = useScreenRouter();
    const {palette} = useAppearance();
    const {id} = useRouteParams<{id: string}>();
    const bottomInset = useBottomInset();
    const hub = useHubDetail(hubIdIn(id));
    const title = hub.detail === null ? "Recipe" : rowFromDetail(hub.detail).name;

    return (
        <YStack flex={1} backgroundColor={palette.base}
                paddingBottom={bottomInset}>
            {/* The title is the catalogue recipe's own name, which can be
                long, so it may take a second line. */}
            <ScreenHeader title={title} titleLines={2} onBack={() => router.back()}/>
            <HubRecipeDetail hub={hub} onSaved={() => router.back()}/>
        </YStack>
    );
}
