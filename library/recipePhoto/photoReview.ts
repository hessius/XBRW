/**
 * What to check, on its way through the route to the editor.
 *
 * @returns the list, which may be empty, or null when the recipe did not come
 * from a picture. A parameter that is there but unreadable still means "from a
 * picture", so it answers an empty list: the editor must ask either way.
 */
export function parsePhotoChecks(param: string | undefined): string[] | null {
    if (param === undefined || param === "") return null;
    try {
        const parsed: unknown = JSON.parse(param);
        return Array.isArray(parsed)
            ? parsed.filter((entry): entry is string => typeof entry === "string") : [];
    } catch {
        return [];
    }
}
