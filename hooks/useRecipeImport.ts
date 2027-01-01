import {useEffect, useRef, useState} from "react";

import {TYPING_DEBOUNCE_MS} from "@/constants/motion";
import {sharedSettings} from "@/hooks/useSetting";
import {useSettingsStore} from "@/hooks/useSettingsStore";
import {resolveOnOpen} from "@/library/duplicates";
import {
    decorateImport,
    fillImportBlanks,
    parseImportEntry,
    type ImportDecoration
} from "@/library/importDecoration";
import {type ImportSource} from "@/library/importInput";
import {planReimport, readPrints, rememberPrint, takeLatest} from "@/library/importRefresh";
import {asMachineModel} from "@/library/machine/machineModel";
import Recipe from "@/library/Recipe";
import {XBloomRecipe} from "@/library/XBloomRecipe";

/**
 * How long after a keystroke a parsing value is looked up.
 *
 * This cannot be a "finished typing" detector, and does not pretend to be. The
 * pod grammar is prefix-ambiguous -- `^[A-Za-z]{3}T?[0-9]{2,3}$` takes two or
 * three digits -- so `ETH12` and `ETH120` are both complete, and no timer can
 * tell "finished typing ETH12" from "paused halfway through ETH120". Pausing to
 * think is exactly when it fires.
 *
 * That is survivable only because a typed result does not navigate. A premature
 * resolve costs one wasted request and shows a name the user can see is wrong.
 * If typing is ever made to navigate, this constant becomes dangerous.
 *
 * Shared with the library search field, so the app's two act-as-you-type
 * fields cannot answer at two different speeds.
 */
const DEBOUNCE_MS = TYPING_DEBOUNCE_MS;

/**
 * How long a non-parsing value sits before the format is explained.
 *
 * Long, deliberately. Telling someone their half-typed code is invalid is
 * scolding them for not having finished.
 */
const ABANDONED_MS = 2500;

/** Lookup and local persistence failures have different remedies. */
export type ImportErrorReason = "network" | "notFound" | "unusable" | "storage";

/** What the found panel draws. Everything it needs, and nothing else. */
export type ImportPreview = {
    recipe: Recipe;
    /** The library already holds a recipe that would write the same card. */
    isExisting: boolean;
    name: string;
    subtitle: string;
    /**
     * The recipe's own picture (pod artwork, or the coffee photo an import
     * link brought), else the pod photo, else `""`.
     */
    imageURL: string;
};

export type ImportState =
    | {status: "idle"}
    | {status: "resolving"}
    | {status: "found"; preview: ImportPreview}
    | {status: "newer"; held: Recipe; latest: Recipe}
    | {status: "error"; reason: ImportErrorReason; message: string};

/**
 * Whether the value arrived whole, a character at a time, or as a shortcut.
 *
 * Atomic input navigates on its own; deliberate input waits to be asked. A
 * paste into the field, a share intent and the tile's shortcut all deliver a
 * complete value in one event that the user chose. Typing delivers a value that
 * is complete only by guesswork.
 *
 * The four are split because "arrived whole" conflates two genuinely different
 * situations that must diverge on *failure*:
 *
 *  - `"atomic"` is a paste into the sheet's own field, with the sheet open and
 *    the user's attention on it. The field stays drawn beside the running
 *    lookup -- there was already something to type in -- so nothing unmounts and
 *    the keyboard the user pasted with stays up. A failure lands under a field
 *    that never left, which is the right place to retry.
 *  - `"shared"` is a share intent pushed in from another app. The user's context
 *    is that other app, not this sheet, so the field is hidden while the lookup
 *    runs and -- crucially -- when a failure restores the field it must come back
 *    *without* focus, or the keyboard ambushes someone who never opened this
 *    sheet. See `focusField`.
 *
 * `"shortcut"` is the tile's paste shortcut: atomic, so it navigates on a fresh
 * recipe, but it must not re-open a recipe the sticky clipboard still points at.
 * Instead the shortcut degrades to the found panel *and* the field, so the user
 * can reach a different recipe -- which is what they opened the tile for. The
 * user is already in the sheet, so a degrade or a failure restores the field
 * *with* focus, ready to type the next code -- unlike the share intent.
 */
