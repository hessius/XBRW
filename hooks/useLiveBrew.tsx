import React, {createContext, useContext, useRef, useState} from "react";

import {OVER} from "@/constants/brewCopy";
import {useBrewRun, type BrewStore, type BagRunStore} from "@/hooks/useBrewRun";
import {sharedSettings} from "@/hooks/useSetting";
import {notify} from "@/components/XbrwToast";
import {sharedBagDatabase, type BagFactsStore} from "@/library/CoffeeBagDatabase";
import {captureBagRun, type BagRunRequest, type BagRunSnapshot} from "@/library/bagRun";
import {resolveBagTracker} from "@/library/coffeeBag";
import {newBrewId} from "@/library/brew/BrewRecord";
import type {BrewRecord, BrewSample, TeaCycleObservation} from "@/library/brew/BrewRecord";
import type {OverflowSnapshot} from "@/library/brew/OverflowController";
import type {ContactGap} from "@/library/brew/contactGaps";
import type {PauseInterval} from "@/library/brew/pauseIntervals";
import type {Stall} from "@/library/brew/stalls";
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

const Context = createContext<LiveBrew>(defaultValue);
type LiveBagStore = BagRunStore & Pick<BagFactsStore, "get" | "linked" | "selection">
    & Partial<Pick<BagFactsStore, "select">>;

/**
 * The single owner of a running brew, above every screen.
 *
 * `app/brew.tsx` calls `start(recipe)` once on mount; the provider mounts a
 * `RunOwner` that calls `useBrewRun` (one recorder, one database write) and
 * auto-commands the machine.  Navigating away from the brew screen does not
 * unmount `RunOwner` — it lives here, above the navigator — so the bar on the
 * home screen keeps receiving samples until the machine reaches a terminal
 * phase.  The `dismiss` call is the only thing that tears the run down.
 *
 * Injecting `store` lets tests avoid touching SQLite.
 */
