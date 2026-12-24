import {useEffect, useRef, useState} from "react";

import {OVER, RECOVERED_RUN_COPY} from "@/constants/brewCopy";
import {BREW_OVERRUN_MS} from "@/constants/machine";
import {notify} from "@/components/XbrwToast";
import {useBrew} from "@/hooks/useBrew";
import {sharedSettings} from "@/hooks/useSetting";
import {useOverflowProtection} from "@/hooks/useOverflowProtection";
import {bypassRungState, type BypassView} from "@/library/brew/bypassState";
import BrewDatabase from "@/library/BrewDatabase";
import type {BrewRecord, BrewSample, TeaCycleObservation} from "@/library/brew/BrewRecord";
import {poursFromPlan} from "@/library/brew/BrewRecord";
import type {ContactGap} from "@/library/brew/contactGaps";
import BrewRecorder from "@/library/brew/BrewRecorder";
import {BagRunTracker} from "@/library/brew/BagRunTracker";
import {sharedBagDatabase} from "@/library/CoffeeBagDatabase";
import {
    bagEventForPhase, type BagAccountingStore, type BagRunProgress, type BagRunSnapshot
} from "@/library/bagRun";
import type {PauseInterval} from "@/library/brew/pauseIntervals";
import {overflowFor} from "@/library/brew/overflowConfig";
import {readDialAfterBrew} from "@/library/brew/dialAfterBrew";
import {pauseSeconds, plannedSeconds, pourSeconds} from "@/library/brew/brewShape";
import {stageOriginMl, stageWaterFrom, stalledNow, stallsInStage, type Stall}
    from "@/library/brew/stalls";
import type {BrewPhase} from "@/library/machine/Machine";
import type {BrewRefusal} from "@/library/machine/errors";
import type {QuickEditRecordAdjustments} from "@/library/quickEdit";
import type Recipe from "@/library/Recipe";

/** The part of `BrewDatabase` a run writes to. Injected, so tests need no SQLite. */
export type BrewStore = {
    insert: (record: BrewRecord, samples: BrewSample[], frames?: string) => void;
    sweepWhenReady: (budgetMB: number) => Promise<void>;
    /**
     * Optional so a test store stays a two-line literal. A store without it is
     * a run whose dial reading has nowhere to go, which is the same outcome as
     * a machine that never answered.
     */
    recordDialAfter?: (id: string, dial: number) => void;
    /** The running brew, kept in case the app is closed during it. */
    keepRun?: (record: BrewRecord, samples: BrewSample[]) => void;
    clearRun?: () => void;
    recoverRun?: () => BrewRecord | null;
};

export type BagRunStore = Pick<BagAccountingStore, "beginRun" | "updateRun"> & {
    invalidateBagEstimate?: (snapshot: BagRunSnapshot, progress: BagRunProgress) => void;
};

/** Four times a second: smooth for a four-minute line, cheap for layout. */
const PUBLISH_MS = 250;

/** One empty array, so "no samples yet" is a stable identity across renders. */
const NO_SAMPLES: BrewSample[] = [];
const NO_PAUSES: PauseInterval[] = [];
const NO_GAPS: ContactGap[] = [];
const NO_TEA_CYCLES: TeaCycleObservation[] = [];

function publishedSeconds(samples: readonly BrewSample[], intervals: PauseInterval[]): number {
    const lastSampleAt = samples.length > 0 ? samples[samples.length - 1].at : 0;
    return Math.max(lastSampleAt, intervals.at(-1)?.to ?? 0) / 1000;
}

// Re-exported from where it now lives: the live rungs and the recorded ladder
// must not be able to drift apart, so there is one implementation and the
// record path reaches it through `stageWaterFromSamples`.
export {stageWaterFrom};

