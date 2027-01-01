import React, {
    createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore
} from "react";

import {OVER, RECOVERED_RUN_COPY, RECOVERED_RUNS_COPY} from "@/constants/brewCopy";
import {BREW_OVERRUN_MS} from "@/constants/machine";
import {useBrewRun, type BrewStore, type BagRunStore} from "@/hooks/useBrewRun";
import {machineIdOf, sharedMachine, useMachineLinks} from "@/hooks/useMachine";
import {usePane, usePaneNow} from "@/hooks/usePane";
import {sharedSettings} from "@/hooks/useSetting";
import {notify} from "@/components/XbrwToast";
import {sharedBagDatabase, type BagFactsStore} from "@/library/CoffeeBagDatabase";
import {captureBagRun, type BagRunRequest, type BagRunSnapshot} from "@/library/bagRun";
import {resolveBagTracker} from "@/library/coffeeBag";
import {newBrewId, poursFromPlan} from "@/library/brew/BrewRecord";
import {plannedSeconds} from "@/library/brew/brewShape";
import BrewDatabase, {type RecoveredRun} from "@/library/BrewDatabase";
import {loadSavedMachines} from "@/library/machine/savedMachineSettings";
import type {BrewRecord, BrewSample, TeaCycleObservation} from "@/library/brew/BrewRecord";
import type {OverflowSnapshot} from "@/library/brew/OverflowController";
import type {ContactGap} from "@/library/brew/contactGaps";
import type {PauseInterval} from "@/library/brew/pauseIntervals";
import type {Stall} from "@/library/brew/stalls";
import type Machine from "@/library/machine/Machine";
import type {BrewPhase} from "@/library/machine/Machine";
import type {BypassView} from "@/library/brew/bypassState";
import type {QuickEditRecordAdjustments} from "@/library/quickEdit";
import type Recipe from "@/library/Recipe";

/** The brew-state snapshot the bar and the screen both read from. */
export type LiveBrewSnapshot = {
    recipe: Recipe;
    samples: BrewSample[];
    elapsed: number;
    stageElapsed: number;
    activeIndex: number | null;
    phase: BrewPhase;
    holding: boolean;
    heldSeconds: number;
    /** Per stage, index-aligned with `recipe.pours`. Millilitres delivered. */
    stageWater: number[];
    /** Per stage, index-aligned with `recipe.pours`. */
    stalls: Stall[][];
    /** Seconds into the live stage's planned rest. Zero while it is pouring. */
    pauseElapsed: number;
    /** The bypass this brew has, if any. */
    bypass?: BypassView;
    /** The row the recorder wrote for a finished brew. */
    record?: BrewRecord;
    /** Tea cycle boundaries, published on the recorder's live cadence. */
    teaCycles?: TeaCycleObservation[];
    /** Live sample-clock time, used only for tea observation timers. */
    teaNow?: number;
    overflow?: OverflowSnapshot;
    /** Epoch ms the owner last published `overflow` at; drives its countdown. */
    overflowNow?: number;
    pauseIntervals?: PauseInterval[];
    contactGaps?: ContactGap[];
    /**
     * When this attempt began, stamped by the provider the moment `start`
     * registers it. Read by a "Copy diagnostic log" press to scope the log
     * to this attempt rather than the whole session — including when the
     * screen is reopened from the mini bar (`view=1`) rather than having
     * started the run itself, which is why this lives on the shared run
     * rather than as a ref local to the brew screen.
     */
    startedAt: number;
    /**
     * The saved machine this run was started on. Stamped with the run rather
     * than read when drawn: once it is over another machine can be chosen, and
     * the finished brew was still made on this one.
     */
    machineId?: string;
    quickEdit?: QuickEditRecordAdjustments;
    bag?: BagRunSnapshot;
};

