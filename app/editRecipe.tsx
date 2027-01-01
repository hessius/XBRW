import {useAppearance} from "@/hooks/useAppearance";
import {useBagManager} from "@/hooks/useBagManager";
import {BagAbout, BagChoice, BagManagementSheets} from "@/components/BagManagement";
import {resolveBagTracker} from "@/library/coffeeBag";
import {useNavigation} from "expo-router";
import {useScreenRouter} from "@/hooks/useScreenRouter";
import {openEasyModeRecipe} from "@/hooks/useEasyModeSlots";
import {libraryRecipeForSlot, slotRecipeProblem} from "@/library/slots/slotSource";
import React, {useEffect, useRef, useState} from "react";
import {
    Dimensions, Keyboard, Platform, Pressable, ScrollView, Share, View
} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import Animated, {FadeIn, FadeOut, SlideInDown, SlideOutDown} from "react-native-reanimated";
import {Text, XStack, YStack} from "tamagui";

import ActionRail, {RailKey, type RailAction} from "@/components/ActionRail";
import AboutDeck from "@/components/AboutDeck";
import {BeanProfileSheet} from "@/components/BeanProfileSheet";
import BypassRung from "@/components/BypassRung";
import BypassWriteSheet from "@/components/BypassWriteSheet";
import WriteChooserSheet from "@/components/WriteChooserSheet";
import DeckSwitch, {type Deck} from "@/components/DeckSwitch";
import DeleteRecipeSheet from "@/components/DeleteRecipeSheet";
import DotMatrixText from "@/components/DotMatrixText";
import FillLabel from "@/components/FillLabel";
import FieldRow from "@/components/FieldRow";
import HelpSheet from "@/components/HelpSheet";
import LowerPanel from "@/components/LowerPanel";
import LeaveEditorSheet, {type LeaveIntent} from "@/components/LeaveEditorSheet";
import ConversionReviewCard from "@/components/ConversionReviewCard";
import NfcOverlay from "@/components/NfcOverlay";
import RecipeHero, {heroFoldAway} from "@/components/RecipeHero";
import RecipeOverflowSheet from "@/components/RecipeOverflowSheet";
import RenameSheet from "@/components/RenameSheet";
import MachineChip from "@/components/MachineChip";
import MachinePickerSheet from "@/components/MachinePickerSheet";
import RevertSheet from "@/components/RevertSheet";
import QuickEditPanel from "@/components/QuickEditPanel";
import OverflowSection from "@/components/OverflowSection";
import SegmentedRow from "@/components/SegmentedRow";
import SplitBrewButton from "@/components/SplitBrewButton";
import StageProfile from "@/components/StageProfile";
import StageTile, {type StageField} from "@/components/StageTile";
import Stepper from "@/components/Stepper";
import TeaBanner from "@/components/TeaBanner";
import {notify} from "@/components/XbrwToast";

import {cardLimitOnPad, grindTooFine} from "@/constants/copy";
import {DURATION, EASING, useReducedMotionState} from "@/constants/motion";
import {pinnedBarPadding, useBottomInset} from "@/hooks/useBottomInset";
import {useCardWriter} from "@/hooks/useCardWriter";
import {useCollapsibleHeader} from "@/hooks/useCollapsibleHeader";
import {useLiveBrew} from "@/hooks/useLiveBrew";
import {useMachinePicker} from "@/hooks/useMachinePicker";
import {RECIPE_LABELS, useRecipeEditor} from "@/hooks/useRecipeEditor";
import type {BypassField} from "@/hooks/useRecipeEditor";
import {SHARE_FAILURE_MESSAGE, useShareRecipe} from "@/hooks/useShareRecipe";
import {
    useBeanProfile,
    useRecipeRating,
    type BeanProfileStore,
    type RecipeRatingStore
} from "@/hooks/useBrewHistory";
import {useSetting} from "@/hooks/useSetting";
import {useWideLayout} from "@/hooks/useWideLayout";
import {usePane} from "@/hooks/usePane";
import {useScreenSize} from "@/hooks/useScreenSize";
import {useRouteParams} from "@/hooks/useRouteParams";
import {clockStyleOver} from "@/constants/colors";
import {resolveAccent} from "@/library/accent";
import {takesCards} from "@/library/cardDevice";
import {hidesStatusBar} from "@/library/foldingPhone";
import {editorColumns, PANEL_WIDTH, RAIL_WIDTH, type SideInsets} from "@/library/wideLayout";
import {CARD_GRIND_MIN, grindBand} from "@/library/grindBands";
import {BLE_GRIND_SIZE} from "@/library/cardLimits";
import {parseCapture} from "@/library/cardDiagnostics";
import {parseConversionChecks} from "@/library/recipeConversion/conversionChecks";
import {MAX_CARD_POUR_VOLUME, maxStagesForBytes, SIGNATURE_BYTES} from "@/library/cardWriteErrors";
import type Pour from "@/library/Pour";
import {
    applyQuickEdit,
    quickEditProblems,
    type QuickEditAdjustments
} from "@/library/quickEdit";
import type {OverflowProtection} from "@/library/brew/overflowConfig";
import Recipe, {CUP_TYPE} from "@/library/Recipe";
import RecipeDatabase from "@/library/RecipeDatabase";
import {shareBlockReason} from "@/library/shareLink";
import {asTemperatureUnit, type TemperatureUnit} from "@/library/units";
import {STABLE_HOST} from "@/constants/views";

/** What a field's edit callback commits, given a label and the new value. */
type Dispatch = (label: string, value: string) => void;

/** The labels that go onto the stored row as soon as they are committed. */
const AUTOSAVED_LABELS: string[] = [RECIPE_LABELS.TITLE, RECIPE_LABELS.NOTE];

/**
 * The most stages the last card read could hold.
 *
 * Genuine cards have been read at both 128 and 160 bytes, so the ceiling is a
 * property of the card in the user's hand rather than of the format. Falling
 * back to the smaller of the two is the conservative guess: advising a ceiling
 * that turns out to be generous is a refusal at the write, which is the failure
 * this is trying to save the user from.
 */
const FALLBACK_MAX_STAGES = 10;

function maxStagesFromLastCard(lastCardRead: string): number {
    const info = parseCapture(lastCardRead)?.systemInfo;
    if (!info) return FALLBACK_MAX_STAGES;
    return maxStagesForBytes(info.blockCount * info.blockSize - SIGNATURE_BYTES);
}

/**
 * The cup and grinder choices, as the segmented rows want them. Values are the
 * strings `editInputComplete` dispatches on: `cupType` as a number, the grinder
 * as the "1"/"0" its updater reads.
 */
const CUP_OPTIONS = [
    {value: String(CUP_TYPE.XPOD), label: "XPOD"},
    {value: String(CUP_TYPE.OMNI), label: "OMNI"},
    {value: String(CUP_TYPE.OTHER), label: "OTHER"}
] as const;

const GRINDER_OPTIONS = [
    {value: "1", label: "ON"},
    {value: "0", label: "OFF"}
] as const;

/**
 * The touch target for a banner's action.
 *
 * Both banner actions are a single line of dot-matrix text, roughly eleven
 * points tall, which is well under the 44 the HIG asks for. The height is
 * padding rather than `hitSlop` for the reason `HomeHeader` records — and here
 * it costs nothing, because both banners are already taller than 44.
 */
const BANNER_ACTION = {minHeight: 44, justifyContent: "center"} as const;

type BrewDeckProps = {
    recipe: Recipe;

    accent: string;
    balanceTarget: number;
    showHint: boolean;
    bypassDoseNotice: string | null;
    dispatch: Dispatch;
    /** Raises a too-fine imported grind to the card minimum. */
    coarsenGrindToMinimum: () => void;
    /** Sets or clears the Other dripper's custom overflow protection. */
    setOverflowProtection: (config?: OverflowProtection) => void;
};

/**
 * Every brew value on one surface.
 *
 * A reader operates nothing — the user's account of a visit is that most often
 * they only look at it — so there is no pager and no disclosure.
 *
 * The accent does two jobs in the editor, and they are easy to mistake for one
 * inconsistent job:
 *
 * 1. A *number* is drawn in the accent when it is one of the terms in the
 *    equation the machine actually enforces — dose times ratio must equal the
 *    sum of the stage volumes. So dose, ratio and each stage volume are
 *    accented and tie visually to the target readout above; grind size, grind
 *    speed, temperature, flow rate and pause are not in that equation and stay
 *    in plain text. Accenting those too would say the target depended on them.
 * 2. A *choice* is drawn in the accent when it is the selected option, which is
 *    the ordinary selected-state fill and has nothing to do with the equation.
 *    Every segmented control and toggle in the editor does this.
 *
 * Module scope, not an inline function: a component defined inside the screen's
 * body is a new type on every render and would remount its whole subtree.
 */
