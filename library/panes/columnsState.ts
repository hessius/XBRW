/**
 * What the machine columns tell the parts of the app that are not inside one.
 *
 * Module state rather than context, because the readers are above the columns
 * (the app's own theme and brew bar) or are not components at all (`notify`).
 */
export type ColumnsState = {
    /** How many columns the window has room for. Zero until it has been measured. */
    room: number;
    /** Whether the columns stand in for Home, be it only one of them. */
    open: boolean;
    /** The machines with a column, left to right. */
    shown: readonly string[];
    /** The machine whose column was touched last. */
    inUse: string;
    /** How wide each column is. */
    width: number;
};

const CLOSED: ColumnsState = {room: 0, open: false, shown: [], inUse: "", width: 0};

let state = CLOSED;
const listeners = new Set<() => void>();

export function columnsState(): ColumnsState {
    return state;
}

/** Whether two machines fit side by side in this window. */
export function columnsHaveRoom(): boolean {
    return state.room > 1;
}

export function subscribeToColumns(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function publishColumns(next: ColumnsState): void {
    if (next.room === state.room && next.open === state.open && next.width === state.width
        && next.inUse === state.inUse
        && next.shown.length === state.shown.length
        && next.shown.every((id, index) => id === state.shown[index])) return;
    state = next;
    for (const listener of [...listeners]) listener();
}

/** The columns are gone, or were never there. */
export function closeColumns(): void {
    publishColumns(CLOSED);
}
