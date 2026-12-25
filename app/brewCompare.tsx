import {useScreenRouter} from "@/hooks/useScreenRouter";
import React from "react";
import {ScrollView} from "react-native";
import {useSafeAreaFrame} from "react-native-safe-area-context";
import Svg, {Line, Path} from "react-native-svg";
import {Button, Text, XStack, YStack} from "tamagui";

import BrewStars from "@/components/BrewStars";
import BrewRateChart from "@/components/BrewRateChart";
import BrewTrace from "@/components/BrewTrace";
import CompareTable from "@/components/CompareTable";
import CompareTrace, {compareTracePlotHeight} from "@/components/CompareTrace";
import DotMatrixText from "@/components/DotMatrixText";
import TeaStageLadder from "@/components/TeaStageLadder";
import ScreenHeader from "@/components/ScreenHeader";
import HistoricalColourNotice from "@/components/HistoricalColourNotice";
import {historicalAccent} from "@/library/brew/historicalColour";
import {
    COMPARE_COPY,
    COMPARE_DEGRADED,
    COMPARE_GUARD,
    compareDriftSentence
} from "@/constants/brewCopy";
import {useAppearance} from "@/hooks/useAppearance";
import {SCREEN_PADDING} from "@/constants/layout";
import {useBottomInset} from "@/hooks/useBottomInset";
import {useBrewComparison} from "@/hooks/useBrewComparison";
import {useRouteParams} from "@/hooks/useRouteParams";
import type {StoredBrew} from "@/library/BrewDatabase";
import {plannedSeconds, toPath} from "@/library/brew/brewShape";
import {pourDurationSeconds} from "@/library/brew/compare";
import type {Point} from "@/library/brew/brewShape";
import {formatBrewDate, formatBrewTime} from "@/library/brew/brewFormat";
import type {FlowPoint} from "@/library/brew/flowRate";
import {buildTeaCycleViews} from "@/library/brew/teaCycle";
import {referenceCupColour, type Role} from "@/library/brew/traceStyle";

const CHART_HEIGHT = 220;
const LANE_HEIGHT = 92;
const GAP_HEIGHT = 34;

function ModeButton({
    active,
    label,
    accessibilityLabel,
    onPress
}: {
    active: boolean;
    label: string;
    accessibilityLabel: string;
    onPress: () => void;
}) {
    const {palette} = useAppearance();
    return (
        <Button
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityState={{selected: active}}
            chromeless
            size="$2"
            backgroundColor={active ? palette.control : palette.none}
            borderColor={active ? palette.dim : palette.line}
            borderWidth={1}
            onPress={onPress}>
            <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.2}
                           color={active ? palette.text : palette.dim}>
                {label}
            </DotMatrixText>
        </Button>
    );
}

function BrewKey({
    label,
    record,
    colour
}: {
    label: string;
    record: StoredBrew;
    colour: string;
}) {
    const {palette} = useAppearance();
    return (
        <XStack alignItems="center" gap="$2">
            <YStack width={10} height={10} borderRadius="$10" backgroundColor={colour} />
            <YStack>
                <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.2}
                               color={colour}>
                    {label}
                </DotMatrixText>
                <Text color={palette.dim} fontSize={12} numberOfLines={1}>
                    {formatBrewDate(record.startedAt)} · {formatBrewTime(record.startedAt)}
                </Text>
            </YStack>
        </XStack>
    );
}

function JudgementReadout({label, record, colour}: {
    label: string;
    record: StoredBrew;
    colour: string;
}) {
    const {palette} = useAppearance();
    const note = record.note?.trim() ?? "";
    return (
        <YStack gap="$2" padding="$3" borderWidth={1} borderColor={palette.line}
                borderRadius="$5" backgroundColor={palette.surface}>
            <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.2} color={colour}>
                {label}
            </DotMatrixText>
            <BrewStars rating={record.rating ?? 0} testID={`compare-stars-${record.id}`} />
            <Text color={note.length > 0 ? palette.text : palette.dim} fontSize={13}>
                {note.length > 0 ? note : "No note recorded."}
            </Text>
        </YStack>
    );
}