function BrewDeck({
    recipe, accent, balanceTarget, showHint, bypassDoseNotice, dispatch, coarsenGrindToMinimum,
    setOverflowProtection
}: BrewDeckProps) {
    "use no memo";
    const appearance = useAppearance();
    const {palette} = appearance;

    // These components draw a model that is mutated in place: `pour.getVolume()`
    // is a method call, not a property read, so the React Compiler cannot see
    // that the value moved and would serve a cached render. The screen used to
    // force the redraw with a React `key`, but that remounts, and a remounted
    // `Stepper` loses the chained timer behind hold-to-repeat after one step —
    // on a stage volume that ranges to 240 ml, that is the whole feature.

    const isTea = recipe.isTea();
    // Grind size and speed are meaningless with the grinder off, and a tea card
    // always writes the default grind — so those two rows hide in both cases.
    const showGrind = recipe.grinder && !isTea;
    // An imported recipe can carry a grind finer than a card can store: the
    // cloud keeps grind on the grinder's own 1-80 scale and the importer copies
    // it through unchanged. The write is already refused; this is the offer to
    // fix it that the stage mismatch has always had.
    const cards = takesCards();
    // On an iPad a fine grind is a remark about cards elsewhere, not a fault here.
    const fineColour = cards ? palette.danger : palette.warn;
    const grindLimit = cards ? grindTooFine(CARD_GRIND_MIN)
        : cardLimitOnPad(`a card cannot store a grind below ${CARD_GRIND_MIN}`);
    const tooFine = showGrind && recipe.grindSize < CARD_GRIND_MIN;
    const fineBand = tooFine ? grindBand(recipe.grindSize) : undefined;
    // A card byte cannot hold a fractional ratio, so a half ratio is refused at
    // the write gate. The banner below names the card as the thing refusing.
    const ratioNotWhole = Number.isFinite(recipe.ratio) && !Number.isInteger(recipe.ratio);
    // Tea has no bypass anywhere in the app; the machine ignores it.
    const showBypass = recipe.bypassEnabled && !isTea;

    return (
        <YStack testID="brew-deck" marginTop="$3" backgroundColor={palette.surface}
                borderRadius="$5" overflow="hidden">
            <XStack alignItems="baseline" gap="$2" flexWrap="wrap"
                    paddingHorizontal="$4" paddingTop="$4" paddingBottom="$3">
                <DotMatrixText testID="brew-target" fontSize={22} weight="bold" color={appearance.recipe(accent).ink}>
                    {balanceTarget}
                </DotMatrixText>
                {/* `dim`, not `muted`: muted is 4.12:1 and the palette says in
                    as many words that it is not a text colour. */}
                <Text fontSize={10} letterSpacing={1.6} color={palette.dim}>ML BREW</Text>
                {/* Without this line the ladder adds up to more than the header
                    and the app looks broken. It is not: the header is the
                    volume the machine checks the stages against, and bypass is
                    dispensed outside it. Doto, so the units are upper-case. */}
                {showBypass && (
                    <DotMatrixText testID="brew-bypass-split" fontSize={11} weight="bold"
                                   letterSpacing={1.4} color={palette.info}>
                        {`+ ${recipe.bypassVolume} ML BYPASS`}
                    </DotMatrixText>
                )}
            </XStack>

            <FieldRow topic="dose"
                      showHint={showHint}>
                <Stepper label="Dose" value={recipe.dosage}
                         min={1} max={isTea ? 10 : 31} step={1} unit="g" accent={accent}
                         onChange={(value) => dispatch(RECIPE_LABELS.DOSE, String(value))}/>
            </FieldRow>

            {bypassDoseNotice && (
                <Text testID="brew-bypass-dose-notice" fontSize={12} lineHeight={17}
                      marginHorizontal="$4" color={palette.warn}>
                    {bypassDoseNotice}
                </Text>
            )}

            <FieldRow topic="ratio"
                      showHint={showHint}>
                <Stepper label="Ratio" value={recipe.ratio}
                         min={5} max={100} step={0.5} accent={accent}
                         onChange={(value) => dispatch(RECIPE_LABELS.RATIO, String(value))}/>
            </FieldRow>

            {/* A half ratio is deliberate and preserved: xBloom's own app makes
                one, and the editor no longer flattens it. The card byte holds
                only whole numbers, so `cardWriteProblems` refuses the write and
                `canWrite` disables the NFC destination. Without this line a
                user who typed 15.5 would have to guess whether the app had
                lost their ratio. `warn`, like the
                stage-ceiling banner: nothing is wrong, the recipe still saves
                and brews over Bluetooth. */}
            {ratioNotWhole && (
                <XStack testID="ratio-not-whole" alignItems="center" gap="$2.5"
                        marginHorizontal="$4" marginTop="$3" padding="$3" borderRadius="$4"
                        backgroundColor={palette.raised}
                        borderLeftWidth={2} borderLeftColor={palette.warn}>
                    <YStack flex={1} gap={2}>
                        <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.6}
                                       color={palette.warn}>
                            {`RATIO 1:${recipe.ratio}`}
                        </DotMatrixText>
                        <Text fontSize={12} lineHeight={16} color={palette.dim}>
                            {cards
                                ? "A card holds only whole ratios. This recipe can still be saved "
                                    + "and brewed over Bluetooth, but it cannot be written to a card."
                                : cardLimitOnPad("a card holds only whole ratios")}
                        </Text>
                    </YStack>
                </XStack>
            )}

            {tooFine && (
                <XStack testID="grind-too-fine" alignItems="center" gap="$2.5"
                        marginHorizontal="$4" marginTop="$3" padding="$3" borderRadius="$4"
                        backgroundColor={palette.raised}
                        borderLeftWidth={2} borderLeftColor={fineColour}>
                    <YStack flex={1} gap={2}>
                        <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.6}
                                       color={fineColour}>
                            {`GRIND ${recipe.grindSize}`}
                        </DotMatrixText>
                        <Text fontSize={12} lineHeight={16} color={palette.dim}>
                            {fineBand === undefined
                                ? grindLimit
                                : `Ground for ${fineBand.longLabel}. ${grindLimit}`}
                        </Text>
                    </YStack>
                    {cards && (
                        <Pressable accessibilityRole="button"
                                   accessibilityLabel={`Set grind size to ${CARD_GRIND_MIN}`}
                                   style={BANNER_ACTION}
                                   onPress={coarsenGrindToMinimum}>
                            <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.6}
                                           color={appearance.recipe(accent).ink}>
                                {`SET TO ${CARD_GRIND_MIN}`}
                            </DotMatrixText>
                        </Pressable>
                    )}
                </XStack>
            )}

            {showGrind && (
                // grindBand returns undefined for the grinder-off sentinel and for
                // anything off the scale; the row then just shows its own name.
                <FieldRow topic="grindSize"
                      note={grindBand(recipe.grindSize)?.label}
                      showHint={showHint}>
                    {/* `unit` is spoken, not drawn (see #77) -- which is exactly
                        what is wanted here. The band is already on the label
                        visually, but a screen reader adjusting the stepper hears
                        only the number, so the meaning changing from Pourover to
                        French press at 56 would pass silently. Anyone fixing #77
                        by *drawing* units must skip this row, or it will read
                        "GRIND SIZE · POUROVER" beside "55 Pourover". */}
                    <Stepper label="Grind size" value={recipe.grindSize}
                             unit={grindBand(recipe.grindSize)?.label}
                             min={BLE_GRIND_SIZE.min} max={BLE_GRIND_SIZE.max} step={1}
                             onChange={(value) => dispatch(RECIPE_LABELS.GRIND_SIZE, String(value))}/>
                </FieldRow>
            )}

            {showGrind && (
                <FieldRow topic="grindSpeed"
                      showHint={showHint}>
                    <Stepper label="Grind speed" value={recipe.grindRPM}
                             min={60} max={120} step={10} unit="rpm"
                             onChange={(value) => dispatch(RECIPE_LABELS.GRIND_RPM, String(value))}/>
                </FieldRow>
            )}

            {/* Both rows are coffee-only. A tea card's cup type is `TEA`, which
                is deliberately not among the three options — so on tea the row
                showed nothing selected and tapping any option silently turned
                the recipe into a coffee card. The grinder toggle is inert for
                tea besides, since a tea card always writes the default grind.
                The previous editor hid the pair for the same reasons. */}
            {!isTea && (
                <SegmentedRow topic="cup" value={String(recipe.cupType)}
                              options={CUP_OPTIONS} accent={accent}
                              showHint={showHint}
                              onChange={(value) => dispatch(RECIPE_LABELS.CUP, value)}/>
            )}

            {/* Only Other has no machine-side overflow stop. A config kept from
                an earlier Other stays on the recipe while another brewer is
                chosen; it is simply not shown or run. Keyed on the recipe so
                a different recipe opens its own draft. */}
            {!isTea && recipe.cupType === CUP_TYPE.OTHER && (
                <OverflowSection key={recipe.uuid} config={recipe.overflowProtection}
                                 onChange={setOverflowProtection}/>
            )}

            {!isTea && (
                <SegmentedRow topic="grinder" value={recipe.grinder ? "1" : "0"}
                              options={GRINDER_OPTIONS} accent={accent}
                              showHint={showHint}
                              onChange={(value) => dispatch(RECIPE_LABELS.GRINDER, value)}/>
            )}

        </YStack>
    );
}

/**
 * What the stages deck has open.
 *
 * A string sentinel rather than an index past the end, so that every consumer
 * that reaches into `recipe.pours` has to narrow before it can. An out-of-range
 * index would have compiled everywhere and been wrong at runtime in exactly one
 * place.
 */
type OpenRung = number | "bypass" | null;

type StagesDeckProps = {
    recipe: Recipe;

    balance: {poured: number; target: number; balanced: boolean};
    accent: string;
    isTea: boolean;
    /** The open rung, or null. Held by the screen, not the tile. */
    openStage: OpenRung;
    setOpenStage: React.Dispatch<React.SetStateAction<OpenRung>>;
    /** Reports where a stage sits within the deck, so it can be scrolled to. */
    onStageLayout: (index: number, y: number) => void;
    /** The same, for the bypass rung. */
    onBypassLayout: (y: number) => void;
    editStage: (index: number, field: StageField, value: number) => void;
    setBypassEnabled: (on: boolean) => void;
    editBypass: (field: BypassField, value: number) => void;
    bypassDoseNotice: string | null;
    showHint: boolean;
    addPour: (pourNumber: number) => void;
    deletePour: (pourNumber: number) => void;
    autoAdjustPourVolumes: () => void;
    temperatureUnit: TemperatureUnit;
    /** The most stages the last card read could hold; advisory only. */
    maxStages: number;
};

type StageProfileCardProps = {
    pours: Pour[];
    target: number;
    accent: string;
    /** The rung the list has open, so the curve can highlight its band. */
    selected: OpenRung;
    /** Bypass water in millilitres, or 0 when it is off. */
    bypassVolume: number;
    /** The header has collapsed, so the screen is short of room. */
    collapsed: boolean;
    /** The width of the pane the card is in, its padding included. */
    paneWidth: number;
    /** How tall to draw the curve, where it has a screen half of its own. */
    height?: number;
    onSelect: (index: number | "bypass") => void;
    /** Reports how much of the content the pinned card covers, once laid out. */
    onHeight: (height: number) => void;
};

/**
 * The brew drawn as one curve, pinned to the top of the stages deck.
 *
 * A direct child of the screen's ScrollView rather than part of `StagesDeck`,
 * because `stickyHeaderIndices` only sticks direct children. It keeps its place
 * in the flow and pins once it reaches the top, so the curve stays in view while
 * you scroll down to a stage and watch your edits move it.
 *
 * The backdrop is opaque `base`: a sticky view has the list running underneath
 * it, and the card's rounded corners would otherwise show tiles sliding through.
 */
/**
 * How tall the curve is drawn, before and after the header collapses.
 *
 * Two pinned surfaces and a pinned action bar leave a phone screen with very
 * little room to edit in. The curve is a shape rather than a chart -- it has no
 * gridlines or labels to lose -- so it survives being read at forty points, and
 * giving those forty points back to the stage being edited is worth more than
 * the amplitude.
 */
export const PROFILE_HEIGHT = {full: 92, compact: 52} as const;

function StageProfileCard({
    pours, target, accent, selected, bypassVolume, collapsed, paneWidth, height, onSelect,
    onHeight
}: StageProfileCardProps) {
    "use no memo";
    const appearance = useAppearance();
    const {palette} = appearance;

    // The profile is drawn into an SVG of a fixed pixel size, so it has to be
    // told how wide its pane is. `16` of screen padding either side and `$3`
    // inside the card is 64 points in total.
    return (
        <YStack backgroundColor={palette.base}
                paddingTop={collapsed ? "$1.5" : "$3"} paddingBottom="$2.5"
                onLayout={(event) => onHeight(event.nativeEvent.layout.height)}>
            <YStack backgroundColor={palette.surface} borderRadius="$5"
                    padding={collapsed ? "$2" : "$3"}>
                <StageProfile testID="stage-profile" pours={pours}
                              target={target} accent={accent}
                              width={collapsed ? paneWidth - 56 : paneWidth - 64}
                              height={height ?? (collapsed
                                  ? PROFILE_HEIGHT.compact
                                  : PROFILE_HEIGHT.full)}
                              bypassVolume={bypassVolume}
                              selected={selected ?? undefined} onSelect={onSelect}/>
            </YStack>
        </YStack>
    );
}

