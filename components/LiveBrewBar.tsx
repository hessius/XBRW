import React, {useEffect, useRef, useState, useSyncExternalStore} from "react";
import {Keyboard, View} from "react-native";
import {usePathname} from "expo-router";

import BrewMiniBar from "@/components/BrewMiniBar";
import BrewNoteSheet from "@/components/BrewNoteSheet";
import BrewRatingBar from "@/components/BrewRatingBar";
import {EXIT_GRACE} from "@/components/XbrwSheet";
import {useSteadyRouter} from "@/hooks/steadyRouter";
import {useAppearance} from "@/hooks/useAppearance";
import {useLiveBrew, useLiveBrews, type ListedRun} from "@/hooks/useLiveBrew";
import {
    performLiveBrewBarAction, requestLiveBrewBarNavigation, useLiveBrewBarCovered
} from "@/hooks/useLiveBrewBarGuard";
import {usePane, usePaneNow} from "@/hooks/usePane";
import {useMachineTag} from "@/hooks/useMachineTag";
import {useRatingPrompt} from "@/hooks/useRatingPrompt";
import {useScreenSize} from "@/hooks/useScreenSize";
import {resolveAccent} from "@/library/accent";
import {poursFromPlan} from "@/library/brew/BrewRecord";
import {brewFigures} from "@/library/brew/brewFigures";
import type {StoredBrew} from "@/library/BrewDatabase";
import {columnsState, subscribeToColumns} from "@/library/panes/columnsState";
import {STABLE_HOST} from "@/constants/views";

/** The least width a bar can say its brew in. Bars go side by side from there. */
const BAR_WIDTH = 320;

/** One machine's brew, on its own bar. */
function RunBar({listed: {run, dismiss}, stacked}: {listed: ListedRun; stacked: boolean}) {
    const machine = useMachineTag(run.machineId ?? "");
    const router = useSteadyRouter();
    const where = usePane()?.machineId;
    // `view=1`, not the recipe: this opens the run that is already going rather
    // than asking for a new one. Named only where there is another it could be.
    const route = machine === undefined || run.machineId === undefined ? "/brew?view=1"
        : `/brew?view=1&machineId=${encodeURIComponent(run.machineId)}` as const;
    return (
        <BrewMiniBar
            machine={machine}
            stacked={stacked}
            beverageKind={run.recipe.isTea() ? "tea" : "coffee"}
            recipeName={run.recipe.displayName()}
            dose={run.recipe.dosage}
            pours={run.recipe.pours}
            samples={run.samples}
            pauseIntervals={run.pauseIntervals}
            bypass={run.bypass}
            accent={resolveAccent(run.recipe)}
            phase={run.phase}
            elapsed={run.elapsed}
            holding={run.holding}
            heldSeconds={run.heldSeconds}
            onOpen={() => requestLiveBrewBarNavigation(() => router.push(route), where)}
            onDismiss={() => performLiveBrewBarAction(dismiss, where)}
        />
    );
}

/**
 * Whatever the bottom of the app has to say, wherever you are.
 *
 * Mounted beside the navigator rather than inside a screen: a brew you walked
 * away from is still there when you are in Settings or the editor, and the
 * question about the brew you have just drunk has exactly the same shape.
 *
 * One slot, and live runs always win it: a bar for each machine that has one. A brew that is happening is time
 * critical and a question about an old one is not, so the question waits until
 * the new brew is over.
 */
/**
 * Where the bar has nothing to add.
 *
 * `brew` is the same brew at full size. The other two are the record it
 * becomes: the modal covers them, and the rating question would be asking
 * about the very brew the screen is already showing.
 */
const SILENT = new Set(["/brew", "/brewRecord", "/brewHistory"]);

const columnsOpen = () => columnsState().open;

