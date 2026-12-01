import React, {useId} from "react";
import {Pressable, StyleSheet, View} from "react-native";
import Svg, {Circle, Defs, Pattern, Rect} from "react-native-svg";
import {Button, Text, XStack, YStack} from "tamagui";

import DotMatrixCadenceStrip from "@/components/DotMatrixCadenceStrip";
import DotMatrixText from "@/components/DotMatrixText";
import {ToolActionButton, ToolFieldsScroller, ToolNoticeBanner, usableNumericPolicy} from "@/components/MachineControlReadout";
import Stepper from "@/components/Stepper";
import {mix} from "@/constants/colors";
import {useAppearance} from "@/hooks/useAppearance";
import type {MachineSettingsSupport} from "@/library/machine/MachineControls";
import type {
    ControlPhase,
    NumericSettingPolicy,
    SettingEditorState,
    SettingId,
    SettingPolicy,
    SettingValues
} from "@/library/machine/controlModel";
import {MACHINE_SETTING_TITLES, settingValueLabel} from "@/library/machine/settingEditor";

type NumericSettingId = "brightness" | "pourRadius" | "vibrationAmplitude";
type ChoiceSettingId = Exclude<SettingId, NumericSettingId>;

type Props = {
    draft: SettingEditorState;
    policy: SettingPolicy;
    reading: MachineSettingsSupport["reading"];
    current: SettingValues[keyof SettingValues] | null;
    editable: boolean;
    canApply: boolean;
    pending: boolean;
    readingInFlight?: boolean;
    applyingInFlight?: boolean;
    hasPendingChange?: boolean;
    applied: boolean;
    unavailable: string | null;
    error: string | null;
    recoverable: boolean;
    reconnectable: boolean;
    onChange: (draft: SettingEditorState) => void;
    onChooseCurrent?: () => void;
    onRead: () => void;
    onApply: () => void;
    onRecover: () => void;
    onReconnect: () => void;
};

function isNumericSetting(id: SettingId): id is NumericSettingId {
    return id === "brightness" || id === "pourRadius" || id === "vibrationAmplitude";
}

function formatNumericDisplay(value: number | null, unit?: string): string {
    if (value === null) return "Unavailable";
    return unit ? `${value} ${unit}` : String(value);
}

function numericGuidanceCopy(id: NumericSettingId, rule: NumericSettingPolicy | null): string {
    if (!usableNumericPolicy(rule)) {
        return "Valid bounds unavailable without a qualified machine profile.";
    }
    const unitSuffix = rule.unit ? ` ${rule.unit}` : "";
    const rangeClause = `Valid range ${rule.min}–${rule.max}${unitSuffix} in steps of ${rule.step}.`;
    switch (id) {
        case "pourRadius":
            return `${rangeClause} Higher values widen the circular pour path; changes require Apply.`;
        case "vibrationAmplitude":
            return `${rangeClause} Adjusts agitation intensity; changes require Apply.`;
        case "brightness":
            return `${rangeClause} Adjusts the machine display brightness; changes require Apply.`;
    }
}

function settingBadge({
    applyingInFlight,
    readingInFlight,
    recoverable,
    reconnectable,
    unavailable,
    hasPendingChange,
    applied,
    reading
}: {
    applyingInFlight: boolean;
    readingInFlight: boolean;
    recoverable: boolean;
    reconnectable: boolean;
    unavailable: string | null;
    hasPendingChange: boolean;
    applied: boolean;
    reading: MachineSettingsSupport["reading"];
}): {label: string; tone: "warn" | "danger" | "success" | "brand" | "muted"} {
    if (applyingInFlight) return {label: "APPLYING…", tone: "warn"};
    if (readingInFlight) return {label: "READING…", tone: "warn"};
    if (recoverable || reconnectable) return {label: "RECONCILE", tone: "danger"};
    if (unavailable !== null) return {label: "OFFLINE", tone: "danger"};
    if (hasPendingChange) return {label: "UNSAVED", tone: "brand"};
    if (applied && reading === "current") return {label: "APPLIED", tone: "success"};
    if (reading === "current") return {label: "SYNCED", tone: "success"};
    if (reading === "last-known") return {label: "LAST KNOWN", tone: "warn"};
    return {label: "UNAVAILABLE", tone: "muted"};
}