/**
 * The whole brew as one shape, with a stage opening in place underneath it.
 *
 * There is no pager. The pours used to be a horizontal pager nested inside the
 * vertical scroll and the two fought each other; here the stages are a plain
 * vertical run and the profile above them draws the brew as a single curve
 * against its target line.
 *
 * Which stage is open lives on the screen, not on the tile: one at a time, so
 * the profile has a single band to highlight, and a tile that owned its own
 * state would let three open at once.
 *
 * Module scope, so it is a stable component type across the screen's renders.
 */
function StagesDeck({
    recipe, balance, accent, isTea, openStage, setOpenStage, onStageLayout,
    onBypassLayout, editStage, addPour, deletePour, autoAdjustPourVolumes,
    temperatureUnit, setBypassEnabled, editBypass, bypassDoseNotice, showHint, maxStages,
}: StagesDeckProps) {
    "use no memo";
    const appearance = useAppearance();
    const {palette} = appearance;

    // These components draw a model that is mutated in place: `pour.getVolume()`
    // is a method call, not a property read, so the React Compiler cannot see
    // that the value moved and would serve a cached render. The screen used to
    // force the redraw with a React `key`, but that remounts, and a remounted
    // `Stepper` loses the chained timer behind hold-to-repeat after one step —
    // on a stage volume that ranges to 240 ml, that is the whole feature.

    // Adding a fourth tea stage is refused by the hook with a toast; the tile is
    // dimmed by swapping its colours, never by dropping the group's opacity —
    // opacity multiplies with what is beneath and has produced a contrast defect
    // in this sub-project before.
    const addDisabled = isTea && recipe.pours.length >= 3;

    return (
        <YStack>
            {/* Not shown before there are any stages. With none, `poured` is 0
                and `balance.balanced` is false, so a blank recipe opened on
                "0 OF 240 ML" and offered to fix it — but the mismatch names a
                sum the recipe has not begun, and AUTO FIX has nothing to
                rescale, so the button was inert as well as premature. The
                emptiness is already spoken for: ADD STAGE is the only live
                control on the deck, and SAVE, WRITE and BREW are all refused
                until it is pressed. */}
            {!balance.balanced && recipe.pours.length > 0 && (
                <XStack testID="stage-mismatch" alignItems="center" gap="$2.5"
                        marginTop="$2.5" padding="$3" borderRadius="$4"
                        backgroundColor={palette.raised}
                        borderLeftWidth={2} borderLeftColor={palette.danger}>
                    <YStack flex={1} gap={2}>
                        <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.6}
                                       color={palette.danger}>
                            {`${balance.poured} OF ${balance.target} ML`}
                        </DotMatrixText>
                        <Text fontSize={12} lineHeight={16} color={palette.dim}>
                            The machine rejects a recipe whose stages do not add up to
                            the dose times the ratio.
                        </Text>
                    </YStack>
                    <Pressable accessibilityRole="button" accessibilityLabel="Auto fix"
                               style={BANNER_ACTION}
                               onPress={autoAdjustPourVolumes}>
                        <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.6}
                                       color={appearance.recipe(accent).ink}>
                            AUTO FIX
                        </DotMatrixText>
                    </Pressable>
                </XStack>
            )}

            {/* Advisory, not a gate. The add button stays live and the recipe
                stays saveable: a recipe that is only ever brewed over BLE has
                no ceiling at all, and refusing to let someone build one because
                a card could not hold it would be the app inventing a limit the
                machine does not have. `warn`, not `danger`: nothing is wrong
                yet. */}
            {recipe.getCardPourCount() > maxStages && (
                <XStack testID="stage-ceiling" alignItems="center" gap="$2.5"
                        marginTop="$2.5" padding="$3" borderRadius="$4"
                        backgroundColor={palette.raised}
                        borderLeftWidth={2} borderLeftColor={palette.warn}>
                    <YStack flex={1} gap={2}>
                        <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.6}
                                       color={palette.warn}>
                            {recipe.pours.length > maxStages
                                ? `${recipe.pours.length} STAGES`
                                : `${recipe.getCardPourCount()} CARD STAGES`}
                        </DotMatrixText>
                        <Text fontSize={12} lineHeight={16} color={palette.dim}>
                            {!takesCards()
                                ? cardLimitOnPad(`it needs ${recipe.getCardPourCount()} card stages and the smallest cards hold ${maxStages}`)
                                : recipe.pours.length > maxStages
                                ? `A card holds ${maxStages} stages. This recipe can still be saved and brewed over Bluetooth, but it cannot be written to a card.`
                                : `Stages above ${MAX_CARD_POUR_VOLUME} ml take two card stages, so this recipe needs ${recipe.getCardPourCount()} stages on a card that holds ${maxStages}. It can still be saved and brewed over Bluetooth, but it cannot be written to a card.`}
                        </Text>
                    </YStack>
                </XStack>
            )}

            {recipe.pours.map((pour, index) => (
                <View key={index}
                      onLayout={(event) => onStageLayout(index, event.nativeEvent.layout.y)}>
                <StageTile pour={pour} index={index}
                           count={recipe.pours.length}
                           open={openStage === index} accent={accent} isTea={isTea}
                           temperatureUnit={temperatureUnit}
                           // From the current value, not from the one this
                           // render closed over. The curve above also sets it,
                           // so two taps in quick succession -- or a tap
                           // arriving after a selection -- would otherwise
                           // decide against a stage that was already stale.
                           onToggle={(i) =>
                               setOpenStage((current) => (current === i ? null : i))}
                           onChange={editStage}
                           onDelete={(i) => {
                               // Close first, or `openStage` would point past
                               // the end of the shortened list.
                               setOpenStage(null);
                               deletePour(i);
                           }}/>
                </View>
            ))}

            <Pressable accessibilityRole="button" accessibilityLabel="Add stage"
                       accessibilityState={{disabled: addDisabled}}
                       disabled={addDisabled}
                       onPress={() => {
                           // `Recipe.addPour(n)` copies `pours[n]` and splices
                           // in after it, so appending is the last index. On a
                           // recipe with no stages that index is -1, and the
                           // hook routes it to `addOpeningPour` instead —
                           // there is nothing to copy.
                           if (!addDisabled) addPour(recipe.pours.length - 1);
                       }}>
                <XStack alignItems="center" justifyContent="center" gap="$2"
                        marginTop="$2.5" paddingVertical="$3.5" borderRadius="$5"
                        borderWidth={1} borderColor={addDisabled ? palette.line : appearance.recipe(accent).ink}
                        borderStyle="dashed">
                    <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.8}
                                   color={addDisabled ? palette.dim : appearance.recipe(accent).ink}>
                        + ADD STAGE
                    </DotMatrixText>
                </XStack>
            </Pressable>

            {/* The bypass rung closes the ladder, after the add button rather
                than before it: adding a stage is an operation on the list, and
                bypass is the last thing that happens in the cup. */}
            <View onLayout={(event) => onBypassLayout(event.nativeEvent.layout.y)}>
                <BypassRung recipe={recipe} isTea={isTea}
                            doseNotice={bypassDoseNotice}
                            open={openStage === "bypass"}
                            showHint={showHint} temperatureUnit={temperatureUnit}
                            onToggle={() =>
                                setOpenStage((current) =>
                                    current === "bypass" ? null : "bypass")}
                            onEnabledChange={(on) => {
                                setBypassEnabled(on);
                                // Open it on the way on so the two controls are
                                // there without a second tap, and close it on
                                // the way off so nothing is selected pointing
                                // at a rung that is no longer drawn.
                                setOpenStage(on ? "bypass" : null);
                            }}
                            onChange={editBypass}/>
            </View>
        </YStack>
    );
}

/**
 * Where to scroll so a stage sits just under the pinned profile.
 *
 * `deckY` and `tileY` are both layout offsets -- the deck's within the scroll
 * content, the tile's within the deck -- and the profile card is pinned over
 * the top of the content, so its height has to come off. Clamped at zero
 * because the first stage is already above the fold and scrolling to a negative
 * offset would bounce.
 */
export function stageScrollTarget(deckY: number, tileY: number, stickyHeight: number) {
    return Math.max(0, deckY + tileY - stickyHeight);
}

type ActionBarProps = {
    accent: string;
    /** Only true once a machine has been remembered. */
    canBrewAtAll: boolean;
    canBrew: boolean;
    /** The machine BREW reaches, with two or more saved. */
    machine?: string;
    quickEditOpen: boolean;
    onBrew: () => void;
    onQuickEdit: () => void;
    canWrite: boolean;
    canSave: boolean;
    /** Absent when there is nowhere to write to: an iPad with no machine. */
    onWrite?: () => void;
    writeLabel: string;
    onSave: () => void;
    /** Reports how much of the screen the bar covers, once laid out. */
    onHeight: (height: number) => void;
    bagChoice?: React.ReactNode;
};

/**
 * The two actions that earn the bottom of the screen: WRITE and SAVE.
 *
 * Everything else lives behind the caret. Brew is disabled while the recipe is
 * one the machine would reject; write is disabled while the recipe is one a
 * card would reject. Save is not, because a half-finished recipe is still worth
 * keeping.
 *
 * Module scope, so it is a stable component type across the screen's renders.
 */
/** How far the bar sits into the home indicator's inset, on iOS only. */
const ACTION_BAR_SINK = 5;

type BarButtonProps = {
    label: string;
    accessibilityLabel: string;
    /** False when the action is refused: the recipe is one no card or machine takes. */
    enabled: boolean;
    /** The recipe's accent, for the one button that earns it. Absent = neutral. */
    accent?: string;
    flex: number;
    onPress: () => void;
};

/**
 * One button in the action bar, and the whole of the bar's state law.
 *
 * A button that can be pressed is filled -- the accent if it is the primary act
 * on this recipe, the raised grey otherwise. A button that is refused has no
 * fill at all, only the hairline it shares with every other outline in the app,
 * and its word is set in the muted ink CtaTile and the swipe tray already use
 * for the same meaning.
 *
 * So the three buttons were told apart by their ink alone, across one step from
 * `dim` to `text`, while all three sat on the same raised fill. A refused BREW,
 * a live WRITE and a refused WRITE were indistinguishable, and all three read as
 * pressable. Fill is the signal now, and ink only agrees with it.
 *
 * Never an opacity on the group: it multiplies with whatever is beneath and
 * takes the word down with it, which is how the label became unreadable the
 * first time this was tried.
 */