type LiveBrew = {
    /** The current run, or null when nothing is brewing. */
    run: LiveBrewSnapshot | null;
    /** A live rating note sheet is covering the current route. */
    ratingNoteOpen: boolean;
    /** Called by the slot host that owns the live rating note sheet. */
    setRatingNoteOpen: (open: boolean) => void;
    /**
     * Register a recipe as the one to brew.  Idempotent: once a RunOwner is
     * mounted this becomes a no-op so re-mounting the brew screen cannot start
     * a second brew.
     */
    start: (recipe: Recipe, quickEdit?: QuickEditRecordAdjustments, bag?: BagRunRequest) => void;
    /**
     * Start this recipe again, switching the machine to PRO mode first.
     *
     * A retry has to come through here rather than calling `brew` directly.
     * The recorder emits once and is spent, so a second attempt on the old run
     * would collect no samples and write no history row: the run must be a new
     * run, and only `start`/`startInPro` make one.
     */
    startInPro: (recipe: Recipe, quickEdit?: QuickEditRecordAdjustments, bag?: BagRunRequest) => void;
    /** Dismiss a finished or stopped bar. Has no effect while actively brewing. */
    dismiss: () => void;
    /**
     * Declare that a screen is showing this run in full, and get back a
     * release to call when it stops.
     *
     * While anything is watching, the stopped-bar countdown does not run. That
     * countdown exists to clear the mini bar off screens the brew is incidental
     * to; letting it fire under the brew screen tore the run out from under
     * somebody reading why their brew had failed, leaving the screen with no
     * run to draw.
     */
    watch: () => () => void;
    /** Command the machine to brew this recipe.  Only meaningful after `start`. */
    brew: (recipe: Recipe) => Promise<void>;
    startBrew: () => Promise<void>;
    pauseBrew: () => Promise<void>;
    resumeBrew: () => Promise<void>;
    cancelBrew: () => Promise<void>;
    canOfferProMode: () => boolean;
    switchToProAndRetry: (recipe: Recipe) => Promise<void>;
    error: string | null;
};

/**
 * How long a bar that ended badly stays before it clears itself.
 *
 * A stopped or failed brew is worth saying, and then worth forgetting: left
 * alone, that bar sat on every screen for the rest of the session. A brew that
 * *finished* is not cleared -- it is a record, and tapping it is how you read
 * the brew you just made.
 */
export const STOPPED_BAR_MS = 8000;

/** Endings that clear themselves. `done` is deliberately not among them. */
const CLEARS_ITSELF: ReadonlySet<string> = new Set(["cancelled", "failed", "lostContact"]);

const noop = async () => {};

const defaultValue: LiveBrew = {
    run: null,
    ratingNoteOpen: false,
    setRatingNoteOpen: () => {},
    start: () => {},
    startInPro: () => {},
    dismiss: () => {},
    watch: () => () => {},
    brew: noop,
    startBrew: noop,
    pauseBrew: noop,
    resumeBrew: noop,
    cancelBrew: noop,
    canOfferProMode: () => false,
    switchToProAndRetry: noop,
    error: null,
};

/** What one machine's owner says of its run. The note sheet is the app's, not a run's. */
type OwnedRun = Omit<LiveBrew, "ratingNoteOpen" | "setRatingNoteOpen">;

/** One machine's run, for whatever draws every run at once. */
export type ListedRun = {
    /** Stable for the life of the link, pairing included. */
    key: string;
    machine: Machine;
    run: LiveBrewSnapshot;
    dismiss: () => void;
};

const NOTHING_LISTED: ListedRun[] = [];

/**
 * Every machine's run, where any screen can read one of them.
 *
 * A store rather than context values, because the owners are beside the
 * navigator and not around it: machines come and go, and a component around
 * the screens that did the same would remount all of them.
 */
class RunBoard {
    private owned = new Map<Machine, {key: string; api: OwnedRun}>();
    private links: readonly Machine[] = [];
    private waiting = new Map<Machine | undefined, OwnedRun>();
    private listeners = new Set<() => void>();
    private runs = NOTHING_LISTED;

    subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    };

    private find(machine?: Machine): OwnedRun | undefined {
        const of = machine ?? this.links[0];
        return of === undefined ? undefined : this.owned.get(of)?.api;
    }

    /** A machine's run, or the run of the machine in use. */
    read = (machine?: Machine): OwnedRun => {
        const found = this.find(machine);
        if (found !== undefined) return found;
        // A screen drawn in the same frame as its owner reads before the owner
        // has published, and calls after. So these ask again when called.
        const waiting = this.waiting.get(machine) ?? {
            ...defaultValue,
            start: (...args) => this.find(machine)?.start(...args),
            startInPro: (...args) => this.find(machine)?.startInPro(...args),
            watch: () => this.find(machine)?.watch() ?? (() => {})
        } satisfies OwnedRun;
        this.waiting.set(machine, waiting);
        return waiting;
    };

    list = (): ListedRun[] => this.runs;

    publish(machine: Machine, key: string, api: OwnedRun): void {
        this.owned.set(machine, {key, api});
        this.changed();
    }

    remove(machine: Machine): void {
        if (this.owned.delete(machine)) this.changed();
    }

    /** The machine in use first, and the rest in their saved order. */
    order(links: readonly Machine[]): void {
        if (links.length === this.links.length && links.every((link, i) => link === this.links[i])) return;
        this.links = links;
        this.changed();
    }

    private changed(): void {
        const runs = this.links.flatMap((machine) => {
            const owner = this.owned.get(machine);
            return owner === undefined || owner.api.run === null ? []
                : [{key: owner.key, machine, run: owner.api.run, dismiss: owner.api.dismiss}];
        });
        this.runs = runs.length === 0 ? NOTHING_LISTED : runs;
        this.listeners.forEach((listener) => listener());
    }
}

type Shared = {
    board: RunBoard;
    ratingNoteOpen: boolean;
    setRatingNoteOpen: (open: boolean) => void;
};

const Context = createContext<Shared>({
    board: new RunBoard(), ratingNoteOpen: false, setRatingNoteOpen: () => {}
});

const keys = new WeakMap<Machine, string>();
let keyed = 0;

/** A React key for a link. Not its id, which a machine being paired gets late. */
function keyFor(machine: Machine): string {
    const known = keys.get(machine);
    if (known !== undefined) return known;
    keyed += 1;
    keys.set(machine, `run-${keyed}`);
    return `run-${keyed}`;
}

type LiveBagStore = BagRunStore & Pick<BagFactsStore, "get" | "linked" | "selection">
    & Partial<Pick<BagFactsStore, "select">>;

/** Put the brews the app was closed on into the history, and say so once. */
function recoverRuns(store: BrewStore): void {
    let found: RecoveredRun[] = [];
    try {
        found = store.recoverRuns?.() ?? [];
    } catch (error) {
        console.warn("Could not look for an unfinished brew", error);
    }
    if (found.length === 0) return;
    const settings = sharedSettings();
    const saved = loadSavedMachines(settings).map((entry) => entry.id);
    for (const {record, machineId} of found) {
        // One kept without a machine, or on one forgotten since, is put down
        // to the machine in use: better asked about once too often.
        const machine = saved.includes(machineId) ? sharedMachine(machineId) : sharedMachine();
        machine.noteUnfinishedBrew(record.startedAt + BREW_OVERRUN_MS
            + 1000 * plannedSeconds(poursFromPlan(record.plan)));
    }
    notify({tone: "info", message: found.length === 1 ? RECOVERED_RUN_COPY : RECOVERED_RUNS_COPY});
}

/**
 * The owner of every running brew, above every screen. One per machine.
 *
 * `app/brew.tsx` calls `start(recipe)` once on mount; that machine's `RunOwner`
 * calls `useBrewRun` (one recorder, one database write) and auto-commands the
 * machine. Navigating away from the brew screen does not unmount `RunOwner` —
 * it lives here, beside the navigator — so the bar on the home screen keeps
 * receiving samples until the machine reaches a terminal phase, and picking
 * another machine leaves this one's brew alone. The `dismiss` call is the only
 * thing that tears a run down.
 *
 * Injecting `store` lets tests avoid touching SQLite.
 */