function GuardedComparison({
    title,
    body,
    testID
}: {
    title: string;
    body: string;
    testID: string;
}) {
    const router = useScreenRouter();
    const {palette} = useAppearance();
    return (
        <YStack flex={1} backgroundColor={palette.base}>
            <ScreenHeader title="Compare" onBack={() => router.back()} />
            <YStack testID={testID} flex={1} padding="$4"
                    alignItems="center" justifyContent="center" gap="$2">
                <DotMatrixText fontSize={14} weight="bold" letterSpacing={1.6}
                               color={palette.dim}>
                    {title}
                </DotMatrixText>
                <Text color={palette.dim} fontSize={13} textAlign="center">
                    {body}
                </Text>
                <Button accessibilityRole="button" accessibilityLabel="Back"
                        chromeless onPress={() => router.back()}>
                    Back
                </Button>
            </YStack>
        </YStack>
    );
}

function SeparateCupGap({
    runs,
    width,
    maxT,
    colour
}: {
    runs: Point[][];
    width: number;
    maxT: number;
    colour: string;
}) {
    const {palette} = useAppearance();
    const drawable = runs.filter((run) => run.length >= 2);
    if (drawable.length === 0) return null;
    const maxGap = Math.max(
        1,
        ...drawable.map((run) => run.reduce((max, point) => Math.max(max, Math.abs(point.v)), 0))
    );
    const baseline = maxGap;
    const box = {width, height: GAP_HEIGHT, maxT, maxV: maxGap * 2};
    const d = drawable.map((points) => {
        const top = points.map((point) => ({t: point.t, v: point.v + baseline}));
        const bottom = [...points].reverse().map((point) => ({t: point.t, v: baseline}));
        return `${toPath([...top, ...bottom], box)} Z`;
    }).join(" ");
    const zeroY = GAP_HEIGHT / 2;
    return (
        <Svg width={width} height={GAP_HEIGHT} accessibilityRole="image"
             accessibilityLabel="Cup gap between this brew and that brew">
            <Line x1={0} y1={zeroY} x2={width} y2={zeroY}
                  stroke={palette.line} strokeWidth={1} />
            <Path testID="compare-cup-gap-separate" d={d} fill={colour}
                  fillOpacity={0.14} stroke="none" />
        </Svg>
    );
}

function CompareRateLane({
    testID,
    series,
    accent,
    width,
    maxT,
    maxRate,
    role = "subject"
}: {
    testID: string;
    series: FlowPoint[];
    accent: string;
    width: number;
    maxT: number;
    maxRate: number;
    role?: Role;
}) {
    return (
        <YStack testID={testID}>
            <BrewRateChart
                series={series}
                accent={accent}
                width={width}
                maxT={maxT}
                maxRate={maxRate}
                role={role}
            />
        </YStack>
    );
}

function traceLaneLabel(kind: "This" | "That", drewRate: boolean, startedAt: number): string {
    const suffix = `${formatBrewDate(startedAt)} ${formatBrewTime(startedAt)}`;
    return drewRate
        ? `${kind} brew trace with flow rate, ${suffix}`
        : `${kind} brew trace, ${suffix}`;
}

function TeaCompareCycles({record, label, testID, accent}: {
    record: StoredBrew;
    label: string;
    testID: string;
    accent: string;
}) {
    const {palette} = useAppearance();
    if (record.beverageKind !== "tea") return null;
    const observations = record.teaCycles ?? [];
    const stages = buildTeaCycleViews(record.plan ?? [], observations, {
        now: pourDurationSeconds(record) * 1000,
        pauseIntervals: record.pauseIntervals,
        finished: true,
        outcome: record.outcome
    });
    if (stages.length === 0) return null;
    return (
        <YStack testID={testID} gap="$2" padding="$3" borderRadius="$5"
                backgroundColor={palette.surface}>
            <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.2} color={accent}>
                {label}
            </DotMatrixText>
            <TeaStageLadder stages={stages} accent={accent}/>
        </YStack>
    );
}

/**
 * Compare two brews of one recipe.
 *
 * Cup leads because the machine usually repeats the water plan; the learning
 * is how the bed gave that water back. OVERLAY is the default answer, while
 * SEPARATE is local state for this viewing moment rather than a persisted app
 * setting. SWAP is the only subject control: the keys identify the colours and
 * dates, and one honest button changes which brew leads.
 */