function BarButton({label, accessibilityLabel, enabled, accent, flex, onPress}: BarButtonProps) {
    const appearance = useAppearance();
    const {palette} = appearance;
    const fill = enabled
        ? (accent === undefined ? palette.raised : appearance.recipe(accent).fill)
        : palette.none;

    return (
        <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel}
                   accessibilityState={{disabled: !enabled}}
                   onPress={() => enabled && onPress()}
                   style={{flex}}>
            <YStack alignItems="center" paddingVertical="$3.5" borderRadius="$4"
                    backgroundColor={fill}
                    borderWidth={1}
                    // The accent button's own edge, so it reads as one solid
                    // block rather than a fill inside a grey ring.
                    borderColor={enabled && accent !== undefined ? fill : palette.line}>
                <FillLabel filled={enabled && accent !== undefined} fontSize={12} letterSpacing={2}
                           color={enabled
                               ? (accent !== undefined ? appearance.onFill(fill).text : palette.text)
                               : palette.muted}>
                    {label}
                </FillLabel>
            </YStack>
        </Pressable>
    );
}

function readKnownTags(database: RecipeDatabase): string[] {
    return database.countRecipesByTag().map(({tag}) => tag);
}

function ActionBar({
    accent, canBrewAtAll, canBrew, machine, quickEditOpen, onBrew, onQuickEdit, canWrite, canSave,
    onWrite, writeLabel, onSave, onHeight, bagChoice
}: ActionBarProps) {
    const appearance = useAppearance();
    const {palette} = appearance;
    const bottomInset = useBottomInset();

    return (
        // On iOS the bottom padding is the home indicator's own height, less a
        // few points. The inset is clearance for a gesture, not a margin, and
        // the buttons are tall enough that overlapping its outer edge costs
        // nothing -- on the phone this was tuned against, the full inset still
        // read as the bar floating. On Android it is the whole inset: with
        // three-button navigation the inset is an opaque bar, and sinking into
        // it hid the bottom of BREW, WRITE and SAVE. The top padding is half
        // the sides'. The bar is
        // pinned over the deck, so every point above the buttons is a point
        // taken off the control being edited underneath it.
        <YStack testID="editor-actions"
                position="absolute" bottom={0} left={0} right={0} gap="$2"
                paddingHorizontal="$4" paddingTop="$2"
                paddingBottom={pinnedBarPadding(bottomInset, ACTION_BAR_SINK)}
                backgroundColor={palette.base}
                onLayout={(event) => onHeight(event.nativeEvent.layout.height)}>
            {bagChoice}
            <XStack gap="$2">
            {/* The accent goes to the one act that runs the recipe. With no
                machine there is nothing to run it on, so WRITE inherits it:
                putting a recipe on a card is then the primary act. */}
            {canBrewAtAll && (
                <SplitBrewButton enabled={canBrew} accent={accent} flex={2} machine={machine}
                                 quickEditOpen={quickEditOpen}
                                 onBrew={onBrew}
                                 onToggleQuickEdit={onQuickEdit}/>
            )}
            {/* With a machine, WRITE asks between an Easy Mode slot and a
                card, so it is not spoken as a card write. */}
            {onWrite !== undefined && (
                <BarButton label="WRITE" accessibilityLabel={writeLabel}
                           enabled={canWrite}
                           accent={canBrewAtAll ? undefined : accent}
                           flex={canBrewAtAll ? 1 : 2}
                           onPress={onWrite}/>
            )}
            <BarButton label="SAVE" accessibilityLabel="Save"
                       enabled={canSave} flex={1} onPress={onSave}/>
            </XStack>
        </YStack>
    );
}

type QuickEditLayerProps = {
    open: boolean;
    recipe: Recipe;
    adjustments: QuickEditAdjustments;
    accent: string;
    temperatureUnit: TemperatureUnit;
    actionBarHeight: number;
    /** What the layer must leave uncovered at the sides: the rail, and the insets. */
    sides: SideInsets;
    /** Where the panel may start: the lower half of a phone standing half folded. */
    top: number;
    layout: "bar" | "beside" | "half";
    onChange: (adjustments: QuickEditAdjustments) => void;
    onClose: () => void;
};

const QUICK_EDIT_HORIZONTAL_PADDING = 16;
/** What the curve's card adds around the curve: its margins and its own padding. */
const UPPER_CARD_CHROME = 48;
/** The profile above two columns: what is left over the settings, between these. */
const SPAN_CARD_MIN = 110;
const SPAN_CARD_MAX = 240;
/** The hero, the settings deck and the space around them. */
const AROUND_SPAN_CARD = 600;

function QuickEditLayer({
    open, recipe, adjustments, accent, temperatureUnit, actionBarHeight, sides, top, layout,
    onChange, onClose
}: QuickEditLayerProps) {
    const appearance = useAppearance();
    const {palette} = appearance;
    const {reduced, resolved} = useReducedMotionState();
    if (!open) return null;

    const reducedOrUnknown = reduced || !resolved;
    const duration = reducedOrUnknown ? DURATION.fast : DURATION.base;
    const entering = reducedOrUnknown
        ? FadeIn.duration(duration).easing(EASING.out)
        : SlideInDown.duration(duration).easing(EASING.out);
    const exiting = reducedOrUnknown
        ? FadeOut.duration(duration).easing(EASING.in)
        : SlideOutDown.duration(duration).easing(EASING.in);

    return (
        // Deliberately not `accessibilityViewIsModal`. The panel carries no
        // BREW of its own: the action bar below the scrim holds the single
        // BREW and brews whatever the panel currently says, so a modal flag
        // here would hide the one control this panel exists to modify. The
        // deck behind the scrim is hidden instead, on both platforms, by the
        // wrapper in the screen.
        <View pointerEvents="box-none" aria-label="Quick edit"
              style={{
            position: "absolute",
            top,
            right:    sides.right,
            bottom:   actionBarHeight,
            left:     sides.left,
            zIndex:   1000
        }}>
            <Animated.View entering={FadeIn.duration(duration).easing(EASING.out)}
                           exiting={FadeOut.duration(duration).easing(EASING.in)}
                           style={{position: "absolute", top: 0, right: 0, bottom: 0, left: 0}}>
                <Pressable testID="quick-edit-backdrop"
                           accessibilityRole="button"
                           // Same outcome as the arrow, but a screen reader
                           // needs distinct names for distinct controls.
                           accessibilityLabel="Close quick edit panel"
                           onPress={onClose}
                           style={{
                               flex:            1,
                               backgroundColor: palette.scrim
                           }}/>
            </Animated.View>
            <Animated.View testID="editor-quick-edit-frame" entering={entering} exiting={exiting}
                           style={{
                               position: "absolute",
                               right:    QUICK_EDIT_HORIZONTAL_PADDING,
                               // On a wide screen, about a phone's width: across
                               // all of it a label and its knob drift apart.
                               ...(layout === "beside" ? {width: PANEL_WIDTH}
                                   : {left: QUICK_EDIT_HORIZONTAL_PADDING}),
                               bottom:   0,
                               maxHeight: "100%",
                               // Without the bar nothing stands below it.
                               paddingBottom: layout === "bar" ? 0 : QUICK_EDIT_HORIZONTAL_PADDING
                           }}>
                <ScrollView testID="editor-quick-edit-scroll" style={{flexShrink: 1}}
                            keyboardShouldPersistTaps="handled">
                    <QuickEditPanel recipe={recipe}
                                    adjustments={adjustments}
                                    accent={accent}
                                    temperatureUnit={temperatureUnit}
                                    twoColumns={layout === "half"}
                                    onChange={onChange}/>
                </ScrollView>
            </Animated.View>
        </View>
    );
}

/**
 * The recipe editor: a spec sheet you can edit.
 *
 * The screen owns only what is about the screen — which deck is showing and
 * which sheet is open. The recipe and every mutation on it come from
 * `useRecipeEditor`; the NFC write path comes from `useCardWriter`. The balance
 * is derived at render by the hook, not repainted by hand, which is what fixed
 * the stale total (#40).
 */
