/** Present, so the sheet offers a photo and a PDF as a phone does. Reads nothing. */
export const RecipeText = {
    recognise:         async () => [],
    recogniseDocument: async () => ({pages: [], pageCount: 0}),
    takePhoto:         async () => null
};
