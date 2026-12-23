import {quiet} from "./quiet";

const nothing = () => {};
const support = {bound: false, supported: false};
const snapshot = {identity: null, tool: null, phase: "closed", error: null};

const machine = quiet({
    info: null, infoAt: 0, linkHistory: [], linkedDeviceId: "DEMO", isListenOnly: false,
    isConnected: () => true, onLink: () => nothing, onPhase: () => nothing,
    frameLogSince: () => "", askHowItIsDoing: async () => false, mayStillBeBrewing: () => false
});
const controls = quiet({
    subscribe: () => nothing, getSnapshot: () => snapshot,
    subscribeToolSupport: () => nothing, describeTool: () => support,
    closeInBackground: async () => {}
});
const link = {
    machine, status: "connected", error: null, remembered: "DEMO",
    connect: async () => {}, forget: nothing
};

export const sharedMachine = () => machine;
export const sharedMachineControls = () => controls;
export const startMachineLink = nothing;
export const machineChangeBlocker = () => null;
export const latestSurvey = () => null;
export const onSurvey = () => nothing;
export const surveyMachines = async () => [];
export const findUnsavedMachines = async () => [];
export const chooseMachine = async () => {};
export const addMachine = async () => {};
export const forgetMachineReadings = nothing;
export const useMachine = () => link;
export default useMachine;