export function LiveBrewProvider({children, store, bagStore}: {
    children: React.ReactNode;
    store?: BrewStore;
    bagStore?: LiveBagStore;
}) {
    // `runId` is bumped for every run so a second brew starts from nothing
    // rather than inheriting the last one's samples and spent recorder.
    const [current, setCurrent] = useState<
        {recipe: Recipe | null; runId: number; pro: boolean;
         quickEdit?: QuickEditRecordAdjustments; startedAt: number; machineId?: string;
         bag?: BagRunSnapshot; bagRequest?: BagRunRequest}
    >({recipe: null, runId: 0, pro: false, startedAt: 0});
    const [ratingNoteOpen, setRatingNoteOpen] = useState(false);

    function begin(
        recipe: Recipe,
        pro: boolean = false,
        quickEdit?: QuickEditRecordAdjustments,
        requestedBag: BagRunRequest = {kind: "saved"}
    ): void {
        const startedAt = Date.now();
        let machineId: string | undefined;
        let bag: BagRunSnapshot | undefined;
        let bagRequest: BagRunRequest = {kind: "explicit", bagId: null};
        try {
            const settings = sharedSettings();
            machineId = settings.get("machineDeviceId") || undefined;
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

    // One element, always, wrapping `children`. `children` here is the whole
    // navigator: swapping the component above it — or re-keying it for a new
    // run, which is what this used to do — unmounts and remounts every screen
    // in the app, so starting a brew would throw away the navigation stack it
    // was started from. Dismiss retires the generation too, disposing its
    // controller even if nobody starts another brew.
    return (
        <RunOwner
            recipe={current.recipe}
            runId={current.runId}
            pro={current.pro}
            quickEdit={current.quickEdit}
            bag={current.bag}
            bagRequest={current.bagRequest}
            bagStore={bagStore}
            startedAt={current.startedAt}
            machineId={current.machineId}
            store={store}
            onStart={begin}
            onDismiss={() => setCurrent((was) => ({...was, recipe: null, runId: was.runId + 1}))}
            ratingNoteOpen={ratingNoteOpen}
            setRatingNoteOpen={setRatingNoteOpen}
        >
            {children}
        </RunOwner>
    );
}

/**
 * The part that actually holds `useBrewRun`, and the only one in the tree.
 *
 * Always mounted, with a null recipe until something is asked for, so the
 * shape of the tree never depends on whether a brew is running.
 */
function RunOwner({
    recipe, runId, pro, quickEdit, bag, bagRequest, bagStore, startedAt, machineId, store, onStart, onDismiss, ratingNoteOpen,
    setRatingNoteOpen, children
}: {
    recipe: Recipe | null;
    runId: number;
    pro: boolean;
    quickEdit?: QuickEditRecordAdjustments;
    bag?: BagRunSnapshot;
    bagRequest?: BagRunRequest;
    bagStore?: LiveBagStore;
    startedAt: number;
    machineId?: string;
    store?: BrewStore;
    onStart: (
        recipe: Recipe, pro?: boolean, quickEdit?: QuickEditRecordAdjustments, bag?: BagRunRequest
    ) => void;
    onDismiss: () => void;
    ratingNoteOpen: boolean;
    setRatingNoteOpen: (open: boolean) => void;
    children: React.ReactNode;
}) {
    const result = useBrewRun(recipe, store, runId, quickEdit, bag, bagStore);
    const {phase, error, samples, elapsed, stageElapsed, activeIndex, holding,
           heldSeconds, stalls, stageWater, pauseElapsed, brew, startBrew,
           pauseBrew, resumeBrew,
           cancelBrew, canOfferProMode, switchToProAndRetry, bypass, record,
           overflow, overflowNow, pauseIntervals, contactGaps, teaCycles, teaNow} = result;

    // Command the machine exactly once, on the first mount of this RunOwner.
    // How many screens are showing this run in full. A count rather than a
    // flag: the brew screen can be mounted while another is animating away.
    const [watchers, setWatchers] = React.useState(0);

    // `start` in the Context is replaced with a no-op while RunOwner is
    // rendered, so a re-mount of the brew screen cannot call `start` and reach
    // this effect a second time.
    // Command the machine once per run. Keyed on `runId` rather than a bare
    // mount, because this component is never remounted any more.
    React.useEffect(() => {
        if (recipe === null || !CLEARS_ITSELF.has(phase.name)) return;
        // Not while a screen has it open. When the last watcher leaves, this
        // effect runs again and the few seconds start from that moment, which
        // is when the bar actually becomes incidental.
        if (watchers > 0) return;
        const timer = setTimeout(onDismiss, STOPPED_BAR_MS);
        return () => clearTimeout(timer);
        // `onDismiss` is a fresh closure every render; including it would
        // restart the countdown on every sample that arrives.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [recipe, phase.name, watchers]);

    const brewFiredRef = useRef<number | null>(null);
    React.useEffect(() => {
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

    return (
        <Context.Provider value={{
            run: snapshot,
            ratingNoteOpen,
            setRatingNoteOpen,
            // While the machine is still working, a second start is refused:
            // there is one machine and it is busy. Once the run is over the
            // bar is only a record, so anything asked for next replaces it.
            //
            // Opening a finished brew to look at it must not come through
            // here — `app/brew.tsx` skips `start` in view mode — or tapping
            // the bar to see the brew you just made would make it again.
            start: (next: Recipe, nextQuickEdit?: QuickEditRecordAdjustments, nextBag?: BagRunRequest) => {
                if (recipe === null || OVER.has(phase.name)) {
                    onStart(next, false, quickEditFor(next, nextQuickEdit),
                        nextBag ?? (next === recipe ? bagRequest : undefined));
                }
            },
            startInPro: (next: Recipe, nextQuickEdit?: QuickEditRecordAdjustments, nextBag?: BagRunRequest) => {
                if (recipe === null || OVER.has(phase.name)) {
                    onStart(next, true, quickEditFor(next, nextQuickEdit),
                        nextBag ?? (next === recipe ? bagRequest : undefined));
                }
            },
            dismiss: onDismiss,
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
        }}>
            {children}
        </Context.Provider>
    );
}

export function useLiveBrew(): LiveBrew {
    return useContext(Context);
}

export default useLiveBrew;