function NumericRangeGauge({
    rule,
    displayed,
    current,
    hasPendingChange
}: {
    rule: NumericSettingPolicy;
    displayed: number | null;
    current: number | null;
    hasPendingChange: boolean;
}) {
    const {palette} = useAppearance();
    const uid = useId();
    const patternId = `setting-gauge-${uid.replace(/[^a-zA-Z0-9_-]/g, "")}`;
    const span = rule.max - rule.min;
    const ratio = displayed !== null && span > 0
        ? Math.min(1, Math.max(0, (displayed - rule.min) / span))
        : 0;
    const fillWidth = `${Math.round(ratio * 100)}%` as `${number}%`;
    const currentRatio = hasPendingChange && current !== null && span > 0
        ? Math.min(1, Math.max(0, (current - rule.min) / span))
        : null;
    const currentLeft = currentRatio !== null ? `${Math.round(currentRatio * 100)}%` as `${number}%` : null;
    const unitUpper = rule.unit ? ` ${rule.unit.toUpperCase()}` : "";

    return (
        <YStack testID="setting-range-gauge" gap="$1" marginTop="$1.5">
            <YStack height={14} borderRadius="$3"
                    backgroundColor={mix(palette.surface, palette.text, 0.06)}
                    borderWidth={1}
                    borderColor={mix(palette.surface, palette.text, 0.12)}
                    overflow="hidden"
                    position="relative"
                    accessible={false}
                    importantForAccessibility="no-hide-descendants">
                {ratio > 0 && (
                    <YStack width={fillWidth} height="100%"
                            borderRightWidth={2} borderRightColor={palette.brand}
                            overflow="hidden">
                        <Svg width="100%" height="100%" pointerEvents="none">
                            <Defs>
                                <Pattern id={patternId} width={5} height={5} patternUnits="userSpaceOnUse">
                                    <Circle cx={2} cy={2} r={1.35} fill={palette.brand}/>
                                </Pattern>
                            </Defs>
                            <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${patternId})`}/>
                        </Svg>
                    </YStack>
                )}
                {currentLeft !== null && (
                    <YStack position="absolute" top={0} bottom={0} left={currentLeft}
                            width={2} marginLeft={-1}
                            backgroundColor={palette.text} opacity={0.55}/>
                )}
            </YStack>
            <XStack justifyContent="space-between" alignItems="center">
                <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.1} color={palette.dim}>
                    {`MIN ${rule.min}${unitUpper}`}
                </DotMatrixText>
                <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.1} color={palette.dim}>
                    {`MAX ${rule.max}${unitUpper}`}
                </DotMatrixText>
            </XStack>
        </YStack>
    );
}

function SettingHeroStage({
    id,
    policy,
    reading,
    current,
    draft,
    editable,
    pending,
    readingInFlight,
    applyingInFlight,
    hasPendingChange,
    applied,
    unavailable,
    recoverable,
    reconnectable,
    onRead
}: {
    id: SettingId;
    policy: SettingPolicy;
    reading: MachineSettingsSupport["reading"];
    current: SettingValues[keyof SettingValues] | null;
    draft: SettingEditorState;
    editable: boolean;
    pending: boolean;
    readingInFlight: boolean;
    applyingInFlight: boolean;
    hasPendingChange: boolean;
    applied: boolean;
    unavailable: string | null;
    recoverable: boolean;
    reconnectable: boolean;
    onRead: () => void;
}) {
    const {palette, scheme} = useAppearance();
    const uid = useId();
    const gridId = `setting-dots-${uid.replace(/[^a-zA-Z0-9_-]/g, "")}`;
    const title = MACHINE_SETTING_TITLES[id];
    const numeric = isNumericSetting(id);
    const numericRule = numeric ? (policy[id] ?? null) : null;
    const choices = !numeric ? (policy[id as ChoiceSettingId] ?? null) : null;
    const unit = numeric ? numericRule?.unit : undefined;
    const unitUpper = unit ? ` ${unit.toUpperCase()}` : "";
    const observed = current === null ? "Unavailable"
        : `${settingValueLabel(current)}${unit ? ` ${unit}` : ""}`;

    const kicker = readingInFlight ? "READING MACHINE"
        : reading === "current" ? "CURRENT ON MACHINE"
        : reading === "last-known" ? "LAST KNOWN"
        : "MACHINE VALUE";
    const badge = settingBadge({
        applyingInFlight, readingInFlight, recoverable, reconnectable,
        unavailable, hasPendingChange, applied, reading
    });
    const badgeColour = badge.tone === "warn" ? palette.warn
        : badge.tone === "danger" ? palette.danger
        : badge.tone === "success" ? palette.success
        : badge.tone === "brand" ? palette.brand
        : palette.muted;
    const badgeTextColour = badge.tone === "muted" ? palette.dim : badgeColour;

    const cadencePhase: ControlPhase = pending || readingInFlight ? "applying"
        : recoverable || reconnectable ? "unknown"
        : "closed";

    const footerLeft = numeric
        ? (usableNumericPolicy(numericRule)
            ? `RANGE ${numericRule.min}–${numericRule.max}${unitUpper} · STEP ${numericRule.step}`
            : "RANGE UNAVAILABLE")
        : `OPTIONS · ${(choices ?? []).map(v => settingValueLabel(v)).join(" / ").toUpperCase() || "UNAVAILABLE"}`;

    return (
        <YStack
            testID="setting-hero-stage"
            backgroundColor={palette.surface}
            borderRadius={18}
            paddingHorizontal="$4"
            paddingVertical="$3.5"
            gap="$1"
            style={{
                borderWidth: 1.5,
                borderColor: palette.brand,
                shadowColor: palette.brand,
                shadowOpacity: scheme === "dark" ? 0.18 : 0.08,
                shadowRadius: 16,
                shadowOffset: {width: 0, height: 0}
            }}>
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, {borderRadius: 16, overflow: "hidden"}]}>
                <Svg width="100%" height="100%">
                    <Defs>
                        <Pattern id={gridId} width={10} height={10} patternUnits="userSpaceOnUse">
                            <Circle cx={2.5} cy={2.5} r={1} fill={palette.brand} opacity={0.14}/>
                        </Pattern>
                    </Defs>
                    <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${gridId})`}/>
                </Svg>
            </View>

            <XStack alignItems="flex-start" justifyContent="space-between" gap="$2" flexWrap="wrap">
                <YStack flex={1} minWidth={140} accessible accessibilityRole="text"
                        accessibilityLabel={`${title} ${reading}: ${observed}`} accessibilityLiveRegion="none" gap="$1">
                    <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.2} color={palette.muted}>
                        {kicker}
                    </DotMatrixText>
                    <XStack alignItems="baseline" gap="$1.5" flexWrap="wrap">
                        <DotMatrixText
                            testID="machine-setting-value"
                            fontSize={current !== null ? 54 : 22}
                            weight="extrabold"
                            color={current !== null ? palette.text : palette.muted}
                            style={{flexShrink: 1}}>
                            {current !== null ? settingValueLabel(current) : "—"}
                        </DotMatrixText>
                        {current !== null && unit !== undefined && unit !== "" && (
                            <DotMatrixText fontSize={19} weight="bold" color={palette.brand}>
                                {unit.toUpperCase()}
                            </DotMatrixText>
                        )}
                    </XStack>
                </YStack>

                <XStack testID="setting-status-badge" accessible accessibilityRole="text"
                        accessibilityLabel={badge.label} accessibilityLiveRegion="none"
                        alignItems="center" gap="$1.5">
                    <YStack width={7} height={7} borderRadius={4} backgroundColor={badgeColour}/>
                    <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.4} color={badgeTextColour}>
                        {badge.label}
                    </DotMatrixText>
                </XStack>
            </XStack>

            {numeric && usableNumericPolicy(numericRule) && (
                <NumericRangeGauge
                    rule={numericRule}
                    displayed={typeof draft.proposal === "number" ? draft.proposal
                        : (typeof current === "number" ? current : null)}
                    current={typeof current === "number" ? current : null}
                    hasPendingChange={hasPendingChange}
                />
            )}

            <DotMatrixCadenceStrip phase={cadencePhase}/>

            <XStack justifyContent="space-between" alignItems="center" gap="$2" paddingTop="$1" flexWrap="wrap">
                <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.2} color={palette.dim}>
                    {footerLeft}
                </DotMatrixText>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Read current value"
                    accessibilityState={{disabled: !editable, busy: readingInFlight}}
                    disabled={!editable}
                    onPress={onRead}
                    hitSlop={8}
                    style={({pressed}) => ({
                        minHeight: 32,
                        justifyContent: "center",
                        paddingHorizontal: 6,
                        opacity: !editable ? 0.42 : pressed ? 0.65 : 1
                    })}>
                    <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.4}
                                   color={editable ? palette.brand : palette.muted}>
                        {readingInFlight ? "READING…" : "REFRESH"}
                    </DotMatrixText>
                </Pressable>
            </XStack>
        </YStack>
    );
}

