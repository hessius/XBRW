import {useEffect, useRef, useState, useSyncExternalStore} from "react";
import type MachineControls from "@/library/machine/MachineControls";
import type {ControlIdentity, ControlSnapshot, SettingEditorState, SettingId} from "@/library/machine/controlModel";
import {validateSetting} from "@/library/machine/controlModel";
import {applySettingProposal, emptySettingEditor} from "@/library/machine/settingEditor";

type SettingOperation = "read" | "apply" | "recover" | "reconnect";

export function useMachineSettingSupport(controls: MachineControls, identity: ControlIdentity, id: SettingId) {
    const {deviceId, serial} = identity;
    return useSyncExternalStore(
        controls.subscribeToolSupport,
        () => controls.describeSettings({deviceId, serial}, id),
        () => controls.describeSettings({deviceId, serial}, id)
    );
}

/** Drafts belong to an identity/setting-keyed screen, not the shared controller. */
export function useMachineSetting(
    identity: ControlIdentity, id: SettingId, controls: MachineControls, snapshot: ControlSnapshot
) {
    const support = useMachineSettingSupport(controls, identity, id);
    const routeKey = `${identity.deviceId}\0${identity.serial ?? ""}\0${id}`;
    const [draftState, setDraftState] = useState<{key: string; value: SettingEditorState}>(() => ({
        key: routeKey,
        value: emptySettingEditor(id)
    }));
    const [errorState, setErrorState] = useState<{key: string; message: string} | null>(null);
    const [appliedKey, setAppliedKey] = useState<string | null>(null);
    const [pendingKey, setPendingKey] = useState<string | null>(null);
    const [operationState, setOperationState] = useState<{key: string; op: SettingOperation} | null>(null);
    const [settledAutoReadKey, setSettledAutoReadKey] = useState<string | null>(null);
    const busy = useRef(false);
    const mounted = useRef(true);
    const latestKey = useRef(routeKey);
    const autoReadFor = useRef<string | null>(null);

    useEffect(() => {
        latestKey.current = routeKey;
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, [routeKey]);

    useEffect(() => {
        const targetKey = `${identity.deviceId}\0${identity.serial ?? ""}\0${id}`;
        if (autoReadFor.current === targetKey) return;
        if (support.unavailable !== null || snapshot.phase !== "closed" || busy.current) return;
        autoReadFor.current = targetKey;
        const target = {deviceId: identity.deviceId, serial: identity.serial};
        void (async () => {
            busy.current = true;
            try {
                const latestSupport = controls.describeSettings(target, id);
                if (latestSupport.unavailable === null && controls.getSnapshot().phase === "closed") {
                    await controls.readSettings(target, id);
                }
            } catch (caught) {
                if (mounted.current && latestKey.current === targetKey) {
                    setErrorState({
                        key: targetKey,
                        message: caught instanceof Error ? caught.message : "Machine setting operation failed."
                    });
                }
            } finally {
                busy.current = false;
                if (mounted.current && latestKey.current === targetKey) {
                    setSettledAutoReadKey(targetKey);
                }
            }
        })();
    }, [controls, id, identity.deviceId, identity.serial, pendingKey, snapshot.phase, support.unavailable]);

    const draft = draftState.key === routeKey ? draftState.value : emptySettingEditor(id);
    const error = errorState?.key === routeKey ? errorState.message : null;
    const applied = appliedKey === routeKey;
    const pending = pendingKey === routeKey;
    const operation = operationState?.key === routeKey ? operationState.op : null;

    const current = support.reading === "unavailable" ? null : snapshot.settings?.[id] ?? null;
    const autoReading = support.unavailable === null
        && snapshot.phase === "closed"
        && settledAutoReadKey !== routeKey
        && error === null
        && !pending;
    const readingInFlight = operation === "read"
        || autoReading
        || (snapshot.phase === "applying" && snapshot.applyingSetting === id && operation !== "apply");
    const applyingInFlight = operation === "apply" && pending;
    const busyNow = pending
        || autoReading
        || (snapshot.phase === "applying" && snapshot.applyingSetting === id);
    const editable = !busyNow && snapshot.phase === "closed" && support.unavailable === null;

    let valid = false;
    try {
        if (draft.proposal !== null) {
            validateSetting(draft.id, draft.proposal, support.policy);
            valid = true;
        }
    } catch { /* A missing or invalid qualification cannot enable Apply. */ }

    const hasPendingChange = draft.proposal !== null && draft.proposal !== current;

    async function perform(op: SettingOperation, action: () => Promise<void>, applying = false): Promise<void> {
        if (busy.current) return;
        const activeKey = routeKey;
        busy.current = true;
        setPendingKey(activeKey);
        setOperationState({key: activeKey, op});
        setErrorState(curr => curr?.key === activeKey ? null : curr);
        setAppliedKey(curr => curr === activeKey ? null : curr);
        try {
            await action();
            if (applying && mounted.current && latestKey.current === activeKey) {
                setAppliedKey(activeKey);
                setDraftState({key: activeKey, value: emptySettingEditor(id)});
            }
        } catch (caught) {
            if (mounted.current && latestKey.current === activeKey) {
                setErrorState({
                    key: activeKey,
                    message: caught instanceof Error ? caught.message : "Machine setting operation failed."
                });
            }
        } finally {
            busy.current = false;
            if (mounted.current) {
                setPendingKey(curr => curr === activeKey ? null : curr);
                setOperationState(curr => curr?.key === activeKey ? null : curr);
            }
        }
    }

    function change(next: SettingEditorState): void {
        if (!editable || next.id !== id) return;
        setDraftState({key: routeKey, value: next});
        setAppliedKey(curr => curr === routeKey ? null : curr);
        setErrorState(curr => curr?.key === routeKey ? null : curr);
    }

    return {
        support, draft, current, change, editable,
        pending: busyNow,
        readingInFlight,
        applyingInFlight,
        hasPendingChange,
        applied, error,
        canApply: editable && valid && support.reading === "current" && hasPendingChange,
        read: () => {
            if (!editable) return;
            autoReadFor.current = routeKey;
            setSettledAutoReadKey(routeKey);
            void perform("read", () => controls.readSettings(identity, id));
        },
        apply: () => {
            if (editable && valid && support.reading === "current" && hasPendingChange) {
                autoReadFor.current = routeKey;
                setSettledAutoReadKey(routeKey);
                void perform("apply", () => applySettingProposal(controls, identity, draft), true);
            }
        },
        recover: () => {
            if (support.recoverable) {
                autoReadFor.current = routeKey;
                setSettledAutoReadKey(routeKey);
                void perform("recover", () => controls.recover());
            }
        },
        reconnect: () => {
            if (support.reconnectable) {
                autoReadFor.current = routeKey;
                setSettledAutoReadKey(routeKey);
                void perform("reconnect", () => controls.reconnectTool(identity, null));
            }
        }
    };
}