export type ImportIntent = "atomic" | "deliberate" | "shared" | "shortcut";

/**
 * The shape both React Native's `TextInputSelectionChangeEventData` event and
 * Tamagui's narrower `onSelectionChange` prop satisfy. Only the selection is
 * read, so the handler is typed to the least it needs -- the full
 * `NativeSyntheticEvent` is wider than Tamagui's prop and would not assign.
 */
export type SelectionChangeEvent = {
    nativeEvent: {selection: {start: number; end: number}};
};

type Options = {
    /** The library, for de-duplication. Passed in rather than re-opened here. */
    stored: Recipe[] | (() => Recipe[]);
    /** Navigation belongs to the screen; false declines a guarded navigation. */
    onOpenRecipe: (recipe: Recipe, isExisting: boolean) => void | boolean;
    /** Synchronous navigation preflight, checked before any existing-recipe write. */
    canOpenRecipe?: () => boolean;
    onOpenDeclined?: () => void;
    /**
     * Write a stored recipe back after an import link filled its blanks
     * (`fillImportBlanks`). Called once with a staged copy before the held
     * recipe changes or opens. Throw on failure to preserve the held copy.
     * Optional: without it an isolated filled copy opens for the editor to save.
     */
    onSaveExisting?: (recipe: Recipe) => void;
    onFeed?: (url: string) => void;
    onImported?: () => void;
    onDiscard?: () => void;
};

export type RecipeImport = {
    state: ImportState;
    /** The field's text. */
    value: string;
    /**
     * Whether the sheet should draw its input field.
     *
     * False while a share intent or the tile's shortcut resolves -- there is
     * nothing to type and the value came from outside the field -- and true
     * otherwise, including for a paste into the field itself (`"atomic"`), for a
     * shortcut that degrades to the found panel because the recipe is already
     * held, and whenever a lookup fails, so an error always leaves a field to
     * retry from. The rule lives here, the sole authority, not on the screen:
     * the degrade is discovered only after the fetch, so the sheet cannot decide
     * it from a prop set when it opened.
     */
    showField: boolean;
    /**
     * Whether the field, when the sheet draws it, should take focus.
     *
     * A plain open and reset stay quiet. The field is only unmounted and
     * remounted for the two intents that hide it -- a share intent and the tile
     * shortcut. When a *share intent* fails, restoring the field remounts a
     * `TextInput` whose focus would raise the keyboard. A share came from
     * another app, not this sheet, so
     * an unbidden keyboard is an ambush. A shortcut failure or degrade keeps
     * focus -- the user tapped the tile and is now in the sheet, ready to type
     * the next code. A typed or in-field-paste failure never unmounts the field,
     * so this does not touch its keyboard at all. Read by the sheet, which owns
     * the focus itself; the policy is the hook's.
     */
    focusField: boolean;
    /** Whether the "paste a link or a code" hint is showing. */
    hint: boolean;
    /** From the field. Decides paste versus typing from the size of the change. */
    onChangeText: (next: string) => void;
    /**
     * From the field. Tracks the selection so `onChangeText` can tell how many
     * characters a change inserted, not just the net change in length -- a code
     * pasted over a selected one nets zero and must still count as a paste.
     */
    onSelectionChange: (event: SelectionChangeEvent) => void;
    /**
     * From a paste affordance, a share intent, the tile shortcut, or an
     * import deep link.
     *
     * The optional decoration is what an import link carries besides the
     * recipe (issue #159): a coffee, and the provenance to record it under.
     */
    resolveNow: (
        source: ImportSource,
        intent: ImportIntent,
        decoration?: ImportDecoration
    ) => void;
    /** Text from a paste affordance, which may or may not parse. */
    onPastedText: (text: string) => void;
    /** Open the recipe the panel is showing. */
    openFound: () => void;
    acceptLatest: () => void;
    keepMine: () => void;
    /** Back to an empty field, cancelling anything in flight. */
    reset: () => void;
};

