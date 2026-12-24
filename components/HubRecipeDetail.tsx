import {useAppearance} from "@/hooks/useAppearance";
import React, {useState} from "react";
import {Pressable, ScrollView} from "react-native";
import {Text, XStack, YStack} from "tamagui";

import BrewStageLadder from "@/components/BrewStageLadder";
import {Chip, DetailPhoto} from "@/components/CatalogueParts";
import DotMatrixText from "@/components/DotMatrixText";
import FillLabel from "@/components/FillLabel";
import {notify} from "@/components/XbrwToast";

import {SCREEN_PADDING} from "@/constants/layout";
import {rowFromDetail, UNREADABLE_LINK, type HubDetail} from "@/hooks/useHubDetail";
import {useHubSave} from "@/hooks/useHubSave";
import {type HubDetailRow, HubApiError} from "@/library/hub/hubApi";
import {hubPours} from "@/library/hub/hubStages";
import {hubAccent} from "@/library/hub/hubRow";

const LADDER_BAR_HEIGHT = 18;
const LADDER_RUNG_GAP = 12;

function saveMessage(saved: number, alreadyHeld: number): string {
    if (saved > 0) return "Saved to your library.";
    if (alreadyHeld > 0) return "Already in your library.";
    return "Nothing new was saved.";
}

function saveFailureMessage(names: readonly string[]): string {
    const name = names[0] ?? "this recipe";
    return `Could not save ${name}.`;
}

/** What an error should say, and whether trying again could possibly help. */
function saying(error: Error): {heading: string; body: string; retry: boolean} {
    if (error === UNREADABLE_LINK) {
        return {
            heading: "BROKEN LINK",
            body: "That link does not point at a hub recipe.",
            retry: false
        };
    }
    if (error instanceof HubApiError && error.isRefusal) {
        return {
            heading: "NO LONGER SHARED",
            body: "This recipe is no longer shared.",
            retry: false
        };
    }
    return {
        heading: "CONNECTION LOST",
        body: "The hub is having trouble. Please try again.",
        retry: true
    };
}

function ErrorState({
    error,
    onRetry
}: {
    error: Error;
    onRetry: () => void;
}) {
    const appearance = useAppearance();
    const {palette, primary} = appearance;
    const said = saying(error);
    return (
        <YStack flex={1} alignItems="center" justifyContent="center"
                gap="$4" paddingHorizontal="$6" paddingVertical="$8">
            <YStack alignItems="center" gap="$2">
                <DotMatrixText fontSize={14} weight="bold" letterSpacing={1.6}
                               color={palette.dim}>
                    {said.heading}
                </DotMatrixText>
                <Text color={palette.muted} fontSize={14} textAlign="center">
                    {said.body}
                </Text>
            </YStack>
            {said.retry && (
                <Pressable accessibilityRole="button" accessibilityLabel="Try again"
                           onPress={onRetry}>
                    <XStack height={44} paddingHorizontal="$4" borderRadius="$4"
                            alignItems="center" justifyContent="center"
                            backgroundColor={primary.fill}>
                        <FillLabel fontSize={12} letterSpacing={1.5}
                                   color={primary.ink}>
                            TRY AGAIN
                        </FillLabel>
                    </XStack>
                </Pressable>
            )}
        </YStack>
    );
}

function LoadingState() {
    const appearance = useAppearance();
    const {palette} = appearance;
    return (
        <YStack flex={1} alignItems="center" justifyContent="center"
                gap="$2" paddingHorizontal="$6" paddingVertical="$8">
            <DotMatrixText fontSize={14} weight="bold" letterSpacing={1.6}
                           color={palette.dim}>
                LOADING RECIPE
            </DotMatrixText>
            <Text color={palette.muted} fontSize={14} textAlign="center">
                Loading the recipe.
            </Text>
        </YStack>
    );
}

function Figure({
    label,
    value,
    accent
}: {
    label: string;
    value: string;
    accent: string;
}) {
    const appearance = useAppearance();
    const {palette} = appearance;
    return (
        <YStack flex={1} minWidth={88} gap="$1">
            <DotMatrixText fontSize={22} weight="bold" color={appearance.recipe(accent).ink}>
                {value}
            </DotMatrixText>
            <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.2}
                           color={palette.muted}>
                {label}
            </DotMatrixText>
        </YStack>
    );
}

function SaveButton({label, spoken, disabled, onPress}: {
    label: string; spoken: string; disabled: boolean; onPress: () => void;
}) {
    const {primary} = useAppearance();
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={spoken}
                   accessibilityState={{disabled}}
                   onPress={disabled ? undefined : onPress}>
            <XStack height={48} paddingHorizontal="$5" alignItems="center" justifyContent="center"
                    borderRadius="$4" backgroundColor={primary.fill}
                    opacity={disabled ? 0.35 : 1}>
                <FillLabel fontSize={12} letterSpacing={1.6} color={primary.ink}>
                    {label}
                </FillLabel>
            </XStack>
        </Pressable>
    );
}

