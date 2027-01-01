import * as Clipboard from "expo-clipboard";
import {useScreenRouter} from "@/hooks/useScreenRouter";
import React, {useEffect, useState} from "react";
import {KeyboardAvoidingView, PixelRatio, Platform, Pressable, ScrollView, StyleSheet,
        useWindowDimensions, View}
    from "react-native";
import ViewShot from "react-native-view-shot";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {Text, XStack, YStack} from "tamagui";

import BrewFigures from "@/components/BrewFigures";
import BrewJudgement from "@/components/BrewJudgement";
import BrewNowCard from "@/components/BrewNowCard";
import BrewRecipeContext from "@/components/BrewRecipeContext";
import BrewStageLadder, {RUNG_DETAIL_GAP, RUNG_DETAIL_TEXT} from "@/components/BrewStageLadder";
import TeaStageLadder from "@/components/TeaStageLadder";
import TeaStageDetail from "@/components/TeaStageDetail";
import BrewSummary from "@/components/BrewSummary";
import BrewWakeLock from "@/components/BrewWakeLock";
import ScrollFade from "@/components/ScrollFade";
import ExportButton from "@/components/ExportButton";
import BrewTrace from "@/components/BrewTrace";
import {AppearanceScope, useAppearance} from "@/hooks/useAppearance";
import DotIcon from "@/components/DotIcon";
import OverflowStatus from "@/components/OverflowStatus";
import DotMatrixText from "@/components/DotMatrixText";
import LowerPanel from "@/components/LowerPanel";
import HeaderChip from "@/components/HeaderChip";
import WidenKey from "@/components/WidenKey";
import MachineDot from "@/components/MachineDot";
import MachineTag from "@/components/MachineTag";
import {useMachineTag} from "@/hooks/useMachineTag";
import {notify} from "@/components/XbrwToast";
import {parseBagRunRequest} from "@/library/bagRun";
import {BLOCKED_HEADLINE, FINISHED_UNSEEN_ACTION, BLOCKED_WATER_HEADLINE, blockedWaterCopy,
        ENDED_ON_MACHINE_NOTE, FAILURE_COPY,
        FIRST_BREW_REMINDER, HANDOFF_BREW_NOT_SAVED, NO_RETRY, PAUSABLE,
        OVERFLOW_PAUSED_HEADLINE, PHASE_COPY,
        PRO_MODE_PROMPT, RATING_CAN_WAIT, REJOINED_HEADLINE, STILL_BREWING_COPY,
        STILL_BREWING_HEADLINE} from "@/constants/brewCopy";
import {mix} from "@/constants/colors";
import {useBrewExport, type BrewExportSource} from "@/hooks/useBrewExport";
import {sharedBrewDatabase, useBrewJudgement, type HistoryStore, type JudgementStore}
    from "@/hooks/useBrewHistory";
import {savedMachineLink, useMachine} from "@/hooks/useMachine";
import {useSetting} from "@/hooks/useSetting";
import useScrollFade from "@/hooks/useScrollFade";
import {useBrewHandoff, type HandoffStore} from "@/hooks/useBrewHandoff";
import BeanNameSheet from "@/components/BeanNameSheet";
import {copyConnectionReport} from "@/components/copyConnectionReport";
import {useTraceAnimation} from "@/hooks/useTraceAnimation";
import {useLiveBrew} from "@/hooks/useLiveBrew";
import {resolveAccent} from "@/library/accent";
import {overflowFor} from "@/library/brew/overflowConfig";
import type {OverflowSnapshot} from "@/library/brew/OverflowController";
import {allocateBands, columnBands, TRACE_FLOOR} from "@/library/brew/bands";
import {STAGE_RUNG_TEXT} from "@/library/brew/stageLadderGeometry";
import {dotoRowHeight} from "@/library/dotoMetrics";
import {finalOutcome} from "@/library/brew/BrewRecord";
import {brewFigureAdjustments} from "@/library/brew/brewFigures";
import {dialNote} from "@/library/brew/dialAfterBrew";
import type {BrewRecipeInputs} from "@/library/brew/figureGeometry";
import {
    drawdownFigures,
    flowNow,
    flowTail,
    retrospectiveFlowSeries
} from "@/library/brew/flowRate";
import {canFinishUnseen} from "@/library/brew/finishedUnseen";
import {canHandOff, HANDOFF_TARGETS} from "@/library/brew/handoff/targets";
import {handoffNeedsName} from "@/library/brew/handoff/backfill";
import {beanNameFromRecipe} from "@/library/brew/handoff/beanName";
import {liveDrawdown} from "@/library/brew/liveDrawdown";
import {buildTeaCycleViews} from "@/library/brew/teaCycle";
import {pauseSeconds, pausedBeforeDrawdownSeconds, plannedSeconds, pourEndDelaySeconds} from "@/library/brew/brewShape";
import {pausedWithin} from "@/library/brew/pauseIntervals";
import {isActiveBrewPhase} from "@/library/machine/Machine";
import {
    quickEditBounds,
    quickEditRecordAdjustments,
    type QuickEditAdjustments,
    type QuickEditRecordAdjustments
} from "@/library/quickEdit";
import Recipe from "@/library/Recipe";
import RecipeDatabase from "@/library/RecipeDatabase";
import {SCREEN_PADDING} from "@/constants/layout";
import {useCameraCorner} from "@/hooks/useCameraCorner";
import {useTitleBar} from "@/hooks/useTitleBar";
import {useWideLayout} from "@/hooks/useWideLayout";
import {usePane} from "@/hooks/usePane";
import {useScreenSize} from "@/hooks/useScreenSize";
import {useRouteParams} from "@/hooks/useRouteParams";
import {ladderPane, type Box} from "@/library/wideLayout";
import {STABLE_HOST} from "@/constants/views";

const WORKING = new Set(["idle", "waking", "sending"]);
export const BREW_BAND_GAP = 13;
/** Half a minute of rate in two dozen buckets. See FlowSparkline. */
const FLOW_TAIL_SECONDS = 30;
const FLOW_TAIL_BUCKETS = 24;
const QUICK_EDIT_KEYS = ["dose", "ratio", "grind", "tempOffset"] as const;

/** Where an export sources its record: this run's own row in the store. */
type ExportStore = Pick<HistoryStore, "all" | "samples">
    & Partial<JudgementStore>
    & Partial<HandoffStore>;

/**
 * The brew this screen watched, read from the store on press (not on render).
 *
 * By id, never "the newest row". When this run's row is missing, because the
 * write failed or the brew was deleted since, the newest row is an older brew,
 * and sending that puts a duplicate with an old date in Beanconqueror (#325).
 */
function storedBrew(store: ExportStore, id: string | undefined): BrewExportSource | null {
    if (id === undefined) return null;
    const found = store.all().find((brew) => brew.id === id);
    if (found === undefined) return null;
    return {record: found, samples: store.samples(found.id)};
}

