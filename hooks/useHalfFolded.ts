import {addHingeListener, getHinge} from "expo-hinge";
import {useSyncExternalStore} from "react";

/** Whether the phone stands half folded right now. False on every phone that does not fold. */
export function isHalfFolded(): boolean {
    return getHinge()?.status === "partiallyOpen";
}

function subscribe(changed: () => void): () => void {
    const subscription = addHingeListener(changed);
    return () => subscription.remove();
}

/**
 * Whether the phone stands half folded, kept up to date.
 *
 * The status and not the angle: the system decides where flat ends, and the
 * angle changes with every small movement of the hand.
 */
export function useHalfFolded(): boolean {
    return useSyncExternalStore(subscribe, isHalfFolded, () => false);
}