function LockedStepperSkeleton({label, display}: {label: string; display: string}) {
    const {palette} = useAppearance();
    return (
        <XStack
            accessible
            accessibilityRole="text"
            accessibilityLabel={`${label}: ${display}`}
            alignItems="center"
            gap="$1.5"
            backgroundColor={palette.raised}
            borderWidth={1}
            borderColor={palette.line}
            borderRadius="$3"
            padding="$1">
            <YStack width={28} height={26} borderRadius="$2" backgroundColor={palette.control}
                    alignItems="center" justifyContent="center" opacity={0.3}>
                <Text fontSize={15} fontWeight="700" color={palette.text}>-</Text>
            </YStack>
            <DotMatrixText fontSize={13} weight="bold" color={palette.muted}
                           style={{minWidth: 56, textAlign: "center"}}>
                {display}
            </DotMatrixText>
            <YStack width={28} height={26} borderRadius="$2" backgroundColor={palette.control}
                    alignItems="center" justifyContent="center" opacity={0.3}>
                <Text fontSize={15} fontWeight="700" color={palette.text}>+</Text>
            </YStack>
        </XStack>
    );
}

function ProposalDiffRow({
    current,
    proposal,
    unit
}: {
    current: SettingValues[keyof SettingValues] | null;
    proposal: SettingValues[keyof SettingValues];
    unit?: string;
}) {
    const {palette} = useAppearance();
    const unitSuffix = unit ? ` ${unit}` : "";
    const fromLabel = current === null ? "Unconfirmed" : `${settingValueLabel(current)}${unitSuffix}`;
    const toLabel = `${settingValueLabel(proposal)}${unitSuffix}`;
    return (
        <XStack testID="setting-proposal-diff"
                justifyContent="space-between" alignItems="center" gap="$3"
                paddingVertical="$2.5"
                borderTopWidth={1} borderTopColor={palette.line}>
            <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.2} color={palette.muted}>
                PROPOSED CHANGE
            </DotMatrixText>
            <DotMatrixText fontSize={13} weight="bold" color={palette.brand}>
                {`${fromLabel} → ${toLabel}`}
            </DotMatrixText>
        </XStack>
    );
}