function parseQuickEditParam(value: string | undefined): QuickEditAdjustments | undefined {
    if (value === undefined) return undefined;
    let parsed: unknown;
    try {
        parsed = JSON.parse(value);
    } catch {
        return undefined;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        return undefined;
    }
    if (Object.keys(parsed).some((key) => !QUICK_EDIT_KEYS.includes(
        key as (typeof QUICK_EDIT_KEYS)[number]
    ))) {
        return undefined;
    }
    const source = parsed as Record<keyof QuickEditAdjustments, unknown>;
    const adjustments: QuickEditAdjustments = {};
    for (const key of QUICK_EDIT_KEYS) {
        const entry = source[key];
        if (entry === undefined) continue;
        // Whole numbers, but for the half points a ratio can carry (1:14.5).
        const fine = key === "ratio" && typeof entry === "number" ? entry * 2 : entry;
        if (typeof entry !== "number" || !Number.isFinite(entry) || !Number.isInteger(fine)) {
            return undefined;
        }
        adjustments[key] = entry;
    }
    return Object.values(adjustments).some((entry) => entry !== undefined)
        ? adjustments
        : undefined;
}

function quickEditAdjustmentsInBounds(
    saved: Recipe,
    adjustments: QuickEditAdjustments
): boolean {
    const bounds = quickEditBounds(saved);
    if (
        adjustments.dose !== undefined
        && (adjustments.dose < bounds.dose.min || adjustments.dose > bounds.dose.max)
    ) {
        return false;
    }
    if (
        adjustments.ratio !== undefined
        && (
            bounds.ratio === null
            || adjustments.ratio < bounds.ratio.min
            || adjustments.ratio > bounds.ratio.max
        )
    ) {
        return false;
    }
    if (
        adjustments.grind !== undefined
        && (
            bounds.grind === null
            || adjustments.grind < bounds.grind.min
            || adjustments.grind > bounds.grind.off
        )
    ) {
        return false;
    }
    if (
        adjustments.tempOffset !== undefined
        && (
            adjustments.tempOffset < bounds.tempOffset.min
            || adjustments.tempOffset > bounds.tempOffset.max
        )
    ) {
        return false;
    }
    return true;
}

function quickEditRecordFromRoute(
    recipe: Recipe,
    value: string | undefined
): QuickEditRecordAdjustments | undefined {
    // The brew itself is the route's recipeJSON. These adjustments only
    // decorate the history record, so losing the badge must never cost a brew.
    const adjustments = parseQuickEditParam(value);
    if (adjustments === undefined) return undefined;
    let saved: Recipe | null;
    try {
        saved = new RecipeDatabase().getRecipe(recipe.uuid);
    } catch (error) {
        console.warn("Brew: could not derive quick edit record metadata", error);
        return undefined;
    }
    if (saved === null) {
        return undefined;
    }
    if (!quickEditAdjustmentsInBounds(saved, adjustments)) {
        console.warn("Brew: ignored malformed quick edit record metadata");
        return undefined;
    }
    return quickEditRecordAdjustments(saved, adjustments);
}

/** A bordered press. The screen has four of them and they differ only in colour. */
function Action({label, color, onPress}: {label: string; color: string; onPress: () => void}) {
    return (
        <Pressable style={styles.action} accessibilityRole="button" accessibilityLabel={label}
                   onPress={onPress}>
            <YStack alignItems="center" paddingVertical="$3.5" borderRadius="$4"
                    borderWidth={1} borderColor={color}>
                <DotMatrixText fontSize={12} weight="bold" letterSpacing={2} color={color}
                               numberOfLines={1}>
                    {label.toUpperCase()}
                </DotMatrixText>
            </YStack>
        </Pressable>
    );
}

/** A copy-a-log button, styled like Action but quieter. */
function DiagnosticLogButton({label, onPress}: {label: string; onPress: () => void}) {
    const appearance = useAppearance();
    const {palette} = appearance;
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>
            <YStack alignItems="center" paddingVertical="$3.5" borderRadius="$4"
                    borderWidth={1} borderColor={palette.dim}>
                <DotMatrixText fontSize={12} weight="bold" letterSpacing={2} color={palette.dim}>
                    {label.toUpperCase()}
                </DotMatrixText>
            </YStack>
        </Pressable>
    );
}