export default function LiveBrewBar() {
    const {setRatingNoteOpen} = useLiveBrew();
    // A machine's column says its own brew. The app's bar says them all, and
    // nothing while the columns are up, for each of them has one.
    const pane = usePane();
    const now = usePaneNow();
    const where = pane?.machineId;
    const columns = useSyncExternalStore(subscribeToColumns, columnsOpen, columnsOpen);
    const all = useLiveBrews();
    const runs = pane === null ? all : all.filter(({run}) => run.machineId === pane.machineId);
    const brewing = runs.length > 0;
    const {palette} = useAppearance();
    const {width} = useScreenSize();
    const across = runs.length > 1 && width / runs.length >= BAR_WIDTH;
    const prompt = useRatingPrompt();
    const router = useSteadyRouter();
    const routed = usePathname();
    const pathname = now?.path ?? routed;
    const covered = useLiveBrewBarCovered();
    const wasSilent = useRef(SILENT.has(pathname));
    // The brew the note sheet is about, held here rather than read from the
    // prompt. Rating is what opens the sheet, and a rated brew is no longer a
    // brew the prompt offers -- so a sheet drawn from `prompt.brew` would be
    // unmounted by the very gesture that opened it.
    const [noting, setNoting] = useState<StoredBrew | null>(null);
    const [noteOpen, setNoteOpen] = useState(false);
    const [noteDraft, setNoteDraft] = useState("");
    const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        const silent = SILENT.has(pathname);
        if (wasSilent.current && !silent) {
            prompt.refresh();
        }
        wasSilent.current = silent;
    }, [pathname, prompt]);

    function commitNoteDraft(updateLocal: boolean): void {
        Keyboard.dismiss();
        if (noting !== null && noteDraft !== (noting.note ?? "") &&
            prompt.annotate(noting.id, noteDraft)) {
            if (updateLocal) {
                setNoting((was) => was === null ? was : {...was, note: noteDraft});
            }
        }
    }

    function closeNoteSheet(): void {
        commitNoteDraft(true);
        setNoteOpen(false);
        setRatingNoteOpen(false);
        const closing = noting?.id;
        if (closeTimer.current !== null) {
            clearTimeout(closeTimer.current);
        }
        closeTimer.current = setTimeout(() => {
            closeTimer.current = null;
            setNoting((was) => was?.id === closing ? null : was);
        }, EXIT_GRACE);
    }

    function openNoteSheet(brew: StoredBrew, rating: number): void {
        if (closeTimer.current !== null) {
            clearTimeout(closeTimer.current);
            closeTimer.current = null;
        }
        setNoting({...brew, rating});
        setNoteDraft(brew.note ?? "");
        setNoteOpen(true);
        setRatingNoteOpen(true);
    }

    useEffect(() => {
        if ((SILENT.has(pathname) || brewing) && noting !== null) {
            Keyboard.dismiss();
            if (noteDraft !== (noting.note ?? "")) {
                prompt.annotate(noting.id, noteDraft);
            }
            const timer = setTimeout(() => {
                if (noting !== null) setNoting(null);
                if (noteOpen) setNoteOpen(false);
                if (noteDraft !== "") setNoteDraft("");
            }, 0);
            return () => clearTimeout(timer);
        }
    }, [pathname, brewing, noting, noteDraft, noteOpen, prompt]);

    useEffect(() => () => {
        if (closeTimer.current !== null) clearTimeout(closeTimer.current);
    }, []);

    if (SILENT.has(pathname) || (pane === null && columns && pathname === "/")) {
        return null;
    }

    if (brewing) {
        return (
            <View {...STABLE_HOST} testID="live-brew-bar-host" accessibilityElementsHidden={covered}
                importantForAccessibility={covered ? "no-hide-descendants" : "auto"}
                pointerEvents={covered ? "none" : "auto"}>
                <View testID="live-brew-bars" style={across ? {flexDirection: "row", backgroundColor: palette.surface} : undefined}>
                    {runs.map((listed, index) => (
                        <View key={listed.key} style={across ? {flex: 1, minWidth: 0} : undefined}>
                            <RunBar listed={listed} stacked={!across && index < runs.length - 1}/>
                        </View>
                    ))}
                </View>
            </View>
        );
    }

    // The question is about the last brew on any machine, so one column asks it.
    const asking = now?.leads === false ? null : prompt.brew;
    if (asking === null && noting === null) return null;

    return (
        <View {...STABLE_HOST} testID="live-brew-bar-host" accessibilityElementsHidden={covered}
            importantForAccessibility={covered ? "no-hide-descendants" : "auto"}
            pointerEvents={covered ? "none" : "auto"}>
            {asking !== null && (
                <BrewRatingBar
                    recipeName={asking.recipeName}
                    figures={brewFigures(asking)}
                    pours={poursFromPlan(asking.plan)}
                    accent={asking.accent}
                    onOpen={() => requestLiveBrewBarNavigation(() => router.push(`/brewRecord?id=${asking.id}`), where)}
                    onRate={(rating) => performLiveBrewBarAction(() => {
                        // Written first, so dismissing the sheet loses nothing.
                        if (!prompt.rate(asking.id, rating)) return;
                        openNoteSheet(asking, rating);
                    }, where)}
                    onDismiss={() => performLiveBrewBarAction(() => prompt.dismiss(asking.id), where)}
                />
            )}
            {noting !== null && (
                <BrewNoteSheet
                    open={noteOpen}
                    onOpenChange={(open) => {
                        if (open) {
                            setNoteOpen(true);
                            setRatingNoteOpen(true);
                        } else {
                            closeNoteSheet();
                        }
                    }}
                    onDone={closeNoteSheet}
                    figures={brewFigures(noting)}
                    recipeName={noting.recipeName}
                    beverageKind={noting.beverageKind}
                    rating={noting.rating ?? 0}
                    note={noting.note ?? ""}
                    onRate={(rating) => {
                        if (!prompt.rate(noting.id, rating)) return;
                        setNoting((was) => was === null ? was : {...was, rating});
                    }}
                    onNote={(note) => {
                        if (!prompt.annotate(noting.id, note)) return;
                        setNoteDraft(note);
                        setNoting((was) => was === null ? was : {...was, note});
                    }}
                    onNoteDraft={setNoteDraft}
                />
            )}
        </View>
    );
}