export function LiveBrewProvider({children, store, bagStore}: {
    children: React.ReactNode;
    store?: BrewStore;
    bagStore?: LiveBagStore;
}) {
    const machines = useMachineLinks();
    const [board] = useState(() => new RunBoard());
    const [ratingNoteOpen, setRatingNoteOpen] = useState(false);

    useLayoutEffect(() => board.order(machines));

    useEffect(() => {
        recoverRuns(store ?? new BrewDatabase());
        // Once, at launch.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // The owners are siblings of `children`, never around them. `children` is
    // the whole navigator: a component above it that comes and goes with a
    // machine or a run would remount every screen in the app, and starting a
    // brew would throw away the navigation stack it was started from.
    return (
        <Context.Provider value={{board, ratingNoteOpen, setRatingNoteOpen}}>
            {machines.map((machine) => {
                const id = keyFor(machine);
                return <RunOwner key={id} id={id} machine={machine} board={board}
                                 store={store} bagStore={bagStore}/>;
            })}
            {children}
        </Context.Provider>
    );
}

type CurrentRun = {
    recipe: Recipe | null;
    runId: number;
    pro: boolean;
    quickEdit?: QuickEditRecordAdjustments;
    startedAt: number;
    machineId?: string;
    bag?: BagRunSnapshot;
    bagRequest?: BagRunRequest;
};

/**
 * One machine's run: the only thing that holds `useBrewRun` for it.
 *
 * Mounted for as long as the machine is saved, with a null recipe until
 * something is asked for. Draws nothing.
 */
function RunOwner({id, machine, board, store, bagStore}: {
    id: string;
    machine: Machine;
    board: RunBoard;
    store?: BrewStore;
    bagStore?: LiveBagStore;
}) {
    // `runId` is bumped for every run so a second brew starts from nothing
    // rather than inheriting the last one's samples and spent recorder.
    // Dismiss bumps it too, disposing the run's controller even if nobody
    // starts another brew.
    const [{recipe, runId, pro, quickEdit, startedAt, machineId, bag, bagRequest}, setCurrent] =
        useState<CurrentRun>({recipe: null, runId: 0, pro: false, startedAt: 0});

    const dismiss = () => setCurrent((was) => ({...was, recipe: null, runId: was.runId + 1}));

    function begin(
        recipe: Recipe,
        pro: boolean,
        quickEdit?: QuickEditRecordAdjustments,
        requestedBag: BagRunRequest = {kind: "saved"}
    ): void {
        const startedAt = Date.now();
        let machineId: string | undefined = machineIdOf(machine) || undefined;
        let bag: BagRunSnapshot | undefined;
        let bagRequest: BagRunRequest = {kind: "explicit", bagId: null};
        try {
            const settings = sharedSettings();
            machineId ??= settings.get("machineDeviceId") || undefined;
            const enabled = settings.get("bagExperimentEnabled") === true;
            const captured = captureBagRun(recipe, requestedBag, {
                enabled, acceptedAt: startedAt, runId: enabled ? newBrewId() : "",
                tracker: enabled ? resolveBagTracker(settings.get("bagTracker")) : "xbrw",
                store: () => bagStore ?? sharedBagDatabase()
            });
            if (captured.kind === "tracked") {
                bag = captured.snapshot;
                bagRequest = {kind: "explicit", bagId: bag.bagId};
            } else if (captured.kind === "unavailable") {
                bagRequest = {kind: "invalid", reason: captured.message};
                notify({tone: "error", message: captured.message});
            }
        } catch (error) {
            console.warn("Could not prepare bag tracking", error);
            const message = "Could not track this brew. Check remaining coffee afterwards.";
            bagRequest = {kind: "invalid", reason: message};
            notify({tone: "error", message});
        }
        setCurrent((was) => ({
            recipe, runId: was.runId + 1, pro, quickEdit, startedAt, machineId, bag, bagRequest
        }));
    }

    const result = useBrewRun(recipe, store, runId, quickEdit, bag, bagStore, machine);
    const {phase, error, samples, elapsed, stageElapsed, activeIndex, holding,
           heldSeconds, stalls, stageWater, pauseElapsed, brew, startBrew,
           pauseBrew, resumeBrew,
           cancelBrew, canOfferProMode, switchToProAndRetry, bypass, record,
           overflow, overflowNow, pauseIntervals, contactGaps, teaCycles, teaNow} = result;

    // How many screens are showing this run in full. A count rather than a
    // flag: the brew screen can be mounted while another is animating away.
    const [watchers, setWatchers] = useState(0);

    // The countdown that clears a bar whose brew ended badly.
    useEffect(() => {
        if (recipe === null || !CLEARS_ITSELF.has(phase.name)) return;
        // Not while a screen has it open. When the last watcher leaves, this
        // effect runs again and the few seconds start from that moment, which
        // is when the bar actually becomes incidental.
        if (watchers > 0) return;
        const timer = setTimeout(dismiss, STOPPED_BAR_MS);
        return () => clearTimeout(timer);
        // `dismiss` is a fresh closure every render; including it would
        // restart the countdown on every sample that arrives.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [recipe, phase.name, watchers]);

    // Command the machine once per run. Keyed on `runId` rather than a bare
    // mount, because this component outlives its runs.
    const brewFiredRef = useRef<number | null>(null);
    useEffect(() => {
        if (recipe === null || brewFiredRef.current === runId) return;
        brewFiredRef.current = runId;
        void (pro ? switchToProAndRetry(recipe) : brew(recipe));
        // recipe and pro are fixed for the life of a run; runId is what changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [runId]);

    const snapshot: LiveBrewSnapshot | null = recipe === null ? null : {
        recipe, samples, elapsed, stageElapsed, activeIndex, phase,
        holding, heldSeconds, stalls, stageWater, pauseElapsed, bypass, record, startedAt, machineId,
        quickEdit,
        overflow, overflowNow, pauseIntervals, contactGaps, teaCycles, teaNow, bag,
    };
    const quickEditFor = (
        next: Recipe,
        nextQuickEdit?: QuickEditRecordAdjustments
    ): QuickEditRecordAdjustments | undefined => {
        if (nextQuickEdit !== undefined) return nextQuickEdit;
        return next === recipe ? quickEdit : undefined;
    };

    // After every render, because nearly everything in it is new each time a
    // sample is published. A layout effect, so a screen is drawn with the run
    // of this frame and not the last one.
    const api: OwnedRun = {
        run: snapshot,
        // While the machine is still working, a second start is refused:
        // it is busy, whatever the others are doing. Once the run is over the
        // bar is only a record, so anything asked for next replaces it.
        //
        // Opening a finished brew to look at it must not come through
        // here — `app/brew.tsx` skips `start` in view mode — or tapping
        // the bar to see the brew you just made would make it again.
        start: (next: Recipe, nextQuickEdit?: QuickEditRecordAdjustments, nextBag?: BagRunRequest) => {
            if (recipe === null || OVER.has(phase.name)) {
                begin(next, false, quickEditFor(next, nextQuickEdit),
                    nextBag ?? (next === recipe ? bagRequest : undefined));
            }
        },
        startInPro: (next: Recipe, nextQuickEdit?: QuickEditRecordAdjustments, nextBag?: BagRunRequest) => {
            if (recipe === null || OVER.has(phase.name)) {
                begin(next, true, quickEditFor(next, nextQuickEdit),
                    nextBag ?? (next === recipe ? bagRequest : undefined));
            }
        },
        dismiss,
        watch: () => {
            setWatchers((n) => n + 1);
            let released = false;
            // Guarded: a double release would drop somebody else's claim
            // and let the countdown run under a screen still reading it.
            return () => {
                if (released) return;
                released = true;
                setWatchers((n) => n - 1);
            };
        },
        brew, startBrew, pauseBrew, resumeBrew, cancelBrew, canOfferProMode,
        switchToProAndRetry, error,
    };
    useLayoutEffect(() => board.publish(machine, id, api));
    useLayoutEffect(() => () => board.remove(machine), [board, machine]);

    return null;
}

/**
 * One machine's run, and the way to command it.
 *
 * Left out, it is the machine in use, or the one whose column this is in.
 */
export function useLiveBrew(machine?: Machine): LiveBrew {
    const {board, ratingNoteOpen, setRatingNoteOpen} = useContext(Context);
    const pane = usePane();
    const now = usePaneNow();
    const read = () => board.read(machine ?? (pane === null ? undefined : sharedMachine(pane.machineId)));
    const owned = useSyncExternalStore(board.subscribe, read, read);
    return {
        ...owned,
        ratingNoteOpen: now?.ratingNoteOpen ?? ratingNoteOpen,
        setRatingNoteOpen: now?.setRatingNoteOpen ?? setRatingNoteOpen
    };
}

/** Every machine that has a run to show, the machine in use first. */
export function useLiveBrews(): ListedRun[] {
    const {board} = useContext(Context);
    return useSyncExternalStore(board.subscribe, board.list, board.list);
}

export default useLiveBrew;