export default function EditRecipe(
    /**
     * The brew count store, injected by tests the way `brew.tsx` takes its
     * export store. The router passes nothing, so the default is the shared
     * database.
     */
    {historyStore}: {historyStore?: RecipeRatingStore & BeanProfileStore} = {}
) {
    const router = useScreenRouter();
    "use no memo";
    const appearance = useAppearance();
    const {palette} = appearance;

    // The screen owns a `Recipe` that every edit mutates in place, and it
    // publishes those edits by bumping a counter rather than by cloning. The
    // React Compiler cannot see through that — the recipe's identity never
    // changes — so it is told not to cache this render or the elements it
    // builds. Its children that draw the same model opt out for the same
    // reason. Note that the compiler is off under jest, so no test can catch a
    // regression here; see `babel-preset-expo` and `app.json`'s experiments.

    const {recipeJSON, conversionChecks} =
        useRouteParams<{recipeJSON: string; conversionChecks?: string}>();
    const navigation = useNavigation();

    const [showHint, setShowHint] = useSetting("showHints");
    const [showRecipeAvatars] = useSetting("showRecipeAvatars");
    const [bagExperimentEnabled] = useSetting("bagExperimentEnabled");
    const [bagTracker] = useSetting("bagTracker");
    const [easyModeOneTapWrite] = useSetting("easyModeOneTapWrite");
    const pane = usePane();
    const [rememberedMachine] = useSetting("machineDeviceId");
    const [rawTemperatureUnit] = useSetting("temperatureUnit");
    const [lastCardRead] = useSetting("lastCardRead");
    const temperatureUnit = asTemperatureUnit(rawTemperatureUnit);
    const [recipeDatabase] = useState(() => new RecipeDatabase());
    // Read once for the screen's lifetime. Nothing this editor does can change
    // the database answer: tag edits stay in memory until `persistRecipe`, and
    // by then the screen is either leaving or the tag is already on this recipe
    // and `TagSection` filters it from its own suggestions.
    const [knownTags] = useState(() => readKnownTags(recipeDatabase));

    const [deck, setDeck] = useState<Deck>("brew");
    /**
     * What a recipe read from a picture still needs looked at, or null.
     *
     * While it is not null every way out of this screen that keeps or uses the
     * recipe is shut: SAVE, BREW, WRITE, share, duplicate and Easy Mode. SAVE is
     * among them because a saved recipe can be brewed from the library, where
     * nothing would say its numbers were never checked.
     */
    const [conversionReview, setConversionReview] = useState(() => parseConversionChecks(conversionChecks));
    const unchecked = conversionReview !== null;
    const [openStage, setOpenStage] = useState<OpenRung>(null);
    const [barHeight, setActionBarHeight] = useState(0);

    // An iPad writes no cards, so WRITE there means Easy Mode and nothing else.
    const cards = takesCards();
    // With room for it, the brew settings and the stages are on screen together
    // and the actions move from the bottom bar to a rail. A landscape iPad has
    // room for ABOUT as well, and then there is nothing left to switch between.
    // `deck` still remembers which was open, so a smaller screen returns to it.
    const {width: windowWidth, height: windowHeight, fontScale} = useScreenSize();
    // In two halves, the recipe is drawn on the upper one and edited on the
    // lower, where a half folded phone has the decks as tabs again.
    const {wide, insets: sideInsets, fold} = useWideLayout();
    const railed = wide !== null || fold !== null;
    // The clock is over the hero and the battery over the rail beside it, and
    // iOS draws both in one ink. So the accent runs across the top of the rail
    // too, or the battery would be dark on black.
    const {top: topInset} = useSafeAreaInsets();
    const accentOverRail = wide !== null && topInset > 0 && Platform.OS === "ios"
        && !hidesStatusBar(Platform.OS, Dimensions.get("screen"));
    const actionBarHeight = railed ? 0 : barHeight;
    const deckWidth = windowWidth - sideInsets.left - sideInsets.right
        - (wide === null ? 0 : RAIL_WIDTH);
    // The upper half has no rail beside it, the lower one has.
    const columns = !railed ? 1
        : editorColumns(deckWidth - (fold === null ? 0 : RAIL_WIDTH), fontScale);
    const everyDeck = wide !== null && columns === 3;
    const combined = wide !== null || columns > 1;
    const sideBySide = everyDeck || (combined && deck !== "about");
    const [heroHeight, setHeroHeight] = useState(0);
    const paneWidth = fold === null && sideBySide
        ? Math.floor(everyDeck ? deckWidth * 2 / 3 : deckWidth / 2) : deckWidth;

    // Layout facts, not state: nothing on screen changes when a stage moves,
    // and putting them in state would re-render the whole editor on every
    // layout pass of every tile.
    const scrollRef = useRef<ScrollView>(null);
    // The stages' own scroller, on a screen wide enough for two.
    const stagesRef = useRef<ScrollView>(null);
    const stageOffsets = useRef<number[]>([]);
    const bypassOffset = useRef(0);
    const deckOffset = useRef(0);
    const profileHeight = useRef(0);

    /**
     * What the text fields hold but the recipe has not been told about.
     *
     * A ref rather than state: it changes on every keystroke, and nothing on
     * screen renders from it. It is drained before any action that reads the
     * recipe, and cleared when a field commits normally.
     */
    const drafts = useRef(new Map<string, string>());

    /**
     * Open a stage from the curve and bring it into view.
     *
     * Selecting alone was not enough. The profile is pinned to the top, so from
     * halfway down the list a tap on it would highlight and open a tile that
     * was off screen in either direction, and nothing appeared to happen.
     */
    function selectStage(index: number | "bypass") {
        setOpenStage(index);
        // Beside the brew settings the deck shown does not change, but folding
        // the phone now returns to the stage that was just chosen.
        if (sideBySide) setDeck("stages");
        const tileY = index === "bypass"
            ? bypassOffset.current
            : stageOffsets.current[index];
        if (tileY === undefined) return;
        if (fold !== null && !sideBySide) {
            setDeck("stages");
            scrollRef.current?.scrollTo({y: Math.max(0, deckOffset.current + tileY), animated: true});
            return;
        }
        if (sideBySide) {
            // Nothing is pinned over this one, and the deck starts its content.
            stagesRef.current?.scrollTo({y: Math.max(0, tileY), animated: true});
            return;
        }
        scrollRef.current?.scrollTo({
            y:        stageScrollTarget(deckOffset.current, tileY, profileHeight.current),
            animated: true
        });
    }
    const [overflowOpen, setOverflowOpen] = useState(false);
    const [revertOpen, setRevertOpen] = useState(false);
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [helpOpen, setHelpOpen] = useState(false);
    const [renameOpen, setRenameOpen] = useState(false);
    const machinePicker = useMachinePicker();
    const [beanProfileOpen, setBeanProfileOpen] = useState(false);
    const [bypassWriteOpen, setBypassWriteOpen] = useState(false);
    const [writeChooserOpen, setWriteChooserOpen] = useState(false);
    const [quickEditOpen, setQuickEditOpen] = useState(false);
    const [quickEditAdjustments, setQuickEditAdjustments] =
        useState<QuickEditAdjustments>({});
    const [leavePrompt, setLeavePrompt] =
        useState<{intent: LeaveIntent; inLibrary: boolean} | null>(null);
    const {ratingNoteOpen} = useLiveBrew();
    /**
     * The navigation the guard interrupted, so it can be replayed on Save or
     * Discard. A ref rather than state: replaying it must not wait for a
     * render, and nothing draws from it.
     */
    const heldExit = useRef<(() => void) | null>(null);
    /**
     * Set while an exit the guard has already answered is in flight, so the
     * listener lets it through instead of asking a second time. Also set by the
     * actions that leave on purpose with the question already settled: a delete
     * has nothing left to save, and a duplicate has already written.
     */
    const leaving = useRef(false);
    // The setting supplies the initial value; the header toggle changes it for
    // this visit only and never writes back, so a user can fold the notes away
    // without changing what the next recipe opens on.

    const {
        recipe, balance, canBrew, canWrite, canSave, revertSources, inputError,
        rangeProblems, writeProblems,
        bumpKey, handleReloadTitlePress, persistRecipe, saveRecipe, saveMetadata,
        hasPendingEdits, recipeInLibrary, toggleFavourite, editTags,
        editInputComplete, setVolumeError, setInputError, editStage,
        setBypassEnabled, editBypass, bypassDoseNotice, addPour, deletePour, autoAdjustPourVolumes,
        coarsenGrindToMinimum, setOverflowProtection, xidLookupFailed, externalEpoch, setXidFocused
    } = useRecipeEditor({
        recipeJSON: recipeJSON as string | undefined,
        temperatureUnit,
        onSaved:    () => navigation.goBack()
    });

    // What a collapse takes back from this page: the slab, sized for this
    // name, and the stage curve's step down from its tall form to its compact
    // one (40 of height, 9 of padding above, 6 inside it either side). The home
    // screen's 140 is short of a three-line name at a large text size.
    const {collapsed, onScroll} = useCollapsibleHeader(
        heroFoldAway(recipe?.displayName() ?? "")
        + PROFILE_HEIGHT.full - PROFILE_HEIGHT.compact + 9 + 12
    );

    const {writeCard, onNFCDialogClose, showNfcOverlay, writeProgress, nfcUnavailable} =
        useCardWriter(setVolumeError);
    const {state: shareState, share: shareRecipe} = useShareRecipe();

    useEffect(() => {
        if (shareState.status !== "failed") {
            return;
        }
        notify({tone: "error", message: SHARE_FAILURE_MESSAGE[shareState.reason]});
    }, [shareState]);

    useEffect(() => {
        // `hasPendingEdits` seeds the opened snapshot lazily. Seeding here
        // means the first exit after an edit compares against the opened
        // recipe, not against the already-edited draft.
        hasPendingEdits();
        // Android hardware back and the iOS swipe both arrive here, which is
        // why this is a listener rather than a check in the back button.
        const stop = navigation.addListener("beforeRemove", (event) => {
            if (leaving.current) return;

            // Both branches below stop the exit and stash it, so take it off
            // the event once. It was written out twice and the two copies are
            // a standing invitation to fix a bug in only one of them.
            const holdExit = () => {
                event.preventDefault();
                const action = event.data.action;
                heldExit.current = () => {
                    // The bypass is only for the synchronous beforeRemove
                    // emitted by this replay. If the dispatch does not remove
                    // the screen, the guard must be live for the next attempt.
                    leaving.current = true;
                    try {
                        navigation.dispatch(action);
                    } finally {
                        leaving.current = false;
                    }
                };
            };
            const ask = () =>
                setLeavePrompt({intent: "leave", inLibrary: recipeInLibrary()});

            // A keystroke lives in `drafts` until the field blurs, and these
            // exits do not blur it. `hasPendingEdits` reads the committed
            // recipe, so without flushing first it cannot see a typed note at
            // all and would wave the exit through, losing it.
            if (drafts.current.size > 0) {
                holdExit();
                void flushDrafts().then(() => {
                    // The note has autosaved itself by now. Only ask if SAVE
                    // still owns something, so the common case of typing a
                    // note and leaving costs no prompt.
                    if (hasPendingEdits()) ask();
                    else replayHeldExit();
                });
                return;
            }

            if (!hasPendingEdits()) return;
            holdExit();
            ask();
        });
        return stop;
    });

    // Computed before the header effect, not after the `recipe` guard below, so
    // the EXPLAIN caption can be drawn in the recipe's accent. Falls back to a
    // neutral tint on the render where the recipe has not resolved yet.
    const accent = recipe ? resolveAccent(recipe) : palette.dim;

    // The accent runs up behind the clock, so the clock follows its ink and not
    // the theme's. Android's bar is the root layout's.
    const clockStyle = recipe ? clockStyleOver(appearance.recipe(accent).onAccent) : null;
    useEffect(() => {
        if (Platform.OS === "ios" && clockStyle !== null) {
            navigation.setOptions({statusBarStyle: clockStyle});
        }
    }, [navigation, clockStyle]);

    // Read once, when the screen opens: a brew cannot be recorded from inside
    // the editor, so there is nothing for a subscription here to hear. The
    // empty uuid on the render before the recipe resolves counts nothing,
    // which is the right answer for a recipe that is not there yet.
    const {summary: brewSummary, rate} = useRecipeRating(
        {
            uuid: recipe?.uuid ?? "",
            name: recipe?.displayName() ?? "",
            accent,
            beverageKind: recipe ? (recipe.isTea() ? "tea" : "coffee") : undefined
        },
        historyStore
    );
    const {profile: beanProfile, refresh: refreshBeanProfile} = useBeanProfile(
        recipe?.uuid ?? "",
        historyStore
    );

    const bagManager = useBagManager(recipe ?? null, bagExperimentEnabled,
        resolveBagTracker(bagTracker));

    // ABOUT moves when a rotation or a resize adds or takes away its column, and
    // a field that moves is a new one. What was typed in the old one is applied
    // first, and the new one starts from it.
    const [movedDrafts, setMovedDrafts] = useState(0);
    useEffect(() => {
        if (drafts.current.size === 0) return;
        void flushDrafts().then(() => setMovedDrafts((count) => count + 1));
        // Only the move. Typing alone commits when the field loses focus.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [everyDeck]);

    // The settings take over the scroller ABOUT was in, and how far it had been
    // moved: by hand, or by iOS to clear the keyboard, which it takes back only
    // once the keyboard is down.
    useEffect(() => {
        if (!everyDeck) return;
        const toTop = () => scrollRef.current?.scrollTo({y: 0, animated: false});
        toTop();
        const keyboard = Keyboard.addListener("keyboardDidHide", toTop);
        const settled = setTimeout(() => keyboard.remove(), 1000);
        return () => {
            clearTimeout(settled);
            keyboard.remove();
        };
    }, [everyDeck]);

    if (!recipe) return null;

    // While the panel is open the bar's BREW is the panel's BREW: it brews
    // what the knobs currently say, and refuses for the same reasons the panel
    // reports. A combination the machine would reject must not be reachable
    // from a control sitting below the notice explaining why.
    const quickEditBlocked = quickEditOpen
        && quickEditProblems(recipe, quickEditAdjustments, temperatureUnit).length > 0;
    /**
     * While the panel is open the knobs are the recipe, so they are what is
     * judged. `canBrew` reads the *saved* recipe, and an adjustment can repair
     * one the machine would have refused: a 18 g recipe carrying 288 ml of
     * stages at a ratio of 17 is a mismatch, and taking the ratio to 16
     * rescales it into agreement. Gating the bar on the saved verdict left
     * that brew with no enabled control anywhere, now that the panel has no
     * BREW of its own. `inputError` still counts, because a half-typed field
     * on the deck behind the panel is not something to brew over.
     */
    const canBrewNow = !unchecked
        && (quickEditOpen ? !quickEditBlocked && !inputError : canBrew);
    const easyModeProblem = recipe ? slotRecipeProblem(recipe) : null;
    const canAssignSlot = recipe !== null && !inputError && easyModeProblem === null;
    const canChooseWrite = !unchecked
        && ((cards && canWrite) || (rememberedMachine !== "" && canAssignSlot));

    /** Says why, for the actions behind the caret that have no disabled state. */
    function refuseUnchecked(): boolean {
        if (!unchecked) return false;
        notify({tone: "info", message: "Check the recipe against the picture first."});
        return true;
    }

    function closeQuickEdit() {
        setQuickEditOpen(false);
        // Closing discards. The adjustment is only visible while the panel is,
        // so keeping it would leave the bar's BREW quietly brewing something
        // the screen no longer shows.
        setQuickEditAdjustments({});
    }

    // Every edit republishes the recipe: the model is mutated in place, so a key
    // bump is what repaints the steppers and the derived total. Several of the
    // hook's field updaters do not bump the key themselves, so the screen does.
    const dispatch: Dispatch = (label, value) => {
        drafts.current.delete(label);
        void editInputComplete(label, value).then(() => {
            // The name and the note do not wait for SAVE. Chained rather than
            // called straight after, because `editInputComplete` is async and
            // the write has to see the value it applied.
            if (AUTOSAVED_LABELS.includes(label)) saveMetadata();
        });
        bumpKey();
    };

    /**
     * Apply anything typed but not committed.
     *
     * Awaited rather than fired and forgotten: `editInputComplete` is async, and
     * the callers of this are about to read the recipe.
     */
    async function flushDrafts() {
        if (drafts.current.size === 0) return;
        const pending = Array.from(drafts.current.entries());
        drafts.current.clear();
        for (const [label, value] of pending) {
            await editInputComplete(label, value);
            if (AUTOSAVED_LABELS.includes(label)) saveMetadata();
        }
        bumpKey();
    }

    /**
     * Answer a revert by forgetting what was being typed against the old recipe.
     *
     * A revert is the one action that swaps the `Recipe` instance out from under
     * the rows (every source runs through `keepSettingsAndSave`, the hook's only
     * `setRecipe`). An unblurred keystroke used to evaporate when the row
     * remounted on its new value, so a revert was safe; holding the draft in a
     * ref made it outlive the recipe it was typed against, and the next flush
     * would write it back over the restored values. Dropping the drafts here is
     * what keeps the revert honest.
     */
    function onRecipeReplaced() {
        drafts.current.clear();
        bumpKey();
    }

    function leaveOnce(run: () => void) {
        // This suppresses exactly the beforeRemove emitted by the exit action
        // below. If the navigator keeps this screen alive, resetting here keeps
        // later backs guarded.
        leaving.current = true;
        try {
            run();
        } finally {
            leaving.current = false;
        }
    }

    function replayHeldExit() {
        const exit = heldExit.current;
        heldExit.current = null;
        exit?.();
    }

    async function duplicateRecipe() {
        if (refuseUnchecked()) return;
        await flushDrafts();
        // The recipe in hand, not its stored row. A recipe read from a card or
        // imported from a link has no row yet, so duplicating one used to
        // create nothing and navigate back as though it had; for a saved one it
        // copied the last save and dropped every unsaved edit.
        try {
            recipeDatabase.duplicateRecipe(recipe!);
        } catch {
            // The store throwing is the only way this fails, and swallowing it
            // would navigate back as though a copy had been made.
            notify({tone: "error", message: "Could not duplicate the recipe."});
            return;
        }
        leaveOnce(() => navigation.goBack());
    }

    async function onBrewPress() {
        const currentRecipe = recipe;
        if (!currentRecipe) return;
        await flushDrafts();
        // Only asked of a recipe that is already in the library. One that is
        // not has nothing to overwrite, so there is no question to put: see
        // `brewWith`, which saves it on the way out as BREW always has.
        if (hasPendingEdits() && recipeDatabase.getRecipe(currentRecipe.uuid)) {
            heldExit.current = () => brewWith(currentRecipe);
            setLeavePrompt({intent: "brew", inLibrary: true});
            return;
        }
        brewWith(currentRecipe);
    }

    async function onQuickEditOpen() {
        await flushDrafts();
        setQuickEditAdjustments({});
        setQuickEditOpen(true);
    }

    async function onQuickEditBrewPress() {
        const currentRecipe = recipe;
        if (!currentRecipe) return;
        const adjustments = quickEditAdjustments;
        await flushDrafts();
        if (quickEditProblems(currentRecipe, adjustments, temperatureUnit).length > 0) return;
        const edited = applyQuickEdit(currentRecipe, adjustments);
        if (hasPendingEdits() && recipeDatabase.getRecipe(currentRecipe.uuid)) {
            heldExit.current = () => brewWith(edited, adjustments);
            setQuickEditOpen(false);
            setQuickEditAdjustments({});
            setLeavePrompt({intent: "brew", inLibrary: true});
            return;
        }
        setQuickEditOpen(false);
        setQuickEditAdjustments({});
        brewWith(edited, adjustments);
    }

    function brewWith(brewing: Recipe, adjustments?: QuickEditAdjustments) {
        // A brew record points back at its recipe by uuid, and the record
        // screen draws its stage ladder from that row. So a recipe with no row
        // is saved on the way to the machine -- a first save overwrites
        // nothing, and BREW has always done it. What changed is only that a
        // recipe which *does* have a row is no longer saved over without being
        // asked.
        if (!recipeDatabase.getRecipe(brewing.uuid)) persistRecipe();
        const params = adjustments === undefined
            ? {recipeJSON: JSON.stringify(brewing)}
            : {
                recipeJSON:            JSON.stringify(brewing),
                quickEditAdjustments: JSON.stringify(adjustments)
            };
        router.push({
            pathname: "/brew",
            params: {...params, ...bagManager.paramsFor(brewing)}
        });
    }

    async function onSharePress() {
        if (refuseUnchecked()) return;
        const currentRecipe = recipe;
        if (!currentRecipe) return;
        // The same reason Refresh flushes first: a just-typed value has to be
        // committed or the link is minted from the previous one.
        await flushDrafts();
        // Ask first whether this recipe can be shared at all, because the
        // persist below is not free: saving a new recipe inserts it into the
        // library and assigns it an accent. Pressing Share on a half-finished
        // recipe must not quietly add it to the library on the way to being
        // refused. `share` performs the same check and owns the message, so
        // this call mints nothing, persists nothing, and only reports.
        if (shareBlockReason(currentRecipe) !== null) {
            await shareRecipe(currentRecipe);
            return;
        }
        // Persist *before* minting, not only after. Saving assigns an accent
        // index to a recipe that does not have one yet, and the accent is part
        // of the payload — so snapshotting first would store a snapshot the
        // recipe no longer matches, and the next press would mint a second
        // permanent copy of the same recipe.
        persistRecipe();
        const url = await shareRecipe(currentRecipe);
        if (!url) {
            return;
        }
        // And again, to keep the ids the mint returned.
        persistRecipe();
        try {
            await Share.share({message: url});
        } catch {
            // The user dismissing the system sheet throws on some platforms.
            // Nothing failed; there is nothing to say.
        }
    }

    /**
     * WRITE. With a machine remembered the recipe can go to an Easy Mode slot
     * as well as a card, so it asks which; with none, a card is the only place
     * it can go and WRITE goes straight there, as it always has.
     */
    async function onWritePress() {
        if (!cards) {
            // Easy Mode is the only place left, so there is nothing to ask.
            await openInEasyMode(easyModeOneTapWrite);
            return;
        }
        if (rememberedMachine !== "") {
            setWriteChooserOpen(true);
            return;
        }
        await writeToCard();
    }

    async function writeToCard() {
        const currentRecipe = recipe;
        if (!currentRecipe) return;
        await flushDrafts();
        if (currentRecipe.bypassEnabled) {
            setBypassWriteOpen(true);
            return;
        }
        await writeCard(currentRecipe);
    }

    function cancelBypassWrite() {
        setBypassWriteOpen(false);
    }

    async function confirmBypassWrite() {
        setBypassWriteOpen(false);
        await writeCard(recipe);
    }

    /**
     * Put the open recipe in an Easy Mode slot, through the library.
     *
     * A slot links to its recipe by uuid. A recipe opened from a catalogue, a
     * roaster or a link is not saved yet, so it is saved first (or matched to
     * the library's identical copy of the same link) and the slot keeps the
     * library's uuid. Assigned unsaved, the slot later read REMOVED FROM
     * LIBRARY.
     */
    async function openInEasyMode(place = false) {
        if (refuseUnchecked()) return;
        await flushDrafts();
        if (!recipe || rememberedMachine === "") return;
        const problem = slotRecipeProblem(recipe);
        if (problem !== null) {
            notify({tone: "error", message: problem});
            return;
        }
        let target: Recipe = recipe;
        try {
            if (recipeDatabase.getRecipe(recipe.uuid) === null) {
                const linked = libraryRecipeForSlot(
                    recipe, recipeDatabase.retrieveAllRecipes() ?? [], () => persistRecipe(),
                    hasPendingEdits()
                );
                target = linked.recipe;
                if (linked.saved) notify({tone: "success", message: "Saved to your library."});
            }
        } catch {
            notify({tone: "error", message: "Could not save the recipe."});
            return;
        }
        openEasyModeRecipe(target, rememberedMachine, {place, pane});
    }

    async function deleteRecipe() {
        await flushDrafts();
        try {
            recipeDatabase.deleteRecipe(recipe!.uuid);
        } catch {
            notify({tone: "error", message: "Could not delete the recipe."});
            return;
        }
        leaveOnce(() => navigation.goBack());
    }

    // Anything that sits over the screen -- the NFC ceremony or any open sheet
    // -- must also hide the screen from TalkBack, which an absolutely
    // positioned overlay only covers visually. This is the Android half of what
    // `accessibilityViewIsModal` does on iOS.
    const screenCovered = showNfcOverlay || overflowOpen || deleteOpen || revertOpen || helpOpen
        || bypassWriteOpen || writeChooserOpen || renameOpen || beanProfileOpen || leavePrompt !== null
        || ratingNoteOpen || machinePicker.open || bagManager.covered;
    // The quick edit panel covers the deck but not the action bar, which holds
    // the BREW it adjusts. So it hides the deck rather than the screen.
    const deckCovered = screenCovered || quickEditOpen;

    const machineKnown = rememberedMachine !== "";
    const canOfferWrite = cards || machineKnown;
    const writeLabel = !cards ? "Write to Easy Mode"
        : machineKnown ? "Write to Easy Mode or card" : "Write card";
    // The bottom bar's actions, with its rules about which are offered and
    // which are refused.
    const railActions: RailAction[] = [
        {key: "save", icon: "success", label: "Save", primary: true, disabled: !canSave || unchecked,
            onPress: () => void onSavePress()},
        // Offered with no machine saved too, unlike on the bar, which has no
        // room for it: the brew screen finds and saves one.
        {key: "brew", icon: "brew", label: "Brew", disabled: !canBrewNow,
            accessibilityLabel: machinePicker.available ? `Brew on ${machinePicker.label}` : "Brew",
            onPress: () => void (quickEditOpen ? onQuickEditBrewPress() : onBrewPress())},
        {key: "tune", icon: "settings", label: "Tune", expanded: quickEditOpen,
            accessibilityLabel: quickEditOpen ? "Close quick edit" : "Quick edit brew",
            onPress: () => void (quickEditOpen ? closeQuickEdit() : onQuickEditOpen())},
        ...(canOfferWrite ? [{
            key: "write", icon: "write" as const, label: "Write", disabled: !canChooseWrite,
            accessibilityLabel: writeLabel, onPress: () => void onWritePress()
        }] : []),
        // What More holds, where the rail is tall enough for it.
        {key: "share", icon: "share", label: "Share", extra: true,
            onPress: () => void onSharePress()},
        {key: "history", icon: "history", label: "History", extra: true,
            accessibilityLabel: "Brew history",
            onPress: () => router.push(`/brewHistory?recipeUuid=${recipe.uuid}`)},
        {key: "star", icon: "favourite", label: recipe.favourite ? "Starred" : "Star", extra: true,
            accessibilityLabel: recipe.favourite ? "Remove star from recipe" : "Star recipe",
            onPress: toggleFavourite},
        {key: "duplicate", icon: "duplicate", label: "Duplicate", extra: true,
            onPress: () => void duplicateRecipe()},
        ...(cards && machineKnown ? [{
            key: "easy-mode", icon: "list" as const, label: "Easy Mode", extra: true,
            accessibilityLabel: "Assign to Easy Mode", onPress: () => void openInEasyMode()
        }] : []),
        ...(recipe.xid.trim().length > 0 ? [{
            key: "refresh", icon: "refresh" as const, label: "Refresh", extra: true,
            accessibilityLabel: "Refresh name from xBloom", onPress: () => void refreshName()
        }] : []),
        {key: "revert", icon: "revert", label: "Revert", extra: true,
            onPress: () => setRevertOpen(true)},
        {key: "hints", icon: "info", label: "Hints", extra: true, expanded: showHint,
            accessibilityLabel: showHint ? "Hide hints" : "Show hints",
            onPress: () => setShowHint(!showHint)},
        {key: "delete", icon: "delete", label: "Delete", extra: true, danger: true,
            accessibilityLabel: "Delete recipe", onPress: () => setDeleteOpen(true)}
    ];

    const profileCard = (height?: number) => (
        <StageProfileCard pours={recipe.pours} target={balance.target}
                          accent={accent} selected={openStage}
                          bypassVolume={recipe.bypassEnabled ? recipe.bypassVolume : 0}
                          collapsed={collapsed && !sideBySide && height === undefined}
                          paneWidth={paneWidth} height={height}
                          onSelect={selectStage}
                          onHeight={(laid) => {
                              profileHeight.current = laid;
                          }}/>
    );

    // One element, drawn under the brew settings or beside them.
    const stagesDeck = (
        <StagesDeck recipe={recipe} balance={balance} accent={accent}
                    isTea={recipe.isTea()} openStage={openStage}
                    setOpenStage={setOpenStage} editStage={editStage}
                    onStageLayout={(index, y) => {
                        stageOffsets.current[index] = y;
                    }}
                    onBypassLayout={(y) => {
                        bypassOffset.current = y;
                    }}
                    setBypassEnabled={setBypassEnabled}
                    editBypass={editBypass} bypassDoseNotice={bypassDoseNotice}
                    showHint={showHint}
                    addPour={addPour} deletePour={deletePour}
                    autoAdjustPourVolumes={autoAdjustPourVolumes}
                    temperatureUnit={temperatureUnit}
                    maxStages={maxStagesFromLastCard(lastCardRead)}/>
    );

    const aboutDeck = (
        <AboutDeck recipe={recipe} accent={accent}
                   bagManagement={<BagAbout manager={bagManager} recipe={recipe}/>}
                   showAvatar={showRecipeAvatars} brews={brewSummary}
                   beanProfile={beanProfile}
                   onRate={(rating) => {
                       rate(rating);
                       refreshBeanProfile();
                   }}
                   onShowBeanProfile={() => setBeanProfileOpen(true)}
                   knownTags={knownTags}
                   onTags={editTags}
                   showHint={showHint} dispatch={dispatch}
                   xidLookupFailed={xidLookupFailed}
                   externalEpoch={externalEpoch + movedDrafts}
                   onXidFocusChange={setXidFocused}
                   onDraft={(label, value) => drafts.current.set(label, value)}
                   onInputErrorChange={setInputError}/>
    );

    async function refreshName() {
        // Refresh fetches against the recipe ID, so a just-typed ID has to be
        // committed first or it fetches the previous one.
        await flushDrafts();
        await handleReloadTitlePress();
    }

    async function onBackPress() {
        await flushDrafts();
        navigation.goBack();
    }

    async function onSavePress() {
        await flushDrafts();
        // `saveRecipe` navigates away on success, so a store failure has to be
        // caught here rather than left to reject unhandled behind a
        // `() => void` prop.
        try {
            await saveRecipe();
        } catch {
            notify({tone: "error", message: "Could not save the recipe."});
        }
    }

    return (
        <>
            {/* The NFC ceremony is a modal moment, and an absolutely positioned
                overlay only covers the screen visually. While it -- or any
                sheet -- is up this subtree hides its own descendants from the
                screen reader, so TalkBack cannot reach and fire the controls
                behind it — the Android half of what `accessibilityViewIsModal`
                does on iOS. */}
            <YStack {...STABLE_HOST} testID="editor-content" flex={1} backgroundColor={palette.base}
                    accessibilityElementsHidden={screenCovered}
                    importantForAccessibility={screenCovered ? "no-hide-descendants" : "auto"}>
            <YStack {...STABLE_HOST} testID="editor-deck" flex={1}
                    paddingLeft={sideInsets.left}
                    paddingRight={sideInsets.right + (wide === null ? 0 : RAIL_WIDTH)}
                    accessibilityElementsHidden={deckCovered}
                    importantForAccessibility={deckCovered ? "no-hide-descendants" : "auto"}>
            {/* Outside the scroll view, so it is the screen's header rather
                than its first row. It collapses itself on scroll instead of
                scrolling away: it stays mounted and animates its height,
                because a subtree that has left layout cannot animate away and
                the list under it would snap up in one frame. The two-threshold
                hysteresis in `useCollapsibleHeader` keeps it from strobing when
                the list rests near the threshold. */}
            <YStack {...STABLE_HOST} onLayout={(event) => setHeroHeight(event.nativeEvent.layout.height)}>
            <RecipeHero name={recipe.displayName()} named={recipe.hasName()}
                        xid={recipe.xid} accent={accent}
                        // Height is what a wide screen is short of.
                        collapsed={(collapsed && fold === null) || wide !== null}
                        beverage={recipe.isTea() ? "TEA" : "COFFEE"} pours={recipe.pours}
                        // Beside a rail these three stand on it.
                        onBack={wide === null ? () => void onBackPress() : undefined}
                        onMore={!railed ? () => setOverflowOpen(true) : undefined}
                        onHelp={wide === null ? () => setHelpOpen(true) : undefined}
                        onRename={() => setRenameOpen(true)}/>

            {machinePicker.available && (
                <MachineChip label={machinePicker.label} colour={machinePicker.colour.ink}
                             onPress={machinePicker.show}/>
            )}
            </YStack>

            <LowerPanel fold={fold}/>
            {fold !== null && heroHeight > 0 && (
                <YStack testID="editor-upper-half" height={fold.bottom - heroHeight}
                        paddingHorizontal={16}>
                    {profileCard(fold.top - heroHeight - UPPER_CARD_CHROME)}
                </YStack>
            )}

            {/* `stickyHeaderIndices` only sticks *direct* children, and it
                counts slots — so every slot below is always occupied, by an
                empty `YStack` when it has nothing to show. A conditional that
                renders `false` would be dropped from the array and shift the
                index onto the wrong child. Index 2 is the stage profile; on the
                brew deck nothing sticks. */}
            {/* React Native's own scroll view, not Tamagui's. Nothing here
                needs a style prop it would add, and `delaysContentTouches` --
                which the deck of tap-to-open tiles depends on -- is not in
                Tamagui's prop types. */}
            {/* Always in this row, alone or beside the stages, so unfolding
                never remounts a field somebody is typing in. */}
            <XStack flex={1}>
            <YStack flex={everyDeck ? 2 : 1}>
            {/* Over the settings and the stages, which it draws both of. */}
            {everyDeck && (
                <YStack testID="editor-profile-span" paddingHorizontal={16}>
                    {profileCard(Math.min(SPAN_CARD_MAX,
                        Math.max(SPAN_CARD_MIN, windowHeight - AROUND_SPAN_CARD)))}
                </YStack>
            )}
            <XStack flex={1}>
            <ScrollView testID="editor-scroll" ref={scrollRef}
                        style={{flex: 1, marginRight: fold === null || sideBySide ? 0 : RAIL_WIDTH}}
                        contentContainerStyle={{
                            padding:       16,
                            ...(fold === null && !everyDeck ? {} : {paddingTop: 0}),
                            // Measured, not guessed: the bar's height depends on
                            // the OS text size and on the home indicator, and a
                            // fixed 120 was both too much on some phones and
                            // too little on others.
                            paddingBottom: actionBarHeight + 16
                        }}
                        stickyHeaderIndices={deck === "stages" && !sideBySide && fold === null ? [2] : undefined}
                        // iOS grows the scroll view's own bottom inset by the
                        // keyboard's height so a focused field low on the screen
                        // — the Recipe ID and Name rows, which moved to the
                        // about deck but are still the screen's only text
                        // fields — scrolls clear of the software keyboard
                        // instead of hiding behind it. It adds to the inset, so
                        // the measured `paddingBottom` above still holds; and it
                        // only ever touches the bottom inset, so the sticky
                        // profile header on the stages deck is untouched. Android
                        // resizes the window under Expo's default
                        // `softwareKeyboardLayoutMode: "resize"`, so the same
                        // field is pushed up there without an extra setting.
                        automaticallyAdjustKeyboardInsets
                        // A tap on WRITE/SAVE while the keyboard is up commits
                        // the field and fires the button, rather than being
                        // eaten by the keyboard-dismiss.
                        keyboardShouldPersistTaps="handled"
                        onScroll={onScroll} scrollEventThrottle={16}>
                {/* One child, always: `stickyHeaderIndices` counts them. */}
                <YStack>
                    {conversionReview !== null && (
                        <ConversionReviewCard checks={conversionReview}
                                         onChecked={() => setConversionReview(null)}/>
                    )}
                    {recipe.isTea() && <TeaBanner accent={accent}/>}
                </YStack>

                <YStack>
                    {!everyDeck && (
                        <DeckSwitch deck={deck} stageCount={recipe.pours.length}
                                    accent={accent} onChange={setDeck}
                                    combined={combined}/>
                    )}
                </YStack>

                {/* Above the decks rather than on one of them, because a
                    recipe can be out of range in a stage's temperature and in
                    its dose at the same time, and the two live on different
                    decks. It is drawn wherever the user is standing.

                    The sum is deliberately not in this list: the stages deck
                    draws it with an AUTO FIX beside it, and a second, louder
                    copy with no button would be the less actionable one.

                    Not a gate. SAVE stays live, the way it does for every
                    other invalid recipe -- an unbalanced recipe is still a
                    recipe, and keeping one to fix later is intended. */}
                {rangeProblems.length > 0 && (
                    <XStack testID="range-problems" alignItems="flex-start" gap="$2.5"
                            marginTop="$2.5" padding="$3" borderRadius="$4"
                            backgroundColor={palette.raised}
                            borderLeftWidth={2} borderLeftColor={palette.danger}>
                        <YStack flex={1} gap={4}>
                            <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.6}
                                           color={palette.danger}>
                                {rangeProblems.length === 1
                                    ? "THE MACHINE WOULD REFUSE THIS"
                                    : `${rangeProblems.length} VALUES THE MACHINE WOULD REFUSE`}
                            </DotMatrixText>
                            {rangeProblems.map((problem) => (
                                <Text key={problem} fontSize={12} lineHeight={16}
                                      color={palette.dim}>
                                    {problem}
                                </Text>
                            ))}
                        </YStack>
                    </XStack>
                )}

                {fold === null && !everyDeck && (deck === "stages" || sideBySide) ? (
                    profileCard()
                ) : <YStack/>}

                {/* No `key` on the deck: the model is mutated in place, so
                    `recipe` keeps its identity across an edit and a remount
                    would drop the hold-to-repeat timer inside a `Stepper`. The
                    redraw rides on the `key` counter threaded through the hook
                    instead. (An earlier key on the ScrollView sent the user
                    back to the top of the screen on every nudge.) */}
                {/* The bottom bar holds this when there is one. */}
                {railed && (everyDeck || deck !== "about") && <BagChoice manager={bagManager}/>}

                {deck === "brew" || sideBySide ? (
                    <BrewDeck recipe={recipe} accent={accent} balanceTarget={balance.target}
                              showHint={showHint} bypassDoseNotice={bypassDoseNotice}
                              dispatch={dispatch}
                              coarsenGrindToMinimum={coarsenGrindToMinimum}
                              setOverflowProtection={setOverflowProtection}/>
                ) : deck === "about" ? (
                    aboutDeck
                ) : (
                    <View onLayout={(event) => {
                        deckOffset.current = event.nativeEvent.layout.y;
                    }}>
                    {stagesDeck}
                    </View>
                )}
            </ScrollView>
            {sideBySide && (
                <ScrollView testID="editor-stages-scroll" ref={stagesRef}
                            style={{flex: 1, marginRight: fold === null ? 0 : RAIL_WIDTH}}
                            keyboardShouldPersistTaps="handled"
                            // Level with the settings beside it.
                            contentContainerStyle={{padding: 16, paddingTop: everyDeck ? 2 : 6}}>
                    {stagesDeck}
                </ScrollView>
            )}
            </XStack>
            </YStack>
            {everyDeck && (
                <ScrollView testID="editor-about-scroll" style={{flex: 1}}
                            automaticallyAdjustKeyboardInsets
                            keyboardShouldPersistTaps="handled"
                            contentContainerStyle={{padding: 16, paddingTop: 0}}>
                    {aboutDeck}
                </ScrollView>
            )}
            </XStack>
            </YStack>

            {!railed ? (
            <ActionBar accent={accent} canWrite={canChooseWrite} canSave={canSave && !unchecked}
                       bagChoice={<BagChoice manager={bagManager}/>}
                       canBrewAtAll={rememberedMachine !== ""}
                       canBrew={canBrewNow}
                       machine={machinePicker.available ? machinePicker.label : undefined}
                       quickEditOpen={quickEditOpen}
                       onBrew={quickEditOpen ? onQuickEditBrewPress : onBrewPress}
                       onQuickEdit={quickEditOpen ? closeQuickEdit : onQuickEditOpen}
                       onWrite={canOfferWrite ? onWritePress : undefined}
                       writeLabel={writeLabel}
                       onSave={onSavePress}
                       onHeight={setActionBarHeight}/>
            ) : (
                <ActionRail testID="editor-rail" accent={accent} insetRight={sideInsets.right}
                            top={fold?.bottom} raised={fold?.bent === false}
                            actions={railActions}
                            more={{key: "more", icon: "overflow", label: "More",
                                accessibilityLabel: "More", onPress: () => setOverflowOpen(true)}}
                            {...(wide === null ? {} : {
                                header: <RailKey icon="back" label="Back"
                                                 onPress={() => void onBackPress()}/>,
                                footer: <RailKey icon="help" label="Help"
                                                 onPress={() => setHelpOpen(true)}/>
                            })}/>
            )}
            {accentOverRail && (
                <View testID="editor-status-strip" pointerEvents="none" style={{
                    position: "absolute", top: 0, right: 0, height: topInset,
                    width: sideInsets.right + RAIL_WIDTH,
                    backgroundColor: appearance.recipe(accent).fill
                }}/>
            )}

            </YStack>

            <BagManagementSheets manager={bagManager} recipe={recipe}/>

            <QuickEditLayer open={quickEditOpen && !bagManager.covered}
                            recipe={recipe}
                            adjustments={quickEditAdjustments}
                            accent={accent}
                            temperatureUnit={temperatureUnit}
                            actionBarHeight={actionBarHeight}
                            sides={{
                                left:  sideInsets.left,
                                right: sideInsets.right + (railed ? RAIL_WIDTH : 0)
                            }}
                            top={fold?.bottom ?? 0}
                            layout={wide !== null ? "beside" : fold !== null ? "half" : "bar"}
                            onChange={setQuickEditAdjustments}
                            onClose={closeQuickEdit}/>

            <RecipeOverflowSheet open={overflowOpen} canRefreshName={recipe.xid.trim().length > 0}
                                 recipeUuid={recipe.uuid}
                                 onOpenChange={setOverflowOpen}
                                 showHints={showHint} onShowHintsChange={setShowHint}
                                 onShare={onSharePress}
                                 onDuplicate={duplicateRecipe}
                                 onEasyMode={rememberedMachine !== "" ? () => void openInEasyMode() : undefined}
                                 onRefreshName={refreshName}
                                 onRevert={() => setRevertOpen(true)}
                                 onToggleFavourite={toggleFavourite}
                                 favourite={recipe.favourite}
                                 onDelete={deleteRecipe}/>

            <DeleteRecipeSheet open={deleteOpen} name={recipe.displayName()}
                               onOpenChange={setDeleteOpen} onDelete={() => void deleteRecipe()}/>

            <RevertSheet open={revertOpen} sources={revertSources}
                         onOpenChange={setRevertOpen} onReverted={onRecipeReplaced}/>

            <HelpSheet open={helpOpen} onOpenChange={setHelpOpen}/>

            <BeanProfileSheet open={beanProfileOpen}
                              onOpenChange={setBeanProfileOpen}
                              profile={beanProfile}
                              accent={accent}/>

            {/* The recipe's own name and, apart from it, the pod name it
                borrows while that is empty. The sheet opens on whichever is on
                screen and hands the pod name back as an empty name when it is
                saved unchanged, so looking at the name never stops a recipe
                following its pod. Only the pod name is offered: a recipe
                titled by its Recipe ID or a placeholder opens empty, as it
                always did. Committed through the same dispatch the Name row
                uses, so a rename from the header and a rename from ABOUT are
                one code path. */}
            <RenameSheet open={renameOpen} onOpenChange={setRenameOpen}
                         name={recipe.name}
                         borrowedName={recipe.xbloomName}
                         onRename={(next) => dispatch(RECIPE_LABELS.TITLE, next)}/>

            <MachinePickerSheet open={machinePicker.open}
                                onOpenChange={machinePicker.setOpen}
                                machines={machinePicker.machines}
                                activeId={machinePicker.activeId}
                                connected={machinePicker.connected}
                                survey={machinePicker.survey}
                                onRescan={machinePicker.rescan}
                                blocker={machinePicker.blocker}
                                onChoose={machinePicker.choose}/>

            <WriteChooserSheet open={writeChooserOpen} onOpenChange={setWriteChooserOpen}
                               easyModeProblem={inputError ? "Finish editing the recipe first." : easyModeProblem}
                               cardProblem={inputError ? "Finish editing the recipe first." : writeProblems.join(" ") || null}
                               oneTapEasyMode={easyModeOneTapWrite}
                               onEasyMode={() => void openInEasyMode(easyModeOneTapWrite)}
                               onCard={() => void writeToCard()}/>

            <BypassWriteSheet open={bypassWriteOpen}
                              recipe={recipe}
                              onCancel={cancelBypassWrite}
                              onConfirm={confirmBypassWrite}/>

            <LeaveEditorSheet open={leavePrompt !== null}
                              intent={leavePrompt?.intent ?? "leave"}
                              inLibrary={leavePrompt?.inLibrary ?? true}
                              onSave={() => {
                                  if (refuseUnchecked()) {
                                      setLeavePrompt(null);
                                      heldExit.current = null;
                                      return;
                                  }
                                  try {
                                      persistRecipe();
                                  } catch {
                                      notify({
                                          tone:    "error",
                                          message: "Could not save the recipe."
                                      });
                                      return;
                                  }
                                  setLeavePrompt(null);
                                  replayHeldExit();
                              }}
                              onDiscard={() => {
                                  setLeavePrompt(null);
                                  replayHeldExit();
                              }}
                              onCancel={() => {
                                  setLeavePrompt(null);
                                  heldExit.current = null;
                              }}/>

            <NfcOverlay visible={showNfcOverlay} mode="write" progress={writeProgress}
                        unavailable={nfcUnavailable} onCancel={onNFCDialogClose}/>

        </>
    );
}