export default function Brew({historyStore}: {historyStore?: ExportStore} = {}) {
    const router = useScreenRouter();
    const appearance = useAppearance();
    const {palette} = appearance;
    const {recipeJSON, view, quickEditAdjustments, bagSelection, machineId} =
        useRouteParams<{
            recipeJSON: string; view: string; quickEditAdjustments?: string; bagSelection?: string;
            machineId?: string
        }>();
    // Opened to look at a run that already exists, from the mini bar, rather
    // than to start one. Without this, coming back to watch the brew you just
    // made would make it again: `start` replaces a finished run, and this
    // screen would hand it a freshly deserialised recipe on every mount.
    const viewing = view === "1";
    const {width: windowWidth, height: windowHeight} = useScreenSize();
    const insets = useSafeAreaInsets();
    // What this screen really has. iOS can put it up as a sheet narrower than
    // the window, so the window is only the guess until it has been laid out.
    const [box, setBox] = useState<Box | null>(null);
    const {wide, insets: sides, fold: halves} = useWideLayout(box ?? undefined);
    // The finished brew's chart, asked to take the whole width.
    const [widened, setWidened] = useState(false);
    const corner = useCameraCorner();
    const titleBar = useTitleBar();

    // A local recipe from the route params. Used for the first render (before
    // RunOwner in the provider has its first tick) and for `total` below.
    const [localRecipe] = useState(() => new Recipe(undefined, recipeJSON));
    const [quickEditRecord] = useState(() =>
        quickEditRecordFromRoute(localRecipe, quickEditAdjustments)
    );
    const [bagRequest] = useState(() =>
        bagSelection === undefined ? undefined : parseBagRunRequest(bagSelection)
    );
    const [selectedTeaStage, setSelectedTeaStage] = useState<number | null>(null);

    // One machine for the life of the screen: the one whose bar was tapped, or
    // the one in use when BREW was pressed. Picking another afterwards must not
    // turn this STOP button into the other machine's.
    const pane = usePane();
    const [pinned] = useState(() => savedMachineLink(machineId ?? pane?.machineId));
    const {run: liveRun, start, startInPro, startBrew, pauseBrew, resumeBrew, cancelBrew,
           canOfferProMode, error, watch, ratingNoteOpen} = useLiveBrew(pinned);

    const {status, connect, machine} = useMachine(pinned);
    // A brew the app lost may still be running, and starting another can stop
    // it. Read once: the question is about the press that opened this screen.
    const [askFirst, setAskFirst] = useState(() => !viewing && machine.mayStillBeBrewing());

    function begin() {
        if (bagRequest === undefined) start(localRecipe, quickEditRecord);
        else start(localRecipe, quickEditRecord, bagRequest);
    }

    // Tell the provider to start a run for this recipe. `start` is idempotent:
    // if RunOwner is already mounted it replaces `start` with a no-op, so
    // re-mounting this screen while a brew is in flight never commands a second
    // brew (Finding 2).
    useEffect(() => {
        if (!viewing && !askFirst) begin();
        // localRecipe and viewing are stable for the life of this screen.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Hold the run open for as long as this screen is showing it, so the
    // stopped-bar countdown cannot clear it while it is being read.
    // watch is stable for the life of the provider.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => watch(), []);

    // Read display state from the provider's run. The provider owns the single
    // recorder and the single DB write; the screen is a pure reader (Finding 1).
    //
    // The grinding default covers the moment between mounting and `start`
    // taking effect, when the machine has genuinely not said anything yet. It
    // must not be allowed to cover a run that has gone away: that drew a
    // grinding animation for a brew which had already failed.
    // While asking, the lost run is not the brew this screen is about.
    const run = askFirst ? null : liveRun;
    const onMachine = useMachineTag(run === null ? undefined : run.machineId ?? "");
    const phase = run?.phase ?? {name: askFirst ? "idle" : "grinding"} as const;
    // A finished brew on an upright iPad is one tall page with its rating under
    // it: half the screen would cut its stages short above an empty lower half.
    const fold = phase.name === "done" && halves?.bent === false ? null : halves;
    const samples = run?.samples ?? [];
    const elapsed = run?.elapsed ?? 0;
    const activeIndex = run?.activeIndex ?? null;
    const holding = run?.holding ?? false;

    // The recipe the provider is running takes precedence once it is available,
    // because it is the object the recorder was started with.
    const recipe = run?.recipe ?? localRecipe;
    const beverageKind = run?.record === undefined
        ? (recipe.isTea() ? "tea" : "coffee")
        : run.record.beverageKind;
    const activeQuickEdit = run === null ? quickEditRecord : run.quickEdit;
    const recipeInputs: BrewRecipeInputs = run?.record ?? {
        beverageKind,
        dose: recipe.dosage,
        ratio: recipe.ratio,
        adjustedFromDose: activeQuickEdit?.adjustedFromDose,
        adjustedFromRatio: activeQuickEdit?.adjustedFromRatio
    };
    const stageWater = run?.stageWater ?? recipe.pours.map(() => 0);
    const stalls = run?.stalls ?? recipe.pours.map(() => []);
    const pauseElapsed = run?.pauseElapsed ?? 0;
    const teaStages = beverageKind === "tea"
        ? buildTeaCycleViews(
            recipe.pours,
            run?.teaCycles ?? run?.record?.teaCycles ?? [],
            {
                now: run?.record
                    ? run.record.endedAt - (run.record.pouringAt || run.record.startedAt)
                    : run?.teaNow ?? elapsed * 1000,
                pauseIntervals: run?.pauseIntervals,
                paused: phase.name === "paused",
                finished: run?.record !== undefined,
                outcome: run?.record?.outcome
            }
        )
        : undefined;

    const [flexHeight, setFlexHeight] = useState(0);
    const usableBandHeight = Math.max(0, flexHeight - BREW_BAND_GAP);
    const rungs = recipe.pours.length + (run?.bypass === undefined ? 0 : 1);
    // On a wide screen the ladder has a column of its own, the actions stand
    // under it and the trace has the rest. A finished brew's summary is one
    // picture with its ladder in it, so there the column holds the rating.
    const [ladderHeight, setLadderHeight] = useState(0);
    const [actionsHeight, setActionsHeight] = useState(0);
    const boxWidth = (box?.width ?? windowWidth) - sides.left - sides.right;
    // Standing half folded, that column is the lower half instead and has the
    // full width: the graph stands up, and what is touched lies flat.
    const columnWidth = wide !== null ? ladderPane(wide)
        : fold !== null ? boxWidth - SCREEN_PADDING * 2 : null;
    /** The finished brew's rating and exports, in the column beside it. */
    const doneBeside = phase.name === "done" && columnWidth !== null;
    const doneAlone = doneBeside && wide !== null && widened;
    const ladderWidth = phase.name === "done" ? null : columnWidth;
    /** What the column and the space before it take off the trace. */
    const besideWidth = wide === null || columnWidth === null || doneAlone
        ? 0 : columnWidth + SCREEN_PADDING;
    const contentWidth = boxWidth - besideWidth - SCREEN_PADDING * 2;
    const fontScale = PixelRatio.getFontScale();
    const rungText = dotoRowHeight(STAGE_RUNG_TEXT, fontScale);
    const detailedBands = columnBands(ladderHeight, rungs, rungText,
        dotoRowHeight(RUNG_DETAIL_TEXT, fontScale) + RUNG_DETAIL_GAP);
    // The line under a bar has to stand nearer that bar than the next one. Where
    // the stages are too many for that, the bars go without it.
    const detailed = ladderWidth !== null && detailedBands.rungGap > RUNG_DETAIL_GAP;
    // In the lowest windows of an iPad the figures would be drawn over the chart,
    // so there it is one or the other. Hiding the figures makes room, which is
    // taken off again before asking, or the two would swap for ever.
    const [chartChosen, setChartChosen] = useState(false);
    const [figuresHeight, setFiguresHeight] = useState(0);
    const [figuresHidden, setFiguresHidden] = useState(false);
    const roomWithBoth = flexHeight - (figuresHidden ? figuresHeight : 0);
    const cramped = ladderWidth === null && phase.name !== "done"
        && flexHeight > 0 && roomWithBoth < TRACE_FLOOR;
    const showsChart = !cramped || chartChosen;
    const showsFigures = !cramped || !chartChosen;
    const bands = ladderWidth === null
        ? showsChart
            ? allocateBands(usableBandHeight, rungs, rungText)
            : {traceHeight: 0, ...columnBands(flexHeight, rungs, rungText, 0)}
        : {
            traceHeight: Math.max(TRACE_FLOOR, flexHeight),
            ...(detailed ? detailedBands : columnBands(ladderHeight, rungs, rungText, 0))
        };
    const overflowMaxHeight = Math.max(72, Math.round(windowHeight * 0.2));
    const [doneHeight, setDoneHeight] = useState(0);
    const doneFade = useScrollFade();
    const [firstBrewDone, setFirstBrewDone] = useSetting("firstBrewDone");
    // As it was when the screen opened. The setting turns true at the first
    // pour, and a line that leaves then moves the ladder mid-brew.
    const [remindFirstBrew] = useState(!firstBrewDone);
    const [labsUnlocked] = useSetting("labsUnlocked");
    const [overflowHeight, setOverflowHeight] = useState(0);

    useEffect(() => {
        if (phase.name === "pouring" && !firstBrewDone) setFirstBrewDone(true);
    }, [phase.name, firstBrewDone, setFirstBrewDone]);

    const accent = resolveAccent(recipe);
    const motion = useTraceAnimation(phase.name, recipe.grindRPM);
    const running = isActiveBrewPhase(phase);

    // The two water events are not the same thing. `blocked` means nothing was
    // sent and the dose is safe; a failure by name means the machine stopped
    // with the dose already spent.
    const blocked = phase.name === "failed" && phase.reason === "blocked";
    const failed = phase.name === "failed" && !blocked;
    // From `recipe`, not `localRecipe`: opened from the mini bar the route
    // carries no recipe at all, and the refusal copy quoted 0 ml.
    const total = recipe.pours.reduce((sum, pour) => sum + Math.max(pour.volume, 0), 0);
    const last = samples[samples.length - 1];

    const bypass = run?.bypass;
    // The scale reports one running total, and the bypass goes onto the same
    // scale, so the last reading is brew water *plus* bypass. The figure has
    // to name the brew water, with the bypass beside it, or a 240 ml recipe
    // reads as having used 245.
    const scaleTotal = last?.water ?? 0;
    const brewWater = Math.max(0, scaleTotal - (bypass?.delivered ?? 0));
    const stages = recipe.pours.length;
    const flow = flowNow(samples, stages);
    const flowTailValues = flow === null
        ? []
        : flowTail(samples, stages, FLOW_TAIL_SECONDS, FLOW_TAIL_BUCKETS);
    const finalStageTargetMl = Math.max(recipe.pours[stages - 1]?.volume ?? 0, 0);
    const plannedSecs = plannedSeconds(recipe.pours);
    const liveDrawdownFigure = liveDrawdown({
        samples,
        stages,
        elapsedSeconds: elapsed,
        phaseName: phase.name,
        running,
        finalStageTargetMl,
    });
    const doneDrawdownFigures = run?.record === undefined ? null : drawdownFigures(run.record);
    const doneDrawdown = beverageKind === "tea" ? null
        : phase.name === "done" ? doneDrawdownFigures?.seconds ?? null : null;
    const doneDrawdownRate = beverageKind === "tea" ? null
        : phase.name === "done" ? doneDrawdownFigures?.rate ?? null : null;
    const doneDelay = phase.name === "done" && beverageKind !== "tea"
        ? pourEndDelaySeconds(elapsed, doneDrawdown, plannedSecs,
                              pausedBeforeDrawdownSeconds(
                                  run?.record?.pauseIntervals ?? run?.pauseIntervals,
                                  run?.record?.drawdownAt,
                                  run?.record?.pausedSeconds))
        : null;
    const liveDelay = beverageKind === "tea" ? null : pourEndDelaySeconds(
        elapsed,
        liveDrawdownFigure.drawdown,
        plannedSecs,
        pausedWithin(run?.pauseIntervals ?? [], 0, liveDrawdownFigure.drawdownAt) / 1000
    );
    const doneRateSeries = phase.name === "done" && samples.length > 0
        ? retrospectiveFlowSeries(samples, stages)
        : [];

    // Only a refusal for water gets the water copy. `block` names which of the
    // pre-flight checks said no, so a busy machine is no longer told to go and
    // fill a tank that is already full.
    const blockKind = phase.name === "failed" ? phase.block : undefined;
    // Water is the default when the kind is missing, so a phase from before
    // `block` existed still reads the way it always did.
    const blockedForWater = blocked && (blockKind ?? "notEnoughWater") === "notEnoughWater";
    // A commanded run that has not moved yet is not finished, which is what
    // "Ready when you are." claimed at the exact moment it had not begun.
    const phaseCopy = phase.name === "idle" && !viewing
        ? PHASE_COPY.connecting
        : PHASE_COPY[phase.name];
    const overflowPause = phase.name === "paused" && phase.pauseKind === "overflow";
    // The owner's snapshot is silent until its first tick, and the caution
    // must not wait for that, so an active protected run starts armed.
    const overflowStatus = overflowFor(recipe) === undefined ? undefined
        : run?.overflow ?? (running ? ARMED_AT_START : undefined);
    const showOverflow = overflowStatus !== undefined && overflowStatus.mode !== "ended"
        && (running || overflowPause || phase.name === "lostContact");
    const headline = blocked
        ? (BLOCKED_HEADLINE[blockKind ?? "notEnoughWater"] ?? BLOCKED_WATER_HEADLINE)
        : failed
            ? (FAILURE_COPY[phase.reason] ?? phase.detail ?? "The brew did not start.")
            : askFirst ? STILL_BREWING_HEADLINE
            : phase.name === "outOfContact" && phase.linked ? REJOINED_HEADLINE
            : overflowPause ? OVERFLOW_PAUSED_HEADLINE : phaseCopy;
    const headlineColor = blocked || askFirst || phase.name === "outOfContact" ? palette.warn : failed ? palette.danger : palette.text;
    // The same beat that pulses the plan line. A second progress metaphor
    // would compete with the ladder, and a spinner says "busy" without saying
    // "busy with what".
    const headlineOpacity = WORKING.has(phase.name) && !askFirst ? motion.opacity : 1;
    const offerPro = failed && phase.reason === "rejected" && canOfferProMode();
    const offerRetry = blocked || (failed && !NO_RETRY.has(phase.reason));
    // Blended, not thresholded. `warmth` is how far the line has travelled
    // between the two colours, and grinding beats between 1 and 0.15, both of
    // which are "greater than zero", so a threshold drew the two halves of the
    // beat identically and the flicker never appeared at all.
    const planColor = mix(appearance.palette.muted, appearance.recipe(accent).ink, motion.warmth);

    /**
     * Everything the machine logged from this attempt's start onward, in the
     * same two-part shape `app/machine.tsx`'s console `copyLog()` builds —
     * link narration, then the frame log — except scoped to this attempt
     * rather than the whole session, since that is what somebody reporting
     * "this one didn't start" actually needs to send.
     *
     * Read off the shared run rather than a local ref: reopening an
     * already-failed run from the mini bar (`view=1`) never calls `start`
     * itself, so a ref stamped only by this screen's own start calls would
     * stay at its initial value and scope the log to nothing instead of the
     * attempt.
     */
    function copyDiagnosticLog() {
        const since = run?.startedAt ?? 0;
        const connectionLines = machine.linkHistory
            .filter((event) => event.at >= since)
            .map((event) => `${new Date(event.at).toISOString().slice(11, 23)}  ${event.text}`);
        const block = [
            "This attempt's diagnostic log",
            "",
            ...connectionLines,
            "",
            machine.frameLogSince(since)
        ].join("\n");
        void Clipboard.setStringAsync(block).then(() => notify({
            tone:    "success",
            message: "Diagnostic log copied"
        }));
    }

    // Export mechanics, shared with the record screen so the two look and
    // behave identically. The record is read from the store on press after
    // the brew has finished and the provider has written it, never on render.
    // The live modal has no record to read yet, so it applies the same rule to
    // the live figures. One definition, two call sites.
    const plannedWater = recipe.pours.reduce(
        (sum, pour) => sum + Math.max(pour.volume, 0), 0
    );
    function canHandOffCurrentBrew() {
        // A finished snapshot, including a legacy one without a kind, owns
        // the brewed identity; the mutable recipe only guards an unsaved run.
        if (run?.record != null) return canHandOff(run.record);
        return !recipe.isTea() && canHandOff({
            outcome: finalOutcome("done", brewWater, plannedWater)
        });
    }
    const {shotRef, shareImage, shareData, busy, captureChoice} = useBrewExport(
        () => storedBrew(historyStore ?? sharedBrewDatabase(), run?.record?.id)
    );
    // Beanconqueror reads the same just-written row the exports do. It is
    // offered here as well as on the record screen because this is the screen
    // the user is on when the cup is poured, and a handoff you have to go
    // looking for in history afterwards is one nobody makes.
    //
    // Its own busy flag, like the record screen's: a share sheet that is open
    // should not grey out a handoff that could still run.
    const handoffStore = historyStore?.markSent === undefined
        ? undefined
        : {markSent: historyStore.markSent};
    const [namingSource, setNamingSource] = useState<BrewExportSource | null>(null);
    const {send: sendHandoff, busy: handoffBusy} = useBrewHandoff(
        () => namingSource ?? (canHandOffCurrentBrew()
            ? storedBrew(historyStore ?? sharedBrewDatabase(), run?.record?.id) : null),
        handoffStore
    );
    // A pod identifies coffee, not which physical bag Beanconqueror holds.
    const [namingBean, setNamingBean] = useState(false);
    const [handoffTarget] = HANDOFF_TARGETS;
    // The verdict goes on the row the run has just written, which is why the id
    // is resolved on press rather than on render: at the moment this screen
    // draws the row may not exist yet. It is this run's own row, never the newest
    // one -- the same rule, and the same reason, as the export above.
    //
    // The store is reached for inside these calls, never in render: opening
    // SQLite while drawing would open it in every test that renders this
    // screen, which is the rule `storedBrew` above already follows.
    //
    // The write is optional on an injected store so a test that only
    // cares about the trace does not have to grow a judgement fake. The real
    // database writes the verdict; a fake that does not simply records nothing.
    const judgementStore: JudgementStore = {
        judge:     (id, verdict) =>
            (historyStore ?? sharedBrewDatabase()).judge?.(id, verdict)
    };
    const judgement = useBrewJudgement(
        () => storedBrew(historyStore ?? sharedBrewDatabase(), run?.record?.id)?.record.id ?? null,
        {rating: 0, note: ""},
        judgementStore
    );
    const liveIndex = activeIndex !== null && activeIndex < recipe.pours.length
        ? activeIndex : null;
    const livePour = liveIndex === null ? undefined : recipe.pours[liveIndex];
    const resting = livePour !== undefined
        && (stageWater[liveIndex ?? 0] ?? 0) >= Math.max(livePour.volume, 0)
        && pauseSeconds(livePour) > 0;

    // From the press on BREW to the end of the drawdown the screen keeps one
    // layout, connecting included: that moment is `idle`, before the run is.
    const steady = running || (phase.name === "idle" && !viewing && !askFirst);
    const manualPause = phase.name === "paused" && !overflowPause;
    const cardSpeaks = manualPause || (livePour !== undefined && !headline);

    const bottomPadding = SCREEN_PADDING + insets.bottom;
    const fillsWindow = Platform.OS === "android"
        || (box === null ? wide !== null : box.height >= windowHeight - 1);
    const topPadding = SCREEN_PADDING + (fillsWindow || titleBar ? insets.top : 0);
    const columnTop = fold?.bottom ?? topPadding;

    // Under the trace, or beside it.
    const ladder = (
        <>
            {teaStages === undefined ? (
            <BrewStageLadder
                pours={recipe.pours}
                accent={accent}
                activeIndex={activeIndex}
                barHeight={bands.barHeight}
                rungGap={bands.rungGap}
                scrolls={bands.scrolls}
                fill={true}
                detailed={detailed}
                stageWater={stageWater}
                stalls={stalls}
                pauseElapsed={pauseElapsed}
                bypass={bypass}
                pauseKind={phase.name === "paused" ? phase.pauseKind ?? "manual" : undefined}
            />
            ) : (
                <TeaStageLadder stages={teaStages} accent={accent}
                                selectedIndex={selectedTeaStage}
                                onSelectStage={(index) => setSelectedTeaStage(
                                    (was) => was === index ? null : index
                                )}
                                scrolls={bands.scrolls}/>
            )}
            {selectedTeaStage !== null && teaStages?.[selectedTeaStage] !== undefined && (
                <TeaStageDetail stage={teaStages[selectedTeaStage]} accent={accent}
                                 onClose={() => setSelectedTeaStage(null)}/>
            )}
        </>
    );

    return (
        // The finished brew puts a text field at the bottom of a modal, below a
        // scroller that has taken all the height there is -- so on iOS the
        // software keyboard came up over the note being typed into. Android
        // resizes the window under Expo's default
        // `softwareKeyboardLayoutMode: "resize"` and needs nothing, which is
        // why the behaviour is `undefined` there rather than a second
        // adjustment on top of the OS's.
        //
        // Here and not on the scroller: `automaticallyAdjustKeyboardInsets`,
        // the editor's answer, only moves what is inside the scroll view, and
        // the judgement is deliberately outside it -- pinned under the summary
        // rather than scrolled away with it.
        //
        // The offset takes the bottom inset back out on iOS. The stack below
        // pads by it, and the keyboard covers the home indicator, so without
        // this the note sat the inset's height further above the keys.
        <KeyboardAvoidingView style={{flex: 1, backgroundColor: palette.base}}
                              behavior={Platform.OS === "ios" ? "padding" : undefined}
                              keyboardVerticalOffset={Platform.OS === "ios" ? -insets.bottom : 0}>
        {/* Hidden from the reader while the bean sheet is up. XbrwSheet is
            not a modal, so on Android `accessibilityViewIsModal` on the sheet
            does not take the screen behind it out of the reader's path.

            The bottom padding carries the inset. The root of the app is a
            plain view rather than a SafeAreaView, so this screen reaches the
            bottom of the display, and on Android 15+ that is behind the
            navigation bar: with three-button navigation CANCEL and START
            BREWING sat half under it. The mini bar, which clears the inset on
            other screens, is not drawn on this one.

            The top carries the status bar's inset on Android, for the same
            reason: the modal is a full-screen page there, and the recipe title
            and the close chevron were drawn over the clock. On iOS the modal
            is a sheet that starts below the status bar, and the inset the
            root provider reports would open a gap above the title. Opened on
            a wide screen it is a full page there too, and takes the inset. */}
        <YStack {...STABLE_HOST} testID="brew-screen" flex={1} backgroundColor={palette.base}
                onLayout={(event) => {
                    const {width, height} = event.nativeEvent.layout;
                    setBox((was) => was?.width === width && was.height === height
                        ? was : {width, height});
                }}
                paddingLeft={sides.left + SCREEN_PADDING}
                paddingRight={sides.right + SCREEN_PADDING + besideWidth}
                paddingBottom={fold === null ? bottomPadding
                    : (box?.height ?? windowHeight) - fold.top}
                paddingTop={topPadding}
                gap="$3"
                accessibilityElementsHidden={namingBean || ratingNoteOpen}
                importantForAccessibility={namingBean || ratingNoteOpen
                    ? "no-hide-descendants"
                    : "auto"}>
            <LowerPanel fold={fold}/>
            {running && <BrewWakeLock />}
            {/* The nav row the mockup drew. `brew` is declared in the navigator
                with `headerShown: false`, so this is the only bar. */}
            <XStack alignItems="center" gap="$2" paddingRight={corner.width}
                    minHeight={Math.max(0, corner.height - topPadding)}>
                <Pressable accessibilityRole="button" accessibilityLabel="Close"
                           style={styles.close} onPress={() => router.back()}>
                    <DotIcon name="chevron-down" size={16} color={palette.dim} />
                </Pressable>
                <MachineDot status={status} collapsed={false}
                            onPress={() => void connect()} />
                {/* Two lines, so a roaster's long name still says which
                    coffee this is. The row centres on it, and the chart below
                    measures what is left rather than assuming a height. */}
                <YStack flex={1} gap="$1">
                    {onMachine !== undefined && <MachineTag machine={onMachine}/>}
                    <DotMatrixText testID="brew-recipe-title" fontSize={13}
                                   color={palette.dim} numberOfLines={2}>
                        {recipe.displayName()}
                    </DotMatrixText>
                </YStack>
                {phase.name === "pouring" && (
                    <DotMatrixText testID="brew-stage-counter" fontSize={12}
                                   weight="bold" letterSpacing={1.4} color={palette.dim}>
                        {`${phase.pour}/${phase.pours}`}
                    </DotMatrixText>
                )}
                {cramped && (
                    <HeaderChip label={chartChosen ? "FIGURES" : "CHART"}
                                spoken={chartChosen
                                    ? "Show the figures instead of the chart"
                                    : "Show the chart instead of the figures"}
                                onPress={() => setChartChosen(!chartChosen)}/>
                )}
                {doneBeside && wide !== null && (
                    <WidenKey widened={widened} onChange={setWidened}/>
                )}
            </XStack>

            {phase.name === "done" ? (
                // The finished brew is drawn once, by the shared component, and
                // that same node is what the export captures, so what you see
                // is exactly what leaves the phone. No second screen.
                //
                // Inside a scroller, because the summary draws its ladder at a
                // fixed rung size and so grows with the stage count: a
                // seventeen-stage brew is taller than the modal, and without
                // this the last stages ran off the bottom with no way to reach
                // them. The export buttons stay outside it, pinned below,
                // rather than being scrolled away with the summary.
                //
                // The record screen has done exactly this from the start; only
                // the live modal was missing it.
                //
                // The fade is a sibling of the scroller rather than a child of
                // it, for two reasons. A child would scroll away with the
                // content it is meant to be covering, and it would be inside
                // the ViewShot, so the exported card would carry a gradient
                // across its last stage: a hint about scrolling, baked into a
                // picture nobody can scroll.
                <View style={{flex: 1}}>
                <ScrollView testID="done-scroll" style={{flex: 1}}
                            onLayout={(e) => {
                                setDoneHeight(e.nativeEvent.layout.height);
                                doneFade.onLayout(e);
                            }}
                            onContentSizeChange={doneFade.onContentSizeChange}
                            onScroll={doneFade.onScroll}
                            scrollEventThrottle={16}
                            contentContainerStyle={{flexGrow: 1}}>
                <ViewShot ref={shotRef} options={{format: "png", quality: 1}}>
                    <AppearanceScope choice={captureChoice ?? appearance.choice}>
                    <BrewSummary
                        beverageKind={beverageKind}
                        recipeName={recipe.displayName()}
                        recipeInputs={recipeInputs}
                        hasStream={samples.length > 0}
                        samples={samples}
                        stages={recipe.pours}
                        teaStages={teaStages}
                        accent={accent}
                        // The summary sits inside this screen's own padding,
                        // so the width it may draw in is not the window's.
                        // Handed the window width it laid its trace out 36
                        // points too wide: it overflowed right, read as
                        // off-centre, and pushed the chart past its visible
                        // edge. The export is unaffected because ViewShot
                        // takes the capture's width from its parent, and this
                        // prop only sizes the trace inside it.
                        width={contentWidth}
                        plannedSeconds={plannedSecs}
                        water={brewWater}
                        cup={last?.cup ?? 0}
                        seconds={elapsed}
                        activeIndex={activeIndex}
                        stageWater={stageWater}
                        stalls={stalls}
                        drawdown={doneDrawdown}
                        drawdownRate={doneDrawdownRate}
                        delay={doneDelay}
                        grind={run?.record === undefined ? null : dialNote(run.record)}
                        adjustments={run?.record === undefined
                            ? undefined : brewFigureAdjustments(run.record)}
                        rateSeries={doneRateSeries}
                        note={finalOutcome("done", brewWater, plannedWater)
                            === "endedOnMachine" ? ENDED_ON_MACHINE_NOTE : undefined}
                        stagesUnavailable={false}
                        bypass={bypass}
                        pauseIntervals={run?.pauseIntervals}
                        contactGaps={run?.contactGaps}
                        availableHeight={doneHeight}
                        // Half the screen: lower charts keep the totals in sight.
                        {...(fold === null ? {} : {traceHeight: 110, rateHeight: 60})}
                        selectedIndex={selectedTeaStage}
                        onSelectStage={teaStages === undefined ? undefined
                            : (index) => setSelectedTeaStage((was) => was === index ? null : index)}
                    />
                    </AppearanceScope>
                </ViewShot>
                    {selectedTeaStage !== null && teaStages?.[selectedTeaStage] !== undefined && (
                        <TeaStageDetail stage={teaStages[selectedTeaStage]} accent={accent}
                                         onClose={() => setSelectedTeaStage(null)}/>
                    )}
                </ScrollView>
                <ScrollFade progress={doneFade.progress} testID="done-fade" />
                </View>
            ) : (
                <>
                    <YStack flex={1} gap={0}>
                    <BrewRecipeContext inputs={recipeInputs}
                                       contentWidth={contentWidth}/>
                    <YStack testID="brew-band-region" flex={1} gap={BREW_BAND_GAP}
                            onLayout={(e) => {
                                setFlexHeight(e.nativeEvent.layout.height);
                                setFiguresHidden(!showsFigures);
                            }}>
                        {showsChart && <BrewTrace
                            beverageKind={recipe.isTea() ? "tea" : "coffee"}
                            pours={recipe.pours}
                            samples={samples}
                            accent={accent}
                            width={contentWidth}
                            height={bands.traceHeight}
                            plannedSeconds={plannedSecs}
                            holding={holding}
                            planOpacity={motion.opacity}
                            planColor={planColor}
                            planDashed={motion.dashed}
                            planHeadAt={motion.headAt}
                            bypass={bypass}
                            pauseIntervals={run?.pauseIntervals}
                            contactGaps={run?.contactGaps}
                        />}

                        {ladderWidth === null && ladder}
                    </YStack>
                    </YStack>

                    {ladderWidth !== null && (
                        <YStack testID="brew-ladder-pane" position="absolute" width={ladderWidth}
                                top={columnTop} right={sides.right + SCREEN_PADDING}
                                bottom={bottomPadding + (steady || fold !== null
                                    ? actionsHeight + SCREEN_PADDING : 0)}
                                gap={BREW_BAND_GAP}
                                onLayout={(event) =>
                                    setLadderHeight(event.nativeEvent.layout.height)}>
                            {ladder}
                        </YStack>
                    )}

                    {showsFigures && <View testID="brew-figures-slot" onLayout={(e) =>
                        setFiguresHeight(e.nativeEvent.layout.height)}>
                    <BrewFigures
                        beverageKind={beverageKind}
                        water={brewWater}
                        cup={last?.cup ?? 0}
                        seconds={elapsed}
                        accent={accent}
                        bypass={bypass?.delivered}
                        reserveFlow
                        {...(flow === null
                            ? {}
                            : {flow: flow.cup, pourRate: flow.water, flowTail: flowTailValues})}
                        inlineDrawdown
                        {...(beverageKind === "tea" || liveDrawdownFigure.drawdown === null
                            ? {}
                            : {drawdown: liveDrawdownFigure.drawdown})}
                        {...(liveDelay === null ? {} : {delay: liveDelay})}
                        contentWidth={contentWidth}
                    />
                    </View>}

                    {/* One place for what is happening now, the same height
                        from the first frame to the summary. The card and the
                        phase line never speak together, and each used to hold
                        its own height while the other did: half the screen's
                        free space, empty, with the ladder squeezed above it
                        (#294). */}
                    {steady ? (
                        <View testID="brew-now-slot">
                            <BrewNowCard pour={cardSpeaks ? livePour : undefined}
                                         accent={accent} resting={resting}
                                         hold paused={manualPause} />
                            {!cardSpeaks && (
                                <View style={styles.phaseOverCard}>
                                    <PhaseHeadline text={headline} color={headlineColor}
                                                   opacity={headlineOpacity} />
                                </View>
                            )}
                        </View>
                    ) : (
                        <BrewNowCard pour={livePour} accent={accent} resting={resting} />
                    )}
                </>
            )}

            {!steady && !doneBeside && (
                <PhaseHeadline text={headline} color={headlineColor}
                               opacity={headlineOpacity} />
            )}

            {blocked && (
                <Text color={palette.warn} fontSize={13}>
                    {/* The water sentence names the recipe's own volume and
                        promises the dose is safe. Every other refusal already
                        arrives as a sentence from the machine. */}
                    {blockedForWater
                        ? blockedWaterCopy(total)
                        : (phase.name === "failed" ? phase.detail : undefined)
                          ?? "The machine would not take this brew."}
                </Text>
            )}

            {/* Outside the band region, so the ladder's budget already has
                its height taken off; bounded, and scrolls when text is large.
                It keeps the tallest height it has had, or a shorter state
                would hand the rest to the ladder mid-brew. */}
            {showOverflow && overflowStatus && (
                <ScrollView testID="overflow-status-region"
                            onContentSizeChange={(_, height) =>
                                setOverflowHeight((was) => Math.max(was, height))}
                            style={{flexGrow: 0, flexShrink: 0,
                                    minHeight: Math.min(overflowHeight, overflowMaxHeight),
                                    maxHeight: overflowMaxHeight}}>
                    <OverflowStatus status={overflowStatus}
                                    now={run?.overflowNow ?? overflowStatus.nextCheckAt ?? 0} />
                </ScrollView>
            )}

            {askFirst && <Text color={palette.warn} fontSize={13}>{STILL_BREWING_COPY}</Text>}

            {remindFirstBrew && steady && (
                <Text color={palette.warn} fontSize={13}>{FIRST_BREW_REMINDER}</Text>
            )}

            {offerPro && <Text color={palette.dim} fontSize={13}>{PRO_MODE_PROMPT}</Text>}

            {/* Shown on every failure, including NO_RETRY endings with no
                retry button to sit near — diagnostics matter there too. Not
                an Action: this is an aid, not a recovery option, and must not
                visually compete with TRY AGAIN. */}
            {labsUnlocked && (blocked || failed) && (
                <DiagnosticLogButton label="Copy diagnostic log" onPress={copyDiagnosticLog} />
            )}
            {/* For everybody. A link lost mid-brew leaves no error in Settings
                to hang the report on, so this is the only place to offer it. */}
            {phase.name === "lostContact" && run?.record != null && canFinishUnseen(run.record) && (
                // On the record, where the rating and the handoff already are.
                <XStack>
                    <ExportButton label={FINISHED_UNSEEN_ACTION} busy={false}
                                  onPress={() => router.replace(
                                      `/brewRecord?id=${run.record!.id}&finish=1`)} />
                </XStack>
            )}
            {phase.name === "lostContact" && (
                <DiagnosticLogButton label="Copy connection report"
                                     onPress={() => copyConnectionReport(machine, PHASE_COPY.lostContact)} />
            )}
            {/* `error` is the transport channel. When the phase is already a
                failure it is restating it, which is how one refusal came to be
                printed three times. It speaks only about things the phase
                cannot. */}
            {error !== null && phase.name !== "failed" && (
                <Text color={palette.danger} fontSize={13}>{error}</Text>
            )}

            {/* One row in every phase, so PAUSE arriving at the first grind
                does not take a second row from the ladder. */}
            {steady ? (
                <XStack testID="brew-actions" gap="$3"
                        onLayout={(event) => setActionsHeight(event.nativeEvent.layout.height)}
                        {...(ladderWidth === null ? {} : {
                            position: "absolute" as const,
                            right: sides.right + SCREEN_PADDING, bottom: bottomPadding,
                            width: ladderWidth
                        })}>
                    {phase.name === "readyToStart" && (
                        // The frame this sends is the one that sets a burr
                        // spinning, so it is a press of its own rather than
                        // something BREW did on the user's behalf.
                        <Action label="Start brewing" color={palette.success}
                                onPress={() => void startBrew()} />
                    )}
                    {PAUSABLE.has(phase.name) && !machine.isListenOnly && (
                        <Action label="Pause" color={palette.warn}
                                onPress={() => void pauseBrew()} />
                    )}
                    {phase.name === "paused" && (
                        // Resume sits above Cancel and carries the accent,
                        // because the two are opposite answers to the same
                        // question and only one of them is the reason most
                        // people paused.
                        <Action label="Resume" color={palette.success}
                                onPress={() => void resumeBrew()} />
                    )}
                    {phase.name === "outOfContact" ? (
                        // Nothing can be sent, so nothing here can stop the
                        // machine. This ends the waiting, and leads to the
                        // question of how the brew went.
                        <Action label="Stop waiting" color={palette.text}
                                onPress={() => machine.stopWaiting()} />
                    ) : running ? (
                        <Action label="Cancel" color={palette.danger}
                                onPress={() => void cancelBrew()} />
                    ) : (
                        // Nothing to cancel until the run has begun. The row
                        // is held, so its arrival moves nothing.
                        <View style={styles.heldAction} accessibilityElementsHidden
                              importantForAccessibility="no-hide-descendants"
                              pointerEvents="none">
                            <Action label="" color={palette.base} onPress={() => {}} />
                        </View>
                    )}
                </XStack>
            ) : doneAlone ? null : (
                <YStack gap="$3" testID="brew-ending"
                        onLayout={(event) => setActionsHeight(event.nativeEvent.layout.height)}
                        {...(columnWidth === null || !(doneBeside || fold !== null) ? {} : {
                            position: "absolute" as const,
                            right: sides.right + SCREEN_PADDING, width: columnWidth,
                            ...(doneBeside ? {top: columnTop} : {bottom: bottomPadding})
                        })}>
                    {doneBeside && (
                        <PhaseHeadline text={headline} color={headlineColor}
                                       opacity={headlineOpacity} />
                    )}
                    {askFirst && (
                        <Action label="Brew anyway" color={palette.warn}
                                onPress={() => {
                                    setAskFirst(false);
                                    begin();
                                }} />
                    )}
                    {offerRetry && (
                        // The machine will not answer a question outside a
                        // fresh session, and opening one makes it beep, so
                        // noticing a refilled tank cannot be done quietly on a
                        // timer. A press asks again, and only when somebody is
                        // there to have done something about the reason.
                        // Through `start`, not `brew`: a retry is a new run,
                        // and only a new run gets a fresh recorder. Retrying
                        // on the spent one brewed a coffee that no history row
                        // ever mentioned.
                        <Action label="Try again" color={palette.text}
                                onPress={() => start(recipe, quickEditRecord)} />
                    )}
                    {offerPro && (
                        <Action label="Switch to Pro" color={palette.warn}
                                onPress={() => startInPro(recipe)} />
                    )}
                    {phase.name === "done" && (
                        // Outside the ViewShot, deliberately. The capture is the
                        // same node the screen draws, so anything put inside it
                        // is in every PNG anybody shares, and an empty row of
                        // stars in a shared image is an invitation to rate
                        // somebody else's brew.
                        //
                        // Here rather than only on the record screen because
                        // this is the moment the user is holding the cup, and a
                        // rating that can only be given from a history screen is
                        // a rating nobody gives.
                        <BrewJudgement rating={judgement.rating} note={judgement.note}
                                       beverageKind={beverageKind}
                                       onRate={judgement.rate}
                                       onNote={judgement.annotate}
                                       hint={RATING_CAN_WAIT}/>
                    )}
                    {phase.name === "done" && (
                        // In place, on the screen you are already on. This used
                        // to push a second /brewRecord screen that drew the
                        // brew again through different components, and that
                        // second drawing was the mangled export.
                        <XStack gap="$3">
                            <ExportButton label="Save as image" busy={busy}
                                          onPress={() => void shareImage()} />
                            <ExportButton label="Export the data" busy={busy}
                                          onPress={() => void shareData()} />
                        </XStack>
                    )}
                    {phase.name === "done"
                        && canHandOffCurrentBrew() && (
                        // Read through `canHandOff` rather than assumed from
                        // the phase. Reaching "done" today means one of the two
                        // outcomes that may be handed over, but the rule for
                        // that lives in one place and this screen asks it the
                        // same question the record screen does.
                        //
                        // A full row of its own for the same reason as there:
                        // at Doto's 1.4x accessibility scale the Beanconqueror
                        // label cannot share a split with the two exports.
                        <XStack>
                            <ExportButton label={handoffTarget.buttonLabel}
                                          busy={handoffBusy}
                                          onPress={() => {
                                              if (!canHandOffCurrentBrew()) return;
                                              const source = storedBrew(
                                                  historyStore ?? sharedBrewDatabase(), run?.record?.id
                                              );
                                              if (source === null) {
                                                  notify({tone: "error", message: HANDOFF_BREW_NOT_SAVED});
                                                  return;
                                              }
                                              if (!canHandOff(source.record)) return;
                                              if (handoffNeedsName(source.record, recipe)) {
                                                  setNamingSource(source);
                                                  setNamingBean(true);
                                                  return;
                                              }
                                              void sendHandoff();
                                          }} />
                        </XStack>
                    )}
                    {/* No DONE. The chevron in the nav row dismisses the modal,
                        and a second control duplicated it, painted in
                        `palette.line`, the hairline colour, which is why it
                        read as disabled. */}
                </YStack>
            )}
        </YStack>

        <BeanNameSheet open={namingBean} onOpenChange={open => {
                           setNamingBean(open);
                           if (!open) setNamingSource(null);
                       }}
                       requireName={namingSource?.record.bag !== undefined}
                       suggestion={namingSource?.record.bag?.bagName ?? beanNameFromRecipe(recipe.name) ?? ""}
                       onConfirm={(name) => void sendHandoff(name)} />
        </KeyboardAvoidingView>
    );
}

const ARMED_AT_START: OverflowSnapshot = {
    mode: "armed", retainedGrams: null, nextCheckAt: null, telemetryAvailable: false
};

/** The phase line. A live brew draws it over the held card; an ending, on its own. */
function PhaseHeadline({text, color, opacity}: {text: string; color: string; opacity: number}) {
    return (
        <DotMatrixText testID="brew-headline" fontSize={14} weight="bold"
                       letterSpacing={1.8} color={color} style={{opacity}}>
            {text}
        </DotMatrixText>
    );
}

const CLOSE_ICON = 16;
/** The HIG's smallest comfortable target. */
const TOUCH_TARGET = 44;
const CLOSE_PADDING = (TOUCH_TARGET - CLOSE_ICON) / 2;

const styles = StyleSheet.create({
    /** Shares a row, and fills one when it is alone or in a column. */
    action:        {flexGrow: 1},
    heldAction:    {flexGrow: 1, opacity: 0},
    phaseOverCard: {position: "absolute", top: 0, right: 0, bottom: 0, left: 0,
                    justifyContent: "center"},
    /**
     * A 16-point glyph at the top of a modal sheet is a target you miss, and on
     * device this chevron read as broken while dragging the sheet worked.
     *
     * Padded out rather than given `hitSlop`, for the reason `RecipeCard`
     * records: slop on adjacent controls overlaps and the later sibling wins,
     * and the machine dot is right next to this. The negative margins give the
     * padding back to the layout, so the row looks exactly as it did.
     */
    close: {
        padding:     CLOSE_PADDING,
        marginLeft:  -CLOSE_PADDING,
        marginRight: -CLOSE_PADDING
    }
});