function ChoiceProposalControls({
    options,
    selectedChoice,
    editable,
    onSelect
}: {
    options: readonly SettingValues[ChoiceSettingId][];
    selectedChoice: SettingValues[ChoiceSettingId] | null;
    editable: boolean;
    onSelect: (value: SettingValues[ChoiceSettingId]) => void;
}) {
    const {palette, onBrand} = useAppearance();
    return (
        <YStack gap="$2" paddingVertical="$3">
            <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.2} color={palette.muted}>
                SELECT VALUE
            </DotMatrixText>
            <XStack flexWrap="wrap" gap="$2">
                {options.map((value) => {
                    const selected = selectedChoice === value;
                    const ink = selected ? onBrand.text : palette.text;
                    return (
                        <Button
                            key={String(value)}
                            accessibilityRole="button"
                            accessibilityState={{selected, disabled: !editable}}
                            disabled={!editable}
                            flex={1}
                            minWidth={84}
                            minHeight={42}
                            height="auto"
                            paddingHorizontal="$2.5"
                            paddingVertical="$2"
                            borderRadius="$3"
                            opacity={!editable && !selected ? 0.36 : 1}
                            backgroundColor={selected ? palette.brandFill : palette.control}
                            color={ink}
                            onPress={() => onSelect(value)}>
                            {settingValueLabel(value)}
                        </Button>
                    );
                })}
            </XStack>
        </YStack>
    );
}

