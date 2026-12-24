import {evidence, recipes} from "./data";
import {quiet} from "./quiet";

const lists = (name) => /count.*By|Members|query|all/i.test(name) ? [] : null;

export default class RecipeDatabase {
    constructor() {
        return quiet({
            getRecipe:            (uuid) => recipes.find((recipe) => recipe.uuid === uuid) ?? null,
            queryRecipes:         ({search = "", filters = []} = {}) => recipes.filter((recipe) =>
                recipe.displayName().toLowerCase().includes(search.trim().toLowerCase())
                && (!filters.includes("favourites") || recipe.favourite)),
            retrieveAllRecipes:   () => recipes,
            countRecipes:         () => recipes.length,
            countRecipesByFilter: (ids) => Object.fromEntries(ids.map((id) => [id, 0])),
            countUnreadableRecipes: () => 0,
            brewEvidence:         evidence,
            shelfMembers:         () => ({}),
            shelfPhotoMembers:    () => ({})
        }, lists);
    }
}
