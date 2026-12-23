import React from "react";
import {Pressable} from "react-native";
import {Text, XStack, YStack} from "tamagui";
import DotIcon from "@/components/DotIcon";
import DotMatrixText, {dotMatrixTextProps} from "@/components/DotMatrixText";
import {useAppearance} from "@/hooks/useAppearance";
import {useMachineControls} from "@/hooks/useMachineControls";
import {useMachineSettingSupport} from "@/hooks/useMachineSetting";
import type MachineControls from "@/library/machine/MachineControls";
import type {ControlIdentity, ControlSnapshot, SettingId} from "@/library/machine/controlModel";
import {MACHINE_SETTING_GROUPS, MACHINE_SETTING_TITLES, settingValueLabel} from "@/library/machine/settingEditor";

/** Task 9 navigation contract: one saved machine id and one typed setting. */
export function machineSettingRoute(machineId: string, setting: SettingId) {
    return {pathname: "/machineSetting" as const, params: {machineId, setting}};
}

function SettingRow({identity, id, controls, snapshot, onSelect}: {
    identity: ControlIdentity; id: SettingId; controls: MachineControls; snapshot: ControlSnapshot;
    onSelect: (id: SettingId) => void;
}) {
    const {palette} = useAppearance();
    const support = useMachineSettingSupport(controls, identity, id);
    const value = support.reading === "unavailable" ? null : snapshot.settings?.[id] ?? null;
    const rule = support.policy[id];
    const unit = rule && "min" in rule ? rule.unit : undefined;
    const hasRange = rule !== undefined && "min" in rule;
    const summary = value === null
        ? (support.unavailable === null ? "Not read yet · tap to read" : "Unavailable · missing qualified readback")
        : `${support.reading === "last-known" ? "Last known · " : ""}${settingValueLabel(value)}${unit ? ` ${unit}` : ""}`;

    const subtitle = value === null
        ? (support.unavailable !== null
            ? "Unavailable · missing qualified readback"
            : (hasRange ? `Not read yet · Range ${rule.min}–${rule.max}` : "Not read yet · tap to read"))
        : support.reading === "last-known"
            ? (hasRange ? `Last known · Range ${rule.min}–${rule.max}` : "Last known")
            : hasRange
                ? `Range ${rule.min}–${rule.max}${unit ? ` ${unit}` : ""}`
                : "Connected";

    const badgeText = value === null
        ? "—"
        : `${settingValueLabel(value)}${unit ? ` ${unit.toUpperCase()}` : ""}`;
    const badgeColor = value === null
        ? palette.muted
        : support.reading === "last-known"
            ? palette.dim
            : palette.text;

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${MACHINE_SETTING_TITLES[id]}: ${summary}`}
            onPress={() => onSelect(id)}
            style={({pressed}) => ({transform: [{scale: pressed ? 0.98 : 1}]})}>
            <XStack alignItems="center" justifyContent="space-between" gap="$3"
                    minHeight={48} paddingVertical="$3" paddingHorizontal="$4">
                <YStack flex={1} minWidth={0} gap="$1">
                    <Text fontSize={16} color={palette.text}>{MACHINE_SETTING_TITLES[id]}</Text>
                    <Text fontSize={12.5} color={palette.dim}>{subtitle}</Text>
                </YStack>
                <XStack alignItems="center" gap="$2.5">
                    <DotMatrixText fontSize={14} weight="bold" color={badgeColor}>
                        {badgeText}
                    </DotMatrixText>
                    <XStack style={{transform: [{rotate: "180deg"}]}}>
                        <DotIcon name="back" size={14} color={palette.dim}/>
                    </XStack>
                </XStack>
            </XStack>
        </Pressable>
    );
}

export type SettingGroups = readonly (typeof MACHINE_SETTING_GROUPS)[number][];

/** Summary only: mounting this list never reads, connects, switches or applies. */
export default function MachineSettingsList({identity, onSelect, controls: injected, groups = MACHINE_SETTING_GROUPS}: {
    identity: ControlIdentity; onSelect: (id: SettingId) => void; controls?: MachineControls;
    /** Which groups to list, where they are divided over two columns. */
    groups?: SettingGroups;
}) {
    const {palette} = useAppearance();
    const {controls, snapshot} = useMachineControls(injected);
    return (
        <YStack gap="$4">
            {groups.map(group => (
                <YStack key={group.title} gap="$2">
                    <Text accessibilityRole="header" textTransform="uppercase" color={palette.dim}
                          {...dotMatrixTextProps({fontSize: 11, weight: "bold", letterSpacing: 1.6})}>
                        {group.title}
                    </Text>
                    <YStack backgroundColor={palette.surface} borderRadius="$5" overflow="hidden">
                        {group.ids.map((id, index) => (
                            <React.Fragment key={id}>
                                {index > 0 && <YStack height={1} backgroundColor={palette.line}/>}
                                <SettingRow id={id} identity={identity}
                                            controls={controls} snapshot={snapshot} onSelect={onSelect}/>
                            </React.Fragment>
                        ))}
                    </YStack>
                </YStack>
            ))}
        </YStack>
    );
}
