import {CUP_TYPE} from "@/library/Recipe";

import {quiet} from "../../../foldable-shots/fixtures/quiet";
import {evidence, recipes} from "./data";

/** What each stock shelf asks, said in JavaScript: there is no SQL in a browser. */
const STOCK = {
    favourites:    (recipe) => recipe.favourite,
    omniDripper:   (recipe) => recipe.cupType === CUP_TYPE.OMNI && recipe.pours.length > 3,
    fewStages:     (recipe) => recipe.pours.length <= 3,
    manyStages:    (recipe) => recipe.pours.length > 4,
    shortRatio:    (recipe) => recipe.ratio < 15,
    longRatio:     (recipe) => recipe.ratio > 16,
    hot:           (recipe) => recipe.pours[0].temperature >= 94,
    mine:          (recipe) => recipe.source === "manual",
    mostBrewed:    (recipe) => evidence()[recipe.uuid].brews > 10,
    recentlyAdded: (recipe) => recipes.indexOf(recipe) < 3
};

const matching = (id) => {
    if (id in STOCK) return recipes.filter(STOCK[id]);
    if (id.startsWith("tag:")) {
        const tag = id.slice(4).toLowerCase();
        return recipes.filter((recipe) => recipe.tags.some((one) => one.toLowerCase() === tag));
    }
    if (id.startsWith("roaster:")) {
        const roaster = id.slice(8).toLowerCase();
        return recipes.filter((recipe) => recipe.coffee?.roaster?.toLowerCase() === roaster);
    }
    return [];
};
const members = (most) => (ids) =>
    Object.fromEntries(ids.map((id) => [id, matching(id).slice(0, most)]));
const tags = [...new Set(recipes.flatMap((recipe) => recipe.tags))];

export default class RecipeDatabase {
    constructor() {
        return quiet({
            getRecipe:            (uuid) => recipes.find((recipe) => recipe.uuid === uuid) ?? null,
            queryRecipes:         ({search = "", filters = []} = {}) => recipes.filter((recipe) =>
                recipe.displayName().toLowerCase().includes(search.trim().toLowerCase())
                && filters.every((id) => matching(id).includes(recipe))),
            retrieveAllRecipes:   () => recipes,
            countRecipes:         () => recipes.length,
            countRecipesByFilter: (ids) =>
                Object.fromEntries(ids.map((id) => [id, matching(id).length])),
            countRecipesByTag:    () => tags.map((tag) => ({tag, count: matching(`tag:${tag}`).length})),
            countUnreadableRecipes: () => 0,
            brewEvidence:         evidence,
            shelfMembers:         members(4),
            shelfPhotoMembers:    () => ({})
        }, (name) => /count.*By|query|all/i.test(name) ? [] : null);
    }
}