export function useRecipeImport({
    stored, onOpenRecipe, canOpenRecipe, onOpenDeclined, onSaveExisting, onFeed, onImported, onDiscard
}: Options): RecipeImport {
    const settingsStore = useSettingsStore();
    const [value, setValue] = useState("");
    const [state, setState] = useState<ImportState>({status: "idle"});
    const [hint, setHint] = useState(false);
    /**
     * Whether the sheet draws its field. See `showField` on `RecipeImport`. The
     * default is true (a plain tile tap opens an empty field); `resolve` hides
     * it for a share intent and the tile shortcut and restores it when a
     * shortcut degrades or when a lookup fails.
     */
    const [showField, setShowField] = useState(true);
    /**
     * Whether the field takes focus when the sheet next draws it. See
     * `focusField` on `RecipeImport`. Plain opening keeps the keyboard down;
     * resolving an intent sets its own policy for any restored field.
     */
    const [focusField, setFocusField] = useState(false);

    /**
     * The last text seen, tracked synchronously.
     *
     * The paste heuristic compares against the previous value, and reading that
     * from `value` state is a trap: two `onChangeText` calls in one React batch
     * would both see the pre-batch value, so the second computes a delta of 2
     * and is misread as a paste -- which *navigates* without asking, yanking the
     * user into the editor mid-keystroke. A ref updated inside the handler sees
     * the true previous character, so batched typing stays typing.
     */
    const lastValue = useRef("");

    /**
     * The field's selection just before the change now being handled.
     *
     * Paste detection needs the count of characters *inserted*, not the net
     * change in length. Selecting a six-character code and pasting a different
     * six-character code over it is a net delta of zero, and pasting a shorter
     * code is negative, so a net-length test misreads both as typing and fails
     * to navigate. Knowing how many characters the change replaced recovers the
     * inserted count: `inserted = newLength - oldLength + replacedLength`.
     *
     * The span is reset to a collapsed cursor the instant it is consumed (see
     * `onChangeText`). The field reports a selection through `onSelectionChange`
     * *before* the edit that replaces it; if that report is ever missing or
     * stale, the collapsed default makes `replacedLength` zero, which degrades
     * to the old net-length test rather than inventing a replacement. That
     * one-way default is deliberate: over-counting the replaced span is the only
     * way this could turn typing into a false paste, so the unknown case must
     * count nothing, never something.
     */
    const selection = useRef({start: 0, end: 0});

    /**
     * Which request is the newest.
     *
     * The `AbortSignal` is not enough on its own: a request can already have
     * resolved and be queued as a microtask when it is superseded.
     */
    const generation = useRef(0);
    const inFlight = useRef<AbortController | null>(null);
    const pending = useRef<{
        generation: number;
        recipe: Recipe;
        candidate: Recipe;
        isExisting: boolean;
        replace: boolean;
        decoration?: ImportDecoration;
        preview?: ImportPreview;
    } | null>(null);

    const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    /**
     * The library, read at the moment a result lands rather than captured when
     * the lookup started -- a save can happen in between.
     */
    const storedRef = useRef<Recipe[] | (() => Recipe[])>(stored);
    useEffect(() => {
        storedRef.current = stored;
    }, [stored]);

    const onOpenRef = useRef(onOpenRecipe);
    useEffect(() => {
        onOpenRef.current = onOpenRecipe;
    }, [onOpenRecipe]);
    const onSaveRef = useRef(onSaveExisting);
    useEffect(() => {
        onSaveRef.current = onSaveExisting;
    }, [onSaveExisting]);
    const followUp = useRef({onFeed, onImported, onDiscard});
    useEffect(() => {
        followUp.current = {onFeed, onImported, onDiscard};
    }, [onFeed, onImported, onDiscard]);

    useEffect(() => () => {
        clearTimers();
        generation.current++;
        inFlight.current?.abort();
    }, []);

    function clearTimers() {
        if (debounceTimer.current !== null) clearTimeout(debounceTimer.current);
        if (hintTimer.current !== null) clearTimeout(hintTimer.current);
        debounceTimer.current = null;
        hintTimer.current = null;
    }

    async function resolve(
        source: ImportSource,
        intent: ImportIntent,
        decoration?: ImportDecoration
    ) {
        clearTimers();
        setHint(false);
        // A share intent and the tile shortcut carry a whole value that came
        // from outside the field, so there is nothing to type: hide the field
        // while the lookup runs. Typing keeps its field, and so does a paste
        // *into* the field -- the field was already there and the keyboard with
        // it, so hiding it would only flicker. A degrading shortcut restores the
        // field below, after the fetch, once the recipe turns out to be held.
        setShowField(intent === "deliberate" || intent === "atomic");
        // Any field the sheet draws next wants focus, until an error decides
        // otherwise. Reset here so a prior share-intent failure cannot leave a
        // later lookup's field quiet.
        setFocusField(true);
        const mine = ++generation.current;
        pending.current = null;
        followUp.current.onDiscard?.();
        if (decoration?.feed !== undefined) followUp.current.onFeed?.(decoration.feed);
        inFlight.current?.abort();
        const controller = new AbortController();
        inFlight.current = controller;
        setState({status: "resolving"});

        const xb = new XBloomRecipe(
            source, asMachineModel(settingsStore().get("machineModel"))
        );

        // A failed lookup always restores the field, whatever the intent: an
        // error has nothing to navigate to, so the field must come back as the
        // way to retry or correct -- otherwise the sheet strands the user on an
        // error line with no input and no button.
        //
        // Whether that restored field grabs focus is the one thing that differs.
        // A share intent hid its field, so restoring it remounts a `TextInput`
        // whose focus would raise the keyboard on someone whose attention is
        // still in the app they shared from -- an ambush. Every other intent
        // either never hid the field (typed, in-field paste: the keyboard is
        // already where the user put it) or wants it back (the shortcut: the
        // user tapped the tile and is now here to type the next code).
        function fail(reason: ImportErrorReason, message: string) {
            pending.current = null;
            followUp.current.onDiscard?.();
            setShowField(true);
            if (intent === "shared") setFocusField(false);
            setState({status: "error", reason, message});
        }

        try {
            await xb.fetchRecipeDetail(controller.signal);
        } catch {
            // An abort lands here too, and is caught by the generation check --
            // a superseded lookup has nothing to say.
            if (mine !== generation.current) return;
            fail("network", "Couldn't reach xBloom. Check your connection.");
            return;
        }

        if (mine !== generation.current) return;

        const candidate = xb.getRecipe();
        if (!candidate) {
            // Named after the input rather than the server: this is where a
            // typo lands, and it is far more likely than an outage.
            fail("notFound", "No recipe with that code.");
            return;
        }

        try {
            candidate.fingerprint();
        } catch {
            // A recipe that cannot produce card bytes must not go any further.
            // `findDuplicate` treats one whose fingerprint throws as
            // identity-less, so it would slip past de-duplication and land in
            // the library as a permanent unwritable copy.
            fail("unusable", "That recipe can't be used here.");
            return;
        }

        // Before de-duplication, and on the candidate rather than the result.
        // If this recipe is already held, the stored one wins below: a link
        // must not rewrite a recipe the user has already edited. It may only
        // fill that recipe's blanks, which happens after the match.
        if (decoration !== undefined) decorateImport(candidate, decoration);

        // "brew", not the card-bytes default: an imported recipe carries its
        // bypass, and a card cannot. Matching on the card alone here hands the
        // user the stored twin without the dilution and calls it the same
        // recipe. A card read keeps the loose match, for the mirror-image
        // reason -- see `Identity`.
        const storedNow = typeof storedRef.current === "function"
            ? storedRef.current()
            : storedRef.current;
        const plan = planReimport(storedNow, candidate, readPrints(sharedSettings()));
        const {recipe, isExisting} = plan.kind === "new"
            ? resolveOnOpen(storedNow, candidate, "brew")
            : {recipe: plan.kind === "same" ? plan.recipe : plan.held, isExisting: true};
        pending.current = {
            generation: mine, recipe, candidate, isExisting,
            replace: plan.kind === "replace", decoration
        };
        if (plan.kind === "ask") {
            setState({status: "newer", held: recipe, latest: candidate});
            return;
        }

        // A paste into the field and a share intent both navigate on their own.
        // A shortcut navigates only for a recipe not already held: the tile's
        // paste shortcut degrades, rather than re-opening a recipe the sticky
        // clipboard still points at, so the user can reach a different one. A
        // share intent still navigates to a held recipe (with the "already in
        // your library" reveal), because re-sharing a specific link is a fresh
        // deliberate act on that link.
        if (
            intent === "atomic" ||
            intent === "shared" ||
            (intent === "shortcut" && !isExisting)
        ) {
            commitPending(mine);
            return;
        }

        // A degrading shortcut restores the field it hid, so the found panel and
        // an input to type something else are shown together -- which is the
        // whole point of the degrade.
        if (intent === "shortcut") setShowField(true);

        const preview: ImportPreview = {
            recipe,
            isExisting,
            name:     xb.getName(),
            subtitle: xb.getSubtitle(),
            // A held picture wins. Filling a blank is still pending until open.
            imageURL: recipe.imageURL || candidate.imageURL || xb.getImageURL()
        };
        pending.current.preview = preview;
        setState({status: "found", preview});
    }

    function resolveNow(
        source: ImportSource,
        intent: ImportIntent,
        decoration?: ImportDecoration
    ) {
        void resolve(source, intent, decoration);
    }

    function onSelectionChange(event: SelectionChangeEvent) {
        selection.current = event.nativeEvent.selection;
    }

    function onChangeText(next: string) {
        const previous = lastValue.current;
        // Take the span this edit replaced, then forget it: the next change is a
        // fresh cursor until `onSelectionChange` says otherwise, so a stale span
        // can never inflate a later keystroke into a false paste.
        const replaced = Math.abs(selection.current.end - selection.current.start);
        selection.current = {start: 0, end: 0};
        lastValue.current = next;
        setValue(next);
        clearTimers();
        setHint(false);
        followUp.current.onDiscard?.();

        // React Native 0.86 has no `onPaste` on `TextInput`, so a paste is
        // inferred from how many characters this change *inserted*: more than
        // one at a time is a paste. Inserted, not the net change in length --
        // pasting a code over a selected one is a net delta of zero or negative
        // and would otherwise be misread as typing. `replaced` (the selection
        // the change overwrote) recovers the count. A pasted link is dozens of
        // characters and a pasted pod code five or six, so the inference is
        // never close in practice. The one miss -- inserting a single character
        // -- is treated as typing and merely waits, which is why a heuristic is
        // acceptable here; the dangerous opposite miss (typing read as a paste,
        // which navigates) cannot arise from `replaced`, since typing into a
        // collapsed cursor leaves it zero and a selection replaced by one
        // character still nets a single insert.
        const inserted = next.length - previous.length + replaced;
        const pasted = inserted > 1;
        const entry = parseImportEntry(next);

        if (pasted && entry) {
            void resolve(entry.source, "atomic", entry.decoration);
            return;
        }

        // Any edit invalidates a result or an error on screen.
        generation.current++;
        pending.current = null;
        inFlight.current?.abort();
        setState({status: "idle"});

        if (entry) {
            debounceTimer.current = setTimeout(() => {
                void resolve(entry.source, "deliberate", entry.decoration);
            }, DEBOUNCE_MS);
            return;
        }

        // Nothing to look up. If they have also stopped, explain the format --
        // the sheet has no button to press and would otherwise sit in silence.
        if (next.trim().length > 0) {
            hintTimer.current = setTimeout(() => setHint(true), ABANDONED_MS);
        }
    }

    function onPastedText(text: string) {
        // `getStringAsync` answers `''` for an empty clipboard and for a paste
        // the user denied, and iOS offers no way to tell them apart. Treated as
        // nothing having happened: reporting "your clipboard is empty" to
        // someone who has just denied permission would be a lie.
        if (text.trim().length === 0) return;

        // A paste is an edit, so it invalidates whatever is on screen *before*
        // the parse attempt. Without this, a debounce armed by earlier typing
        // could fire after the paste and show a panel for text no longer in the
        // field. Unconditional and first, for the same reason `onChangeText`
        // clears state on every keystroke.
        clearTimers();
        setHint(false);
        generation.current++;
        pending.current = null;
        followUp.current.onDiscard?.();
        inFlight.current?.abort();
        setState({status: "idle"});

        lastValue.current = text;
        setValue(text);
        const entry = parseImportEntry(text);
        if (entry) {
            void resolve(entry.source, "atomic", entry.decoration);
            return;
        }

        // A paste that does not parse gets the hint immediately, not after
        // `ABANDONED_MS`. That delay exists to avoid scolding someone still
        // typing; a paste is finished by definition, so there is no half-typed
        // state to be polite about, and silence here would be the only feedback.
        setHint(true);
    }

    /**
     * Hand the recipe to the screen and clear this interaction in one act.
     *
     * The reset belongs here, in the authority, not on the screen. Opening a
     * recipe closes the sheet by navigating (`onOpenRecipe` -> `router.push`),
     * which never re-fires the sheet's `onOpenChange` -- so a reset wired only
     * to that close path (see `app/index.tsx`) would leave the found panel and
     * the typed value alive under the pushed editor, and the next time the tile
     * opened the sheet they would still be there. Resetting the moment the
     * recipe is handed over means every close path is covered, and a fourth one
     * added later cannot forget.
     */
    function handOff(recipe: Recipe, isExisting: boolean) {
        if (onOpenRef.current(recipe, isExisting) === false) {
            followUp.current.onDiscard?.();
        } else {
            if (!isExisting) {
                const storedNow = typeof storedRef.current === "function"
                    ? storedRef.current() : storedRef.current;
                rememberPrint(sharedSettings(), recipe, storedNow.map(entry => entry.uuid));
            }
            followUp.current.onImported?.();
        }
        clearInteraction();
    }

    function openFound() {
        if (state.status !== "found") return;
        const work = pending.current;
        if (work?.preview !== state.preview) return;
        commitPending(work.generation);
    }

    function acceptLatest() {
        const work = pending.current;
        if (state.status !== "newer" || work?.candidate !== state.latest) return;
        commitPending(work.generation, true);
    }

    function keepMine() {
        const work = pending.current;
        if (state.status !== "newer" || work?.candidate !== state.latest) return;
        commitPending(work.generation, false);
    }

    function commitPending(mine: number, replace?: boolean) {
        const work = pending.current;
        if (mine !== generation.current || work?.generation !== mine) return;
        // Consume before calling storage or navigation: both may synchronously
        // re-enter the hook, and a second tap must never replay a write.
        pending.current = null;
        if (canOpenRecipe?.() === false) {
            onOpenDeclined?.();
            followUp.current.onDiscard?.();
            clearInteraction();
            return;
        }
        const {recipe, candidate, isExisting, decoration} = work;
        const replacing = replace ?? work.replace;
        let opening = recipe;
        let saved = false;
        if (isExisting) {
            const updated = new Recipe(undefined, JSON.stringify(recipe));
            if (replacing) takeLatest(updated, candidate);
            const filled = decoration !== undefined && fillImportBlanks(updated, decoration);
            if (replacing || filled) {
                const save = onSaveRef.current;
                if (save === undefined) {
                    opening = updated;
                } else {
                    try {
                        save(updated);
                    } catch {
                        followUp.current.onDiscard?.();
                        setShowField(true);
                        setFocusField(false);
                        setState({
                            status: "error", reason: "storage",
                            message: "Couldn't save the recipe. Try importing it again."
                        });
                        return;
                    }
                    Object.assign(recipe, updated);
                    saved = true;
                }
            }
        }
        if (replacing && saved) {
            rememberPrint(sharedSettings(), recipe);
        }
        handOff(opening, isExisting);
    }

    function reset() {
        followUp.current.onDiscard?.();
        clearInteraction();
    }

    function clearInteraction() {
        clearTimers();
        generation.current++;
        pending.current = null;
        inFlight.current?.abort();
        lastValue.current = "";
        setValue("");
        setHint(false);
        setShowField(true);
        setFocusField(false);
        setState({status: "idle"});
    }

    return {state, value, showField, focusField, hint, onChangeText, onSelectionChange, resolveNow, onPastedText, openFound, reset, acceptLatest, keepMine};
}
