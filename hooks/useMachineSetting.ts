import {useEffect, useRef, useState, useSyncExternalStore} from "react";
import type MachineControls from "@/library/machine/MachineControls";
import type {ControlIdentity, ControlSnapshot, SettingEditorState, SettingId} from "@/library/machine/controlModel";
import {validateSetting} from "@/library/machine/controlModel";
import {applySettingProposal, emptySettingEditor, proposeReading} from "@/library/machine/settingEditor";

type SettingOperation = "read" | "apply" | "recover" | "reconnect" | null;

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
    const [draft, setDraft] = useState<SettingEditorState>(() => emptySettingEditor(id));
    const [error, setError] = useState<string | null>(null);
    const [applied, setApplied] = useState(false);
    const [pending, setPending] = useState(false);
    const [operation, setOperation] = useState<SettingOperation>(null);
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
        if (support.unavailable !== null || snapshot.phase !== "closed") return;
        autoReadFor.current = targetKey;
        const target = {deviceId: identity.deviceId, serial: identity.serial};
        void (async () => {
            if (busy.current) {
                await Promise.resolve();
                if (mounted.current && latestKey.current === targetKey) {
                    setSettledAutoReadKey(targetKey);
                }
                return;
            }
            busy.current = true;
            try {
                const latestSupport = controls.describeSettings(target, id);
                if (latestSupport.unavailable === null && controls.getSnapshot().phase === "closed") {
                    await controls.readSettings(target, id);
                }
            } catch (caught) {
                if (mounted.current && latestKey.current === targetKey) {
                    setError(caught instanceof Error ? caught.message : "Machine setting operation failed.");
                }
            } finally {
                busy.current = false;
                if (mounted.current && latestKey.current === targetKey) {
                    setSettledAutoReadKey(targetKey);
                }
            }
        })();
    }, [controls, id, identity.deviceId, identity.serial, snapshot.phase, support.unavailable]);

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

    const hasPendingChange = draft.proposal !== null
        && (support.reading !== "current" || draft.proposal !== current);

    async function perform(op: Exclude<SettingOperation, null>, action: () => Promise<void>, applying = false): Promise<void> {
        if (busy.current) return;
        const activeKey = routeKey;
        busy.current = true;
        setPending(true);
        setOperation(op);
        setError(null);
        setApplied(false);
        try {
            await action();
            if (applying && mounted.current && latestKey.current === activeKey) setApplied(true);
        } catch (caught) {
            if (mounted.current && latestKey.current === activeKey) {
                setError(caught instanceof Error ? caught.message : "Machine setting operation failed.");
            }
        } finally {
            busy.current = false;
            if (mounted.current && latestKey.current === activeKey) {
                setPending(false);
                setOperation(null);
            }
        }
    }

    function change(next: SettingEditorState): void {
        if (!editable || next.id !== id) return;
        setDraft(next);
        setApplied(false);
        setError(null);
    }

    function chooseCurrent(): void {
        if (!editable || support.reading !== "current" || snapshot.settings === null) return;
        change(proposeReading(id, snapshot.settings));
    }

    return {
        support, draft, current, change, chooseCurrent, editable,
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