/** Seconds into the brew at which a stage first reached its target volume. */
function reachedAt(samples: BrewSample[], stage: number, targetMl: number): number | null {
    if (targetMl <= 0) return null;
    const mine = samples.filter((s) => s.pour === stage);
    if (mine.length === 0) return null;
    const startMl = stageOriginMl(samples, stage);
    const hit = mine.find((s) => s.water - startMl >= targetMl);
    return hit === undefined ? null : hit.at / 1000;
}

/**
 * One brew, from the command to the record.
 *
 * `recipe` is null when nothing has been asked for yet: the hook is mounted for
 * the life of the app so the tree above it never has to change shape, and a
 * provider that swapped its own children in and out would remount the whole
 * navigator every time a brew began.
 *
 * `runId` identifies the run. Bumping it recreates the recorder and drops the
 * last run's published state, which is what a `key` used to do. Every piece of
 * published state carries the id it was produced under and is discarded at
 * render when they no longer match — an effect cannot reset it, because
 * `react-hooks/set-state-in-effect` is an error here.
 */
export function useBrewRun(
    recipe: Recipe | null,
    store?: BrewStore,
    runId: number = 0,
    quickEdit?: QuickEditRecordAdjustments,
    bag?: BagRunSnapshot,
    bagStore?: BagRunStore
) {
    const brewer = useBrew();
    const {machine} = brewer;
    const [refusal, setRefusal] = useState<{
        from: typeof machine; runId: number; phase: Extract<BrewPhase, {name: "failed"}>;
    } | null>(null);
    const refused = refusal?.from === machine && refusal.runId === runId ? refusal : null;
    const [published, setPublished] = useState<
        {runId: number; samples: BrewSample[]; elapsed: number; pauseIntervals: PauseInterval[];
         contactGaps: ContactGap[]; teaNow: number; teaCycles: TeaCycleObservation[]}
    >({
        runId, samples: NO_SAMPLES, elapsed: 0, pauseIntervals: NO_PAUSES,
        contactGaps: NO_GAPS, teaNow: 0, teaCycles: NO_TEA_CYCLES
    });
    const [recorded, setRecorded] = useState<{runId: number; record: BrewRecord} | null>(null);
    const current = published.runId === runId;
    const samples = current ? published.samples : NO_SAMPLES;
    const elapsed = current ? published.elapsed : 0;
    const record = recorded?.runId === runId ? recorded.record : undefined;
    const pauseIntervals = record?.pauseIntervals ?? (current ? published.pauseIntervals : NO_PAUSES);
    const contactGaps = record?.contactGaps ?? (current ? published.contactGaps : NO_GAPS);
    const excused = [...pauseIntervals, ...contactGaps];
    const protection = useOverflowProtection({
        machine, config: recipe === null ? undefined : overflowFor(recipe), runId,
        enabled: refused === null
    });
    // Track phase locally so React re-renders when it changes. The machine it
    // was heard from is remembered alongside it: a reconnect hands us a new
    // machine with a new recorder, and the phase the old one was left in
    // describes a brew that is no longer ours. Falling back to the new
    // machine's own phase is how that stale reading is dropped.
    const [heard, setHeard] = useState<
        {from: unknown; runId: number; phase: BrewPhase} | null
    >(null);
    // Nothing heard for this run yet.
    //
    // If the app started this brew, nothing the machine said before the run
    // began belongs to it: the machine is still sitting in whatever phase the
    // last brew left it in, and showing that is how a new brew came to wear the
    // previous one's status. An earlier fix mapped only *terminal* stand-ins to
    // `waking`, which removed the stale STOPPED and left every other leftover
    // phase -- a machine still grinding from the last run -- showing through.
    //
    // A brew started by pressing play on the machine has no app-side send, and
    // the machine's own phase is then the only truth there is -- the app has to
    // join it in progress. So this is a distinction between a run the app
    // started and a run it joined, not a refusal to read the machine. `recipe`
    // is read straight, not through recipeRef: `react-hooks/refs` forbids a ref
    // read during render, and before any phase is heard the prop still holds
    // the recipe the run was started with.
    const ours = recipe !== null;
    const fresh = heard !== null && heard.from === machine && heard.runId === runId;
    const phase: BrewPhase = refused !== null ? refused.phase : fresh
        ? heard.phase
        : ours || OVER.has(machine.phase.name) ? {name: "waking"} : machine.phase;
    const recorder = useRef<BrewRecorder | null>(null);
    const database = useRef<BrewStore | null>(null);
    const owner = useRef<{
        recorder: BrewRecorder; machine: unknown; runId: number;
        recipe: Recipe; quickEdit: QuickEditRecordAdjustments | undefined;
        bag?: BagRunSnapshot; bagTracker?: BagRunTracker;
    } | null>(null);
    // A brew's recipe is fixed at start. Hold the latest value in a ref so
    // the start effect (keyed on machine) sees the right recipe without being
    // re-triggered by a new Recipe object on every render.
    const recipeRef = useRef(recipe);
    const quickEditRef = useRef(quickEdit);
    const bagRef = useRef(bag);
    const bagWarnings = useRef(new Set<string>());

    // Opened once and lazily: constructing a BrewDatabase at module scope would
    // open SQLite in every test that imports this file, whether or not it
    // brews.
    if (database.current === null) database.current = store ?? new BrewDatabase();

    // Keep the ref current so a recipe change before the brew starts is not
    // lost. Declared before the start effect so that on the initial render
    // the ref is set before the recorder reads it.
    useEffect(() => {
        recipeRef.current = recipe;
        quickEditRef.current = quickEdit;
        bagRef.current = bag;
    }, [recipe, quickEdit, bag]);

    function openRecorder(
        from: typeof machine, id: number, started: Recipe,
        edits: QuickEditRecordAdjustments | undefined,
        attribution: BagRunSnapshot | undefined,
        retainedTracker?: BagRunTracker
    ): BrewRecorder {
        let bagTracker = retainedTracker;
        if (bagTracker === undefined && attribution !== undefined) {
            const accounting: BagRunStore = bagStore ?? {
                beginRun: snapshot => sharedBagDatabase().beginRun(snapshot),
                updateRun: (runId, progress) => sharedBagDatabase().updateRun(runId, progress),
                invalidateBagEstimate: (snapshot, progress) =>
                    sharedBagDatabase().invalidateBagEstimate(snapshot, progress)
            };
            bagTracker = new BagRunTracker(attribution, accounting, (error, snapshot, progress) => {
                console.warn("Could not save bag progress", error);
                try { accounting.invalidateBagEstimate?.(snapshot, progress); }
                catch (secondary) { console.warn("Could not save the bag quantity warning", secondary); }
                if (bagWarnings.current.has(snapshot.runId)) return;
                bagWarnings.current.add(snapshot.runId);
                notify({tone: "error",
                    message: "Could not track this brew reliably. Check remaining coffee afterwards."});
            });
        }
        const active = new BrewRecorder({
            machine: from,
            recipe: started,
            quickEdit: edits,
            onKeep: (record, taken) => database.current?.keepRun?.(
                attribution === undefined ? record : {...record, bag: attribution}, taken),
            onRecord: (record, taken, frames) => {
                const attributed = attribution === undefined ? record : {...record, bag: attribution};
                setRecorded({runId: id, record: attributed});
                database.current?.insert(attributed, taken, frames);
                database.current?.clearRun?.();
                try {
                    void database.current?.sweepWhenReady(sharedSettings().get("brewTraceBudgetMB"))
                        .catch((error) => {
                            console.warn("Could not sweep brew traces after a brew", error);
                        });
                } catch (error) {
                    console.warn("Could not sweep brew traces after a brew", error);
                }
                // After the insert, and not awaited. It sends nothing: it keeps
                // the dial only if the machine reported one after the pour
                // began (see `readDialAfterBrew`).
                const store = database.current;
                if (store?.recordDialAfter === undefined) return;
                const writeDial = store.recordDialAfter.bind(store);
                const save = (recordId: string, dial: number) => {
                    writeDial(recordId, dial);
                    setRecorded((previous) =>
                        previous?.runId === id && previous.record.id === recordId
                            ? {...previous, record: {...previous.record, dialAfter: dial}}
                            : previous);
                };
                void readDialAfterBrew(from, record, save).catch(() => {
                    // A machine that will not answer is not an error. The
                    // record simply has no post-brew reading, which is what
                    // its absence already means.
                });
            }
        });
        recorder.current = active;
        owner.current = {
            recorder: active, machine: from, runId: id, recipe: started, quickEdit: edits,
            bag: attribution, bagTracker
        };
        active.start();
        return active;
    }

    // A blocked pre-flight refusal stops its recorder, so the automatic second
    // attempt needs a fresh one on the same machine and run, with the recipe
    // and quick edits the run began with. Stale callbacks do nothing.
    function replaceRecorder(from: typeof machine, id: number): void {
        const held = owner.current;
        if (held === null || held.machine !== from || held.runId !== id) return;
        held.recorder.stop();
        held.bagTracker?.event("retryBeforeSend");
        openRecorder(from, id, held.recipe, held.quickEdit, held.bag, held.bagTracker);
    }

    // A brew the app was closed on goes into the history at launch, where the
    // user can say how it ended. Before the first run, so it is never this one.
    useEffect(() => {
        let found: BrewRecord | null = null;
        try {
            found = database.current?.recoverRun?.() ?? null;
        } catch (error) {
            console.warn("Could not look for an unfinished brew", error);
        }
        if (found === null) return;
        machine.noteUnfinishedBrew(found.startedAt + BREW_OVERRUN_MS
            + 1000 * plannedSeconds(poursFromPlan(found.plan)));
        notify({tone: "info", message: RECOVERED_RUN_COPY});
        // Once, at launch.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const started = recipeRef.current;
        if (started === null) return;
        const active = openRecorder(machine, runId, started, quickEditRef.current, bagRef.current);
        return () => {
            active.stop();
            // The retry may have replaced it; the replacement is ours too.
            const held = owner.current;
            if (held !== null && held.machine === machine && held.runId === runId) {
                held.recorder.stop();
                owner.current = null;
            }
        };
        // recipe via ref: a brew's recipe is fixed at start, and the identity
        // of the object should not restart the recorder on every render.
        // `runId` is what deliberately does restart it, for a second brew or a
        // retry: a recorder emits once and is spent afterwards.
    }, [machine, runId]);

    // Subscribe to machine.onPhase so React re-renders when the phase changes.
    // The recorder has its own subscription (registered inside start()); the
    // real Machine keeps listeners in a Set so both are called independently.
    useEffect(() => {
        if (refused !== null) return;
        return machine.onPhase((p) => {
            const held = owner.current;
            const event = bagEventForPhase(p);
            if (event !== null && held?.machine === machine && held.runId === runId) {
                held.bagTracker?.event(event);
            }
            setHeard({from: machine, runId, phase: p});
        });
    }, [machine, runId, refused]);

    const pouring = phase.name === "pouring";
    const bypassing = phase.name === "bypass";
    // Water is done but coffee is still draining onto the scale. The cup line
    // is still moving, so the live trace has to keep publishing through it —
    // this is the part of the brew that BREWER_STOP used to throw away.
    const settling = phase.name === "settling";
    const paused = phase.name === "paused";
    // Readings can come back before the machine says where the brew is.
    const lost = phase.name === "outOfContact";
    const over = OVER.has(phase.name);

    useEffect(() => {
        if (!pouring && !bypassing && !settling && !paused && !lost) return;
        const tick = setInterval(() => {
            const taken = recorder.current?.samples ?? [];
            const intervals = recorder.current?.pauseIntervals ?? [];
            setPublished({
                runId,
                samples: [...taken],
                pauseIntervals: intervals,
                contactGaps: recorder.current?.contactGaps ?? NO_GAPS,
                elapsed: publishedSeconds(taken, intervals),
                teaNow: recorder.current?.sampleClockNow ?? 0,
                teaCycles: recorder.current?.teaCycleObservations ?? NO_TEA_CYCLES
            });
        }, PUBLISH_MS);
        return () => clearInterval(tick);
    }, [pouring, bypassing, settling, paused, lost, runId]);

    // One last copy on the way out, so the finished chart is the whole brew and
    // not whatever the last tick happened to catch.
    useEffect(() => {
        if (!over) return;
        const taken = recorder.current?.samples ?? [];
        const intervals = recorder.current?.pauseIntervals ?? [];
        setPublished({
            runId,
            samples: [...taken],
            pauseIntervals: intervals,
                contactGaps: recorder.current?.contactGaps ?? NO_GAPS,
            elapsed: publishedSeconds(taken, intervals),
            teaNow: recorder.current?.sampleClockNow ?? 0,
            teaCycles: recorder.current?.teaCycleObservations ?? NO_TEA_CYCLES
        });
    }, [over, runId]);

    const pours = recipe?.pours ?? [];
    // Where the brew is standing, which is not always what it is doing. A
    // pause is the one phase that reports neither: read off `phase` alone it
    // is neither pouring nor over, so the whole ladder would drop to the
    // un-started look the moment the user pressed PAUSE, and the bypass rung
    // with it. The pause remembers what it interrupted; that is what the
    // picture is of.
    const before = phase.name === "outOfContact" ? phase.was : phase;
    const standing = before.name === "paused" ? before.was : before;
    const standingPouring = standing.name === "pouring";
    const standingSettling = standing.name === "settling";
    // The bypass is poured after every stage, so it counts as past them all.
    const standingBypass = standing.name === "bypass";
    const standingOver = OVER.has(standing.name);
    // Settling is treated like `over` here: every stage has physically poured,
    // so the ladder must stay fully lit rather than dropping to the un-started
    // look while the coffee drains.
    const activeIndex = standingPouring
        ? (standing as {name: "pouring"; pour: number; pours: number}).pour - 1
        : standingOver || standingSettling || standingBypass ? pours.length : null;

    // Where this stage was *planned* to begin. Still plan-relative, and still
    // only a time source: nothing that is persisted or exported passes through
    // here, and the rung's fill is millilitres now rather than seconds.
    const stageStart = pours
        .slice(0, Math.max(0, activeIndex ?? 0))
        .reduce((total, pour) => total + pourSeconds(pour) + pauseSeconds(pour), 0);
    const stageElapsed = pouring ? Math.max(0, elapsed - stageStart) : 0;

    // Per stage, 1-based on the machine's numbering. Computed for every stage
    // and not just the live one, because a stall stays visible after the stage
    // that suffered it is finished.
    const stalls: Stall[][] = pours.map((pour, i) =>
        stallsInStage(samples, i + 1, Math.max(pour.volume, 0), undefined, excused)
    );
    const stageWater: number[] = pours.map((_, i) => stageWaterFrom(samples, i + 1));

    const live = activeIndex !== null ? pours[activeIndex] : undefined;
    const liveTarget = live === undefined ? 0 : Math.max(live.volume, 0);
    // The rest has not begun until the water is in. Measured from the moment
    // the stage reached its target rather than from the plan, so an early or
    // late pour does not shift the countdown.
    const pouredAt = activeIndex !== null
        ? reachedAt(samples, activeIndex + 1, liveTarget)
        : null;
    const pauseElapsed = pouredAt === null ? 0 : Math.max(0, elapsed - pouredAt);

    // Holding is now a fact about the water, not a comparison against the
    // plan: the live stage has an unfinished stall. A planned rest cannot
    // produce one, which is what the old `stageElapsed > stageSpan` test got
    // wrong and then never recovered from.
    const liveStalls = activeIndex !== null ? (stalls[activeIndex] ?? []) : [];
    const heldSeconds = liveStalls.reduce((sum, s) => sum + s.seconds, 0);
    // `activeIndex !== null` leads the chain so TypeScript narrows it for the
    // `activeIndex + 1` below; `pouring` alone does not tell it anything.
    // One rule, asked of the present moment. `stalledNow` already refuses a
    // stage that has reached its target, so the planned rest is covered there
    // rather than by a second condition that could disagree with it.
    const holding = activeIndex !== null && pouring
        && stalledNow(samples, activeIndex + 1, liveTarget, undefined, excused);

    // The bypass, as one object for the three views that draw it.
    //
    // `pours.length + 1` is the lane the recorder stamps it into, so the live
    // figure and the recorded one come from the same arithmetic and cannot
    // disagree.
    const wantsBypass = recipe !== null && recipe.bypassEnabled
        && !recipe.isTea() && recipe.bypassVolume > 0;
    const bypassDelivered = wantsBypass
        ? stageWaterFrom(samples, pours.length + 1)
        : 0;
    const bypassSample = wantsBypass
        ? samples.find((s) => s.pour === pours.length + 1)
        : undefined;
    const lastPour = pours[pours.length - 1];
    const bypass: BypassView | undefined = !wantsBypass || recipe === null
        ? undefined
        : {
            volume: Math.max(recipe.bypassVolume, 0),
            temperature: recipe.bypassTemp,
            delivered: bypassDelivered,
            startedAt: bypassSample === undefined ? null : bypassSample.at / 1000,
            state: bypassRungState({
                phaseName: standing.name,
                over: standingOver,
                settling: standingSettling,
                activeIndex,
                stages: pours.length,
                lastPauseDone: lastPour !== undefined
                    && pauseElapsed >= pauseSeconds(lastPour),
                delivered: bypassDelivered
            })
          };

    function refuseAttempt(error: BrewRefusal): void {
        const held = owner.current;
        if (held === null || held.machine !== machine || held.runId !== runId) return;
        held.bagTracker?.event("refused");
        // Nothing was sent: retire app ownership without a machine failure or history row.
        held.recorder.stop();
        recorder.current = null;
        owner.current = null;
        protection.cancel();
        setRefusal({
            from: machine, runId,
            phase: {name: "failed", reason: "blocked", block: "busy", detail: error.message}
        });
    }

    async function brew(next: Recipe): Promise<void> {
        await brewer.brew(next, () => {
            protection.preflightRetry();
            replaceRecorder(machine, runId);
        }, refuseAttempt);
    }

    async function switchToProAndRetry(next: Recipe): Promise<void> {
        await brewer.switchToProAndRetry(next, refuseAttempt);
    }

    async function pauseBrew(): Promise<void> {
        const rollback = protection.manualPause();
        await brewer.pauseBrew(rollback);
    }

    async function resumeBrew(): Promise<void> {
        protection.manualResume();
        await brewer.resumeBrew();
    }

    async function cancelBrew(): Promise<void> {
        protection.cancel();
        await brewer.cancelBrew();
    }

    return {
        // `phase` after the spread on purpose: the sanitised local reading, not
        // the brewer's raw one, is what callers should see.
        ...brewer, phase, samples, pauseIntervals, contactGaps, elapsed, stageElapsed, activeIndex, holding,
        heldSeconds, stalls, stageWater, pauseElapsed, bypass, record,
        teaNow: current ? published.teaNow : 0,
        teaCycles: record?.teaCycles ?? (current ? published.teaCycles : NO_TEA_CYCLES),
        overflow: protection.overflow, overflowNow: protection.now, brew, pauseBrew, resumeBrew,
        cancelBrew, switchToProAndRetry
    };
}

export default useBrewRun;
