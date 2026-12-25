import {usePane} from "@/hooks/usePane";
import {activateSavedMachine, loadSavedMachines} from "@/library/machine/savedMachineSettings";

import {quiet} from "./quiet";
import {sharedSettings, useSetting} from "./settings";

const nothing = () => {};
const support = {bound: false, supported: false};
const settingSupport = {
    policy: {}, unavailable: null, reason: null, reading: "current", readingReason: null,
    recoverable: false, reconnectable: false
};
const snapshot = {identity: null, tool: null, phase: "closed", error: null};

const machines = new Map();
const machineFor = (id) => quiet({
    info: null, infoAt: 0, linkHistory: [], linkedDeviceId: id, isListenOnly: false,
    isConnected: () => true, onLink: () => nothing, onPhase: () => nothing,
    frameLogSince: () => "", askHowItIsDoing: async () => false, mayStillBeBrewing: () => false
});
const controls = quiet({
    subscribe: () => nothing, getSnapshot: () => snapshot,
    subscribeToolSupport: () => nothing, describeTool: () => support,
    describeSettings: () => settingSupport,
    closeInBackground: async () => {}
});
const link = {
    status: "connected", error: null,
    connect: async () => {}, forget: nothing, forgetMachine: nothing, choose: async () => {},
    add: async () => {}, keepMachineInUse: nothing, changeBlocker: null, busy: null,
    canOpenSettings: false, openSettings: nothing, machineModel: "studio",
    // Looks ready to write, and refuses to.
    slotPort: {available: true, acquire: async () => { throw new Error("Demo data."); }}
};

const inUse = () => sharedSettings().get("machineDeviceId");
const savedIds = () => loadSavedMachines(sharedSettings()).map(({id}) => id);

export function sharedMachine(id = inUse()) {
    if (!machines.has(id)) machines.set(id, machineFor(id));
    return machines.get(id);
}
export const savedMachineLink = (id) => sharedMachine(savedIds().includes(id) ? id : undefined);
export const useMachineLinks = () => savedIds().map((id) => sharedMachine(id));
export const machineIdOf = (machine) => machine.linkedDeviceId;
export const putMachineInUse = (id) => { activateSavedMachine(sharedSettings(), id); };
export const sharedMachineControls = () => controls;
export const startMachineLink = nothing;
export const machineChangeBlocker = () => null;
export const machineSwitchBlocker = () => null;
export const anyMachineBrewing = () => false;
export const connectedMachineIds = savedIds;
export const connectOtherMachines = async () => {};
export const releaseOtherMachines = async () => {};
export const latestSurvey = () => null;
export const onSurvey = () => nothing;
export const surveyMachines = async () => [];
export const findUnsavedMachines = async () => [];
export const chooseMachine = async (machine, settings, id) => { activateSavedMachine(settings, id); };
export const addMachine = async () => {};
export const forgetMachineReadings = nothing;
export function useMachine(injected) {
    const pane = usePane();
    const [active] = useSetting("machineDeviceId");
    const machine = injected ?? sharedMachine(pane?.machineId ?? active);
    return {...link, machine, remembered: machineIdOf(machine), machines: loadSavedMachines(sharedSettings())};
}
export default useMachine;
