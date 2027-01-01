/**
 * The routes that lay out their own sides: they run a rail or a header's colour
 * up to the inset, so a margin around the whole screen would be wrong.
 */
const OWN_SIDES: ReadonlySet<string> = new Set([
    "index", "editRecipe", "brewHistory", "brewRecord", "brew"
]);

export function ownsSides(route: string): boolean {
    return OWN_SIDES.has(route);
}
