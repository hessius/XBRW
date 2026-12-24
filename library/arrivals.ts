/**
 * The recipe another screen has just put in the library, for Home to show.
 *
 * On a wide screen Home keeps one recipe open beside the list. Coming back from
 * the catalogue it should be the one just saved, and the catalogue is a screen
 * of its own with no way to hand it over. Taken once, so a later visit does not
 * change what the user has chosen since.
 */
let arrived: string | null = null;

export function noteArrival(uuid: string): void {
    arrived = uuid;
}

export function takeArrival(): string | null {
    const uuid = arrived;
    arrived = null;
    return uuid;
}