function SettingParameterDeck({
    draft,
    policy,
    reading,
    current,
    editable,
    readingInFlight,
    hasPendingChange,
    onChange
}: Pick<Props, "draft" | "policy" | "reading" | "current" | "editable" | "onChange"> & {
    readingInFlight: boolean;
    hasPendingChange: boolean;
}) {
    const {palette} = useAppearance();
    const title = MACHINE_SETTING_TITLES[draft.id];

    if (isNumericSetting(draft.id)) {
        const numericId = draft.id;
        const numericRule = policy[numericId] ?? null;
        const unit = numericRule?.unit;
        const unitUpper = unit ? ` ${unit.toUpperCase()}` : "";
        const usable = usableNumericPolicy(numericRule);
        const activeValue = typeof draft.proposal === "number"
            ? draft.proposal
            : (reading === "current" && typeof current === "number" ? current : null);
        const sub = usable
            ? `RANGE ${numericRule.min}–${numericRule.max}${unitUpper} · STEP ${numericRule.step}`
            : "NO QUALIFIED RANGE";
        const display = formatNumericDisplay(activeValue, unit);

        return (
            <YStack
                testID="setting-parameter-deck"
                backgroundColor={palette.surface}
                borderWidth={1}
                borderColor={palette.line}
                borderRadius={16}
                paddingHorizontal="$3.5"
                opacity={readingInFlight ? 0.55 : 1}>
                <XStack justifyContent="space-between" alignItems="center" gap="$3" paddingVertical="$3">
                    <YStack flex={1} minWidth={0} gap="$0.5">
                        <Text fontSize={14.5} fontWeight="600" color={palette.text}>{title}</Text>
                        <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.1} color={palette.muted}>
                            {sub}
                        </DotMatrixText>
                    </YStack>
                    {editable && activeValue !== null && usable ? (
                        <Stepper label={title} value={activeValue} unit={numericRule.unit}
                                 {...numericRule} snapToStep
                                 onChange={(proposal) => onChange({id: numericId, proposal} as SettingEditorState)}/>
                    ) : (
                        <LockedStepperSkeleton label={title} display={display}/>
                    )}
                </XStack>

                {editable && !usable && (
                    <Text fontSize={12.5} color={palette.muted} paddingBottom="$2.5">
                        {`${title} control is unavailable: no qualified range.`}
                    </Text>
                )}

                {hasPendingChange && draft.proposal !== null && (
                    <ProposalDiffRow current={current} proposal={draft.proposal} unit={unit}/>
                )}

                <YStack gap="$1" paddingVertical="$2.5" borderTopWidth={1} borderTopColor={palette.line}>
                    <Text fontSize={12.5} lineHeight={18} color={palette.dim}>
                        {numericGuidanceCopy(numericId, numericRule)}
                    </Text>
                    {!numericRule?.unit && (
                        <Text fontSize={12} color={palette.muted}>
                            No physical unit has been qualified.
                        </Text>
                    )}
                </YStack>
            </YStack>
        );
    }

    const choiceId = draft.id as ChoiceSettingId;
    const options = (policy[choiceId] ?? []) as readonly SettingValues[ChoiceSettingId][];
    const selectedChoice = (draft.proposal ?? (reading === "current" ? current : null)) as SettingValues[ChoiceSettingId] | null;

    return (
        <YStack
            testID="setting-parameter-deck"
            backgroundColor={palette.surface}
            borderWidth={1}
            borderColor={palette.line}
            borderRadius={16}
            paddingHorizontal="$3.5"
            opacity={readingInFlight ? 0.55 : 1}>
            <ChoiceProposalControls
                options={options}
                selectedChoice={selectedChoice}
                editable={editable}
                onSelect={(value) => onChange({id: choiceId, proposal: value} as SettingEditorState)}
            />

            {hasPendingChange && draft.proposal !== null && (
                <ProposalDiffRow current={current} proposal={draft.proposal}/>
            )}

            {(choiceId === "temperatureUnit" || choiceId === "weightUnit") && (
                <YStack paddingVertical="$2.5" borderTopWidth={1} borderTopColor={palette.line}>
                    <Text fontSize={12.5} lineHeight={18} color={palette.dim}>
                        Changes only the machine’s display unit. App display preferences stay unchanged.
                    </Text>
                </YStack>
            )}
        </YStack>
    );
}

