import {useEffect, useState} from "react";

import {fetchHubDetail, type HubDetailRow} from "@/library/hub/hubApi";
import {criteriaVocabulary, heldHubCriteria} from "@/library/hub/hubCriteria";
import {normaliseHubRow, type HubRecipe} from "@/library/hub/hubRow";

type Loaded = {
    request: string;
    detail: HubDetailRow | null;
    error: Error | null;
};

export function rowFromDetail(detail: HubDetailRow): HubRecipe {
    // The same vocabulary the list normalised against, or this screen would
    // split the same recipe's origin differently from the row that opened it.
    return normaliseHubRow({
        ...detail,
        pourCount: detail.pourList?.length ?? 0
    }, criteriaVocabulary(heldHubCriteria()));
}

/**
 * A link that does not carry a hub recipe id at all.
 *
 * Reachable from a malformed deep link, or from one with no `id` at all. It
 * used to leave the screen loading for ever: the fetch never started, so
 * nothing ever arrived to end it and nothing ever said why.
 */
export const UNREADABLE_LINK = new Error("That link does not point at a hub recipe.");
UNREADABLE_LINK.name = "UnreadableHubLink";

export type HubDetail = {
    loading: boolean;
    detail: HubDetailRow | null;
    error: Error | null;
    retry: () => void;
};

/**
 * One catalogue recipe, fetched by its id. NaN is a link that carried none.
 */
export function useHubDetail(recipeId: number): HubDetail {
    const [retry, setRetry] = useState(0);
    const [loaded, setLoaded] = useState<Loaded | null>(null);

    useEffect(() => {
        if (Number.isNaN(recipeId)) return;

        const request = `${recipeId}:${retry}`;
        const controller = new AbortController();
        let alive = true;

        fetchHubDetail(recipeId, controller.signal)
            .then((detail) => {
                if (alive) setLoaded({request, detail, error: null});
            })
            .catch((error) => {
                if (error instanceof Error && error.name === "AbortError") return;
                const caught = error instanceof Error
                    ? error
                    : new Error("The recipe hub could not answer that.");
                if (alive) setLoaded({request, detail: null, error: caught});
            });

        return () => {
            alive = false;
            controller.abort();
        };
    }, [recipeId, retry]);

    const request = `${recipeId}:${retry}`;
    const readable = !Number.isNaN(recipeId);
    const arrived = loaded !== null && loaded.request === request;
    const detail = arrived ? loaded.detail : null;
    const error = readable ? (arrived ? loaded.error : null) : UNREADABLE_LINK;
    const loading = readable && !arrived;

    return {loading, detail, error, retry: () => setRetry((value) => value + 1)};
}