export default function BrewCompareScreen() {
    const router = useScreenRouter();
    const appearance = useAppearance();
    const {palette} = appearance;
    const referenceColour = referenceCupColour(appearance);
    const {a, b} = useRouteParams<{a?: string; b?: string}>();
    const {width} = useSafeAreaFrame();
    const bottomInset = useBottomInset();
    const chartWidth = Math.max(1, width - SCREEN_PADDING * 2);
    const comparisonState = useBrewComparison({
        a,
        b,
        chartWidth,
        chartHeight: compareTracePlotHeight(CHART_HEIGHT)
    });

    if (comparisonState.state === "missing") {
        return (
            <GuardedComparison
                testID="compare-missing"
                title={COMPARE_GUARD.missing.title}
                body={COMPARE_GUARD.missing.body}
            />
        );
    }
    if (comparisonState.state === "same") {
        return (
            <GuardedComparison
                testID="compare-same-brew"
                title={COMPARE_GUARD.same.title}
                body={COMPARE_GUARD.same.body}
            />
        );
    }
    if (comparisonState.state === "recipe") {
        return (
            <GuardedComparison
                testID="compare-different-recipes"
                title={COMPARE_GUARD.recipe.title}
                body={COMPARE_GUARD.recipe.body}
            />
        );
    }

    const {
        mode,
        setMode,
        swap,
        subject,
        reference,
        comparison,
        axis,
        subjectPlan,
        referencePlan,
        subjectHasTrace,
        referenceHasTrace,
        showRateLanes,
        traceCount,
        survivingTrace,
        hasChart
    } = comparisonState;
    const copy = COMPARE_COPY[comparison.pour.verdict];
    const accent = historicalAccent(subject.record.accent);

    return (
        <YStack flex={1} backgroundColor={palette.base}>
            <ScreenHeader title="Compare" onBack={() => router.back()} />
            {/* Plus the inset, so the end of the comparison scrolls clear of
                the Android navigation bar and the iOS home indicator. */}
            <ScrollView testID="compare-scroll"
                        contentContainerStyle={{paddingBottom: 24 + bottomInset, gap: 12}}>
                <YStack paddingHorizontal={SCREEN_PADDING} gap="$3">
                    <HistoricalColourNotice accent={subject.record.accent}/>
                    <HistoricalColourNotice accent={reference.record.accent}/>
                    <Text color={palette.dim} fontSize={13} numberOfLines={1}>
                        {subject.record.recipeName}
                    </Text>

                    <XStack alignItems="flex-start" justifyContent="space-between" gap="$3">
                        <YStack flex={1} gap="$1">
                            <YStack alignSelf="flex-start" borderRadius="$10"
                                    paddingHorizontal="$3" paddingVertical="$2"
                                    backgroundColor={palette.raised}
                                    borderWidth={1}
                                    borderColor={palette[copy.tone]}>
                                <DotMatrixText fontSize={11} weight="bold"
                                               letterSpacing={1.2}
                                               color={palette[copy.tone]}>
                                    {copy.chip}
                                </DotMatrixText>
                            </YStack>
                            <Text color={palette.dim} fontSize={13}>
                                {comparison.pour.why}
                            </Text>
                        </YStack>
                        <XStack gap="$2" flexShrink={0}>
                            <ModeButton
                                active={mode === "overlay"}
                                label="OVERLAY"
                                accessibilityLabel="Show the brews overlaid"
                                onPress={() => setMode("overlay")}
                            />
                            <ModeButton
                                active={mode === "separate"}
                                label="SEPARATE"
                                accessibilityLabel="Show the brews separately"
                                onPress={() => setMode("separate")}
                            />
                        </XStack>
                    </XStack>

                    <XStack justifyContent="space-between" gap="$3">
                        <BrewKey label="THIS BREW" record={subject.record}
                                 colour={appearance.recipe(accent).ink} />
                        <BrewKey label="THAT BREW" record={reference.record}
                                 colour={referenceColour} />
                    </XStack>
                    <Button accessibilityRole="button"
                            accessibilityLabel="Swap which brew leads"
                            chromeless
                            onPress={swap}>
                        <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.2}
                                       color={palette.dim}>
                            SWAP
                        </DotMatrixText>
                    </Button>

                    {comparison.drift.grade !== "none" && (
                        <YStack testID="compare-drift" gap="$1" padding="$3"
                                borderRadius="$5" backgroundColor={palette.surface}
                                borderWidth={1} borderColor={palette.warn}>
                            <DotMatrixText fontSize={11} weight="bold"
                                           letterSpacing={1.2} color={palette.warn}>
                                PLAN CHANGED
                            </DotMatrixText>
                            <Text color={palette.dim} fontSize={13}>
                                {compareDriftSentence(
                                    comparison.drift.grade,
                                    comparison.drift.fields
                                )}
                            </Text>
                        </YStack>
                    )}

                    {survivingTrace !== null && (
                        <YStack gap="$2">
                            <Text color={palette.warn} fontSize={13}>
                                {COMPARE_DEGRADED.one}
                            </Text>
                        </YStack>
                    )}
                    {traceCount === 0 && (
                        <Text color={palette.warn} fontSize={13}>
                            {COMPARE_DEGRADED.both}
                        </Text>
                    )}

                    {hasChart && (
                        <YStack testID="compare-chart" gap="$2">
                            {mode === "overlay" ? (
                                <CompareTrace
                                    subject={subject.samples}
                                    reference={reference.samples}
                                    accent={accent}
                                    verdict={comparison.pour.verdict}
                                    width={chartWidth}
                                    height={CHART_HEIGHT}
                                    maxT={axis.maxT}
                                    maxV={axis.maxV}
                                    subjectPlan={subjectPlan}
                                    referencePlan={referencePlan}
                                    subjectPauses={axis.subjectPauses}
                                    referencePauses={axis.referencePauses}
                                />
                            ) : (
                                <YStack gap="$2">
                                    {subjectHasTrace && (
                                        <YStack testID="compare-lane-a"
                                                accessible accessibilityRole="image"
                                                accessibilityLabel={
                                                    traceLaneLabel(
                                                        "This",
                                                        showRateLanes,
                                                        subject.record.startedAt
                                                    )
                                                }>
                                            <BrewTrace
                                                compact
                                                pours={axis.subjectPours}
                                                samples={subject.samples}
                                                accent={accent}
                                                width={chartWidth}
                                                height={LANE_HEIGHT}
                                                plannedSeconds={plannedSeconds(axis.subjectPours)}
                                                axis={{maxT: axis.maxT, maxV: axis.maxV}}
                                                pauseIntervals={axis.subjectPauses}
                                            />
                                            {showRateLanes && (
                                                <CompareRateLane
                                                    testID="compare-rate-subject"
                                                    series={axis.subjectRate}
                                                    accent={accent}
                                                    width={chartWidth}
                                                    maxT={axis.maxT}
                                                    maxRate={axis.maxRate}
                                                />
                                            )}
                                        </YStack>
                                    )}
                                    <SeparateCupGap
                                        runs={comparison.cupGapRuns}
                                        width={chartWidth}
                                        maxT={axis.maxT}
                                        colour={appearance.recipe(accent).cupInk}
                                    />
                                    {referenceHasTrace && (
                                        <YStack testID="compare-lane-b"
                                                accessible accessibilityRole="image"
                                                accessibilityLabel={
                                                    traceLaneLabel(
                                                        "That",
                                                        showRateLanes,
                                                        reference.record.startedAt
                                                    )
                                                }>
                                            <BrewTrace
                                                compact
                                                pours={axis.referencePours}
                                                samples={reference.samples}
                                                accent={accent}
                                                role="reference"
                                                width={chartWidth}
                                                height={LANE_HEIGHT}
                                                plannedSeconds={plannedSeconds(axis.referencePours)}
                                                axis={{maxT: axis.maxT, maxV: axis.maxV}}
                                                pauseIntervals={axis.referencePauses}
                                            />
                                            {showRateLanes && (
                                                <CompareRateLane
                                                    testID="compare-rate-reference"
                                                    series={axis.referenceRate}
                                                    accent={accent}
                                                    width={chartWidth}
                                                    maxT={axis.maxT}
                                                    maxRate={axis.maxRate}
                                                    role="reference"
                                                />
                                            )}
                                        </YStack>
                                    )}
                                </YStack>
                            )}
                        </YStack>
                    )}

                    <CompareTable rows={comparison.rows} accent={accent}
                                  beverageKinds={[subject.record.beverageKind,
                                      reference.record.beverageKind]}/>

                    <TeaCompareCycles record={subject.record} label="THIS BREW · TEA CYCLES"
                                      testID="compare-tea-this" accent={appearance.recipe(accent).ink}/>
                    <TeaCompareCycles record={reference.record} label="THAT BREW · TEA CYCLES"
                                      testID="compare-tea-that" accent={referenceColour}/>

                    <XStack gap="$3">
                        <YStack flex={1}>
                            <JudgementReadout label="THIS BREW" record={subject.record}
                                              colour={appearance.recipe(accent).ink} />
                        </YStack>
                        <YStack flex={1}>
                            <JudgementReadout label="THAT BREW" record={reference.record}
                                              colour={referenceColour} />
                        </YStack>
                    </XStack>
                </YStack>
            </ScrollView>
        </YStack>
    );
}
