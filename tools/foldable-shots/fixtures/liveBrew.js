import {useGlobalSearchParams} from "expo-router";

import {usePane} from "@/hooks/usePane";

import {brews, recipes, samplesFor} from "./data";

export const STOPPED_BAR_MS = 8000;
export const LiveBrewProvider = ({children}) => children;

const PHASES = {
    pouring: {name: "pouring", pour: 3, pours: 5},
    paused:  {name: "paused"},
    done:    {name: "done"},
    blocked: {name: "failed", reason: "blocked", block: "notEnoughWater"}
};

/** A frozen run, named by `shot` on the route: `brew?view=1&shot=paused`. */
function runFor(shot, which) {
    const phase = PHASES[shot];
    if (phase === undefined) return null;
    const recipe = recipes[Number(which ?? 0)] ?? recipes[0];
    const done = shot === "done";
    const blocked = shot === "blocked";
    const samples = blocked ? [] : samplesFor(recipe, done ? Infinity : 112);
    const last = samples.at(-1);
    const activeIndex = blocked ? null : done ? recipe.pours.length : (last?.pour ?? 1) - 1;
    const before = recipe.pours.slice(0, activeIndex ?? 0)
        .reduce((sum, pour) => sum + pour.volume, 0);
    return {
        recipe,
        phase: shot === "pouring"
            ? {...phase, pour: activeIndex + 1, pours: recipe.pours.length} : phase,
        samples, pauseIntervals: [], startedAt: 0, machineId: "DEMO",
        elapsed: (last?.at ?? 0) / 1000, stageElapsed: 12, activeIndex,
        holding: false, heldSeconds: 0, pauseElapsed: 0,
        stageWater: recipe.pours.map((pour, index) => activeIndex === null ? 0
            : index < activeIndex ? pour.volume
            : index === activeIndex ? Math.min(pour.volume, last.water - before) : 0),
        stalls: recipe.pours.map(() => []),
        record: done ? brews[0] : undefined
    };
}

const nothing = () => {};

/**
 * Runs on other machines, for the bars: `others=B:pouring:1,C:done:2`, each a
 * saved machine's id, a `shot` and a `which`.
 */
export function useLiveBrews() {
    const {shot, which, others} = useGlobalSearchParams();
    const first = runFor(shot, which);
    const rest = (others ?? "").split(",").filter(Boolean).map((entry) => {
        const [machineId, phase, recipe] = entry.split(":");
        return {...runFor(phase, recipe), machineId};
    });
    return [...(first === null ? [] : [first]), ...rest]
        .map((run) => ({key: run.machineId, run, dismiss: nothing}));
}

export function useLiveBrew(machine) {
    const {shot, which} = useGlobalSearchParams();
    const id = machine?.linkedDeviceId ?? usePane()?.machineId ?? "DEMO";
    const listed = useLiveBrews().find(({run}) => run.machineId === id);
    return {
        run: id === "DEMO" ? runFor(shot, which) : listed?.run ?? null, error: null, ratingNoteOpen: false,
        start: nothing, startInPro: nothing, dismiss: nothing, setRatingNoteOpen: nothing,
        watch: () => nothing, brew: nothing, startBrew: nothing, cancelBrew: nothing,
        pauseBrew: nothing, resumeBrew: nothing, switchToProAndRetry: nothing,
        canOfferProMode: () => false
    };
}

export default useLiveBrew;
