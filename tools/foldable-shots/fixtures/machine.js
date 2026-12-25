import {loadSavedMachines} from "@/library/machine/savedMachineSettings";

import {quiet} from "./quiet";
import {sharedSettings} from "./settings";

const nothing = () => {};
const support = {bound: false, supported: false};
const settingSupport = {
    policy: {}, unavailable: null, reason: null, reading: "current", readingReason: null,
    recoverable: false, reconnectable: false
};
const snapshot = {identity: null, tool: null, phase: "closed", error: null};

const machine = quiet({
    info: null, infoAt: 0, linkHistory: [], linkedDeviceId: "DEMO", isListenOnly: false,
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
    machine, status: "connected", error: null, remembered: "DEMO",
    connect: async () => {}, forget: nothing, forgetMachine: nothing, choose: async () => {},
    add: async () => {}, keepMachineInUse: nothing, changeBlocker: null, busy: null,
    canOpenSettings: false, openSettings: nothing, machineModel: "studio",
    // Looks ready to write, and refuses to.
    slotPort: {available: true, acquire: async () => { throw new Error("Demo data."); }}
};

export const sharedMachine = () => machine;
export const savedMachineLink = () => machine;
export const useMachineLinks = () => [machine];
export const machineIdOf = () => "DEMO";
export const sharedMachineControls = () => controls;
export const startMachineLink = nothing;
export const machineChangeBlocker = () => null;
export const machineSwitchBlocker = () => null;
export const anyMachineBrewing = () => false;
export const connectedMachineIds = () => ["DEMO"];
export const connectOtherMachines = async () => {};
export const releaseOtherMachines = async () => {};
export const latestSurvey = () => null;
export const onSurvey = () => nothing;
export const surveyMachines = async () => [];
export const findUnsavedMachines = async () => [];
export const chooseMachine = async () => {};
export const addMachine = async () => {};
export const forgetMachineReadings = nothing;
export const useMachine = () => ({...link, machines: loadSavedMachines(sharedSettings())});
export default useMachine;
