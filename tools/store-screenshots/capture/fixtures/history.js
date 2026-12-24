import {sharedBrewDatabase} from "../../../foldable-shots/fixtures/history";
import {brews, evidence, recipes} from "./data";

export * from "../../../foldable-shots/fixtures/history";

/** The editor's "how it has gone", agreeing with the card on Home. */
function summaryFor(uuid) {
    const mine = brews.filter((brew) => brew.recipeUuid === uuid);
    const known = evidence()[uuid];
    if (known === undefined) {
        return {times: 0, lastAt: 0, avgRating: 0, rated: 0, timed: 0, meanBrewSeconds: 0,
            measured: 0, meanCupMl: 0, abandoned: 0, lastDial: null};
    }
    const mean = (of) => mine.reduce((sum, brew) => sum + of(brew), 0) / mine.length;
    return {
        times: known.brews, lastAt: known.lastBrewedAt, avgRating: known.avgRating, rated: mine.length,
        timed: mine.length, meanBrewSeconds: mean((brew) => (brew.endedAt - brew.pouringAt) / 1000),
        measured: mine.length, meanCupMl: mean((brew) => brew.cupTotal), abandoned: 0,
        lastDial: recipes.find((recipe) => recipe.uuid === uuid).grindSize
    };
}

sharedBrewDatabase().summaryFor = summaryFor;
export const useRecipeRating = (recipe) => ({summary: summaryFor(recipe?.uuid ?? recipe), rate: () => {}});