/** Machine readings and local proposals are deliberately separate surfaces. */
export default function MachineSettingEditor({
    draft,
    policy,
    reading,
    current,
    editable,
    canApply,
    pending,
    readingInFlight = false,
    applyingInFlight = false,
    hasPendingChange: suppliedHasPendingChange,
    applied,
    unavailable,
    error,
    recoverable,
    reconnectable,
    onChange,
    onRead,
    onApply,
    onRecover,
    onReconnect
}: Props) {
    const {palette, onBrand} = useAppearance();
    const hasPendingChange = suppliedHasPendingChange
        ?? (draft.proposal !== null && (reading !== "current" || draft.proposal !== current));
    const unit = isNumericSetting(draft.id) ? policy[draft.id]?.unit : undefined;
    const busyOrReading = pending || readingInFlight;
    const applyDisabled = !canApply || busyOrReading;

    const applyLabel = applyingInFlight
        ? "APPLYING…"
        : readingInFlight
            ? "READING…"
            : canApply && draft.proposal !== null
                ? `APPLY ${settingValueLabel(draft.proposal).toUpperCase()}${unit ? ` ${unit.toUpperCase()}` : ""}`
                : "APPLY";

    return (
        <YStack gap="$2" flex={1} minHeight={0}>
            <ToolFieldsScroller testID="machine-setting-fields" variant="full">
                <YStack gap="$3" paddingBottom="$4">
                    <SettingHeroStage
                        id={draft.id}
                        policy={policy}
                        reading={reading}
                        current={current}
                        draft={draft}
                        editable={editable}
                        pending={pending}
                        readingInFlight={readingInFlight}
                        applyingInFlight={applyingInFlight}
                        hasPendingChange={hasPendingChange}
                        applied={applied}
                        unavailable={unavailable}
                        recoverable={recoverable}
                        reconnectable={reconnectable}
                        onRead={onRead}
                    />

                    {error !== null && (
                        <ToolNoticeBanner testID="setting-error-banner" variant="full" tone="danger"
                                          kicker="SETTING ERROR" message={error}/>
                    )}

                    {unavailable !== null && (
                        <ToolNoticeBanner testID="setting-unavailable-banner" variant="full" tone="muted"
                                          kicker="UNAVAILABLE" message={unavailable}/>
                    )}

                    {recoverable && (
                        <ToolActionButton variant="full" emphasis="primary"
                                          label="Reconcile connected machine"
                                          disabled={pending} busy={pending} onPress={onRecover}/>
                    )}

                    {reconnectable && (
                        <YStack gap="$2">
                            <ToolNoticeBanner variant="full" tone="warn" kicker="CONNECTION LOST"
                                              message="Reconnect only this machine to inspect the uncertain setting. Read and Apply are never replayed."/>
                            <ToolActionButton variant="full" emphasis="primary"
                                              label="Reconnect named machine"
                                              disabled={pending} busy={pending} onPress={onReconnect}/>
                        </YStack>
                    )}

                    {applied && reading === "current" && !hasPendingChange && (
                        <XStack testID="setting-applied-banner" accessible accessibilityRole="text"
                                gap="$2" alignItems="center" paddingHorizontal="$3" paddingVertical="$2.5"
                                borderRadius="$4"
                                backgroundColor={mix(palette.surface, palette.success, 0.12)}
                                borderWidth={1}
                                borderColor={mix(palette.line, palette.success, 0.5)}>
                            <YStack width={7} height={7} borderRadius={4} backgroundColor={palette.success}/>
                            <YStack flex={1} gap="$0.5">
                                <DotMatrixText fontSize={11} weight="bold" letterSpacing={1.4} color={palette.success}>
                                    APPLIED
                                </DotMatrixText>
                                <Text fontSize={13} color={palette.text}>
                                    Applied · confirmed by fresh matching machine readback.
                                </Text>
                            </YStack>
                        </XStack>
                    )}

                    <SettingParameterDeck
                        draft={draft}
                        policy={policy}
                        reading={reading}
                        current={current}
                        editable={editable}
                        readingInFlight={readingInFlight}
                        hasPendingChange={hasPendingChange}
                        onChange={onChange}
                    />

                    {draft.id === "waterSource" && (
                        <ToolNoticeBanner testID="setting-water-source-note" variant="full" tone="warn"
                                          kicker="PHYSICAL SUPPLY"
                                          message="Tank uses the machine’s refillable water tank. Plumbed supply uses an actual connected water line. Check the machine’s physical water supply before Apply; this does not connect plumbing or refill the tank."/>
                    )}
                </YStack>
            </ToolFieldsScroller>

            <YStack gap="$2" paddingTop="$3" style={{borderTopWidth: 1, borderTopColor: palette.line}}>
                {busyOrReading && (
                    <Text fontSize={12} color={palette.muted} textAlign="center">
                        Waiting for qualified machine readback…
                    </Text>
                )}
                <Button
                    accessibilityRole="button"
                    accessibilityLabel="Apply"
                    disabled={applyDisabled}
                    accessibilityState={{busy: busyOrReading, disabled: applyDisabled}}
                    onPress={onApply}
                    minHeight={48}
                    height="auto"
                    padding="$3"
                    borderRadius="$4"
                    opacity={applyDisabled ? 0.48 : 1}
                    backgroundColor={palette.brandFill}
                    color={onBrand.text}>
                    <DotMatrixText fontSize={13} weight="extrabold" letterSpacing={1.8} color={onBrand.text}>
                        {applyLabel}
                    </DotMatrixText>
                </Button>
            </YStack>
        </YStack>
    );
}