function RecipeDetail({
    detail,
    paneTop,
    save
}: {
    detail: HubDetailRow;
    paneTop?: number;
    save: React.ReactNode;
}) {
    const appearance = useAppearance();
    const {palette} = appearance;
    const row = rowFromDetail(detail);
    const accent = hubAccent(row.id);
    const stages = hubPours(detail.pourList);
    const water = row.volume ?? row.dose * row.ratio;
    const note = detail.introduce?.trim() ?? "";
    const byline = [row.author, row.machine].filter((part) => part.length > 0).join(" · ");

    return (
        <ScrollView testID="hub-recipe-scroll" showsVerticalScrollIndicator={false}
                    contentContainerStyle={{paddingBottom: 24, paddingTop: paneTop, gap: 18}}>
            {/* Beside the list there is no header to name it, and SAVE is
                in sight without scrolling to the end. */}
            {paneTop !== undefined && (
                <XStack paddingHorizontal={SCREEN_PADDING} alignItems="center" gap="$3">
                    <Text testID="hub-recipe-name" accessibilityRole="header" flex={1}
                          fontSize={28} lineHeight={33} fontWeight="700" numberOfLines={3}
                          color={palette.text}>
                        {row.name}
                    </Text>
                    {save}
                </XStack>
            )}
            <DetailPhoto uri={row.imageURL}/>
            <YStack paddingHorizontal={SCREEN_PADDING} gap="$4">
                {byline.length > 0 && (
                    <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.4}
                                   color={palette.dim}>
                        {byline}
                    </DotMatrixText>
                )}

                {note.length > 0 && (
                    <Text color={palette.text} fontSize={15} lineHeight={22}>
                        {note}
                    </Text>
                )}

                {row.flavour.length > 0 && (
                    <XStack flexWrap="wrap" gap="$2">
                        {row.flavour.map((flavour) => <Chip key={flavour} label={flavour}/>)}
                    </XStack>
                )}

                <XStack flexWrap="wrap" gap="$3">
                    <Figure label="DOSE" value={`${row.dose} g`} accent={accent}/>
                    <Figure label="RATIO" value={`1:${row.ratio}`} accent={accent}/>
                    <Figure label="GRIND" value={String(row.grind)} accent={accent}/>
                    <Figure label="WATER" value={`${water} ml`} accent={accent}/>
                </XStack>

                {stages.length > 0 && (
                    <YStack gap="$2">
                        <DotMatrixText fontSize={12} weight="bold" letterSpacing={1.5}
                                       color={palette.dim}>
                            STAGES
                        </DotMatrixText>
                        <BrewStageLadder
                            pours={stages}
                            accent={accent}
                            activeIndex={null}
                            barHeight={LADDER_BAR_HEIGHT}
                            rungGap={LADDER_RUNG_GAP}
                            scrolls={false}
                            fill={false}
                            stageWater={[]}
                            stalls={[]}
                            pauseElapsed={0} plan/>
                    </YStack>
                )}

                {paneTop === undefined && save}
            </YStack>
        </ScrollView>
    );
}

type Props = {
    hub: HubDetail;
    /**
     * Set where the recipe stands beside the list instead of on its own screen:
     * the space above it. It then names itself.
     */
    paneTop?: number;
    /** Called once the recipe is in the library, new or already there. */
    onSaved?: () => void;
};

/** One catalogue recipe: on its own screen, or beside the list it was chosen from. */
export default function HubRecipeDetail({hub, paneTop, onSaved}: Props) {
    const save = useHubSave();
    const [held, setHeld] = useState(false);
    const {detail, error, loading} = hub;

    async function saveOne() {
        if (detail === null) return;
        const outcome = await save.save([rowFromDetail(detail)]);
        if (outcome.refused) return;
        if (outcome.failed.length > 0) {
            notify({tone: "error", message: saveFailureMessage(outcome.failed)});
            return;
        }
        notify({tone: "success",
                message: saveMessage(outcome.saved, outcome.alreadyHeld)});
        setHeld(true);
        onSaved?.();
    }

    if (loading) return <LoadingState/>;
    if (error !== null) return <ErrorState error={error} onRetry={hub.retry}/>;
    if (detail === null) return null;
    return (
        <RecipeDetail detail={detail} paneTop={paneTop} save={
            <SaveButton
                label={save.saving ? "SAVING" : held ? "SAVED" : "SAVE"}
                spoken={save.saving ? "Saving recipe" : held ? "Recipe saved" : "Save recipe"}
                disabled={save.saving || held}
                onPress={() => void saveOne()}/>
        }/>
    );
}
