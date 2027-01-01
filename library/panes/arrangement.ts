/**
 * Which saved machines stand side by side, and in what order.
 *
 * The order holds every saved machine, not only the ones on screen, so a window
 * made narrower and then wider again puts each one back where it was.
 */
export type Arrangement = {
    /** Every saved machine. The first ones are the ones with a column. */
    order: readonly string[];
    /** The machine that was in use when this was worked out. */
    inUse: string;
};

/**
 * Bring an arrangement up to date with what is saved, in use and fits.
 *
 * A machine put to use without a column takes the column of the one that was in
 * use before it, which is the one the user was looking at when they picked it.
 *
 * Returns the same object when nothing changes, so it can be held as state.
 */
export function arrange(
    before: Arrangement, saved: readonly string[], inUse: string, columns: number
): Arrangement {
    const order = before.order.filter((id) => saved.includes(id));
    order.push(...saved.filter((id) => !order.includes(id)));

    const at = order.indexOf(inUse);
    // One column shows the machine in use, wherever it stands in the order.
    if (columns > 1 && at >= columns) {
        const left = order.indexOf(before.inUse);
        const to = left >= 0 && left < columns ? left : columns - 1;
        [order[to], order[at]] = [order[at], order[to]];
    }

    const same = before.inUse === inUse && order.length === before.order.length
        && order.every((id, index) => id === before.order[index]);
    return same ? before : {order, inUse};
}

/** The machines that have a column, left to right. */
export function columnsOf({order, inUse}: Arrangement, columns: number): readonly string[] {
    if (columns > 1) return order.slice(0, columns);
    return order.includes(inUse) ? [inUse] : order.slice(0, 1);
}
