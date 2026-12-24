/**
 * A small catalogue in place of xBloom's own.
 *
 * The real one is other people's recipes with other companies' packaging in the
 * pictures. These are invented, and `shoot.mjs` draws the bags.
 */
export class HubApiError extends Error {}

const ROWS = [
    ["Aricha Lot 12", "Northlight", "Ethiopia", "Washed", "Heirloom", ["Bergamot", "Apricot"], 1, 15, 16, 52, 4],
    ["El Mirador", "Slow Tide", "Colombia", "Anaerobic", "Castillo", ["Strawberry", "Cocoa"], 2, 18, 15, 55, 5],
    ["Kiambu Peaberry", "Harbour & Pine", "Kenya", "Washed", "SL34", ["Grapefruit", "Blackberry"], 1, 15, 17, 49, 3],
    ["La Esperanza", "Copper Kettle", "Guatemala", "Washed", "Bourbon", ["Almond", "Red apple"], 2, 20, 16, 58, 4],
    ["Volcán Azul", "Northlight", "Costa Rica", "Honey", "Caturra", ["Honey", "Orange"], 2, 15, 16, 54, 4],
    ["Shantawene", "Slow Tide", "Ethiopia", "Natural", "74158", ["Blueberry", "Rose"], 1, 16, 15, 51, 5],
    ["Fazenda Aurora", "Copper Kettle", "Brazil", "Natural", "Yellow Catuai", ["Hazelnut", "Cacao"], 3, 18, 15, 60, 3],
    ["Gakenke Hill", "Harbour & Pine", "Rwanda", "Washed", "Red Bourbon", ["Black tea", "Plum"], 1, 15, 16, 53, 4],
    ["Alto del Sol", "Northlight", "Peru", "Washed", "Typica", ["Lemon", "Panela"], 2, 15, 16, 54, 4],
    ["Finca Luna", "Slow Tide", "Panama", "Washed", "Gesha", ["Jasmine", "Mandarin"], 1, 15, 17, 50, 5]
].map(([recipeName, userName, origin, process, varietal, flavor, roast, dose, ratio, grind, pourCount], index) => ({
    communityRecipeId: index + 1, recipeId: index + 1, recipeName, userName, userAvatar: null,
    imageUrl: `https://pictures.invalid/bag-${index}.svg`,
    official: 0, model: "J15", cupType: "Omni", cupTypeInt: 2, type: "Coffee",
    origin: [origin], varietal: [varietal], process: [process], flavor, roast,
    dose, grinderSize: grind, rpm: 90, pourCount, grandWater: ratio, volume: String(dose * ratio),
    likesCount: 40 - index, shareRecipeLink: `https://pictures.invalid/recipe-${index}`
}));

const items = (names) => [...new Set(names)].map((name, index) => ({name, value: String(index + 1)}));

export const fetchHubPage = async () =>
    ({pageIndex: 1, pageSize: ROWS.length, totalPage: 1, total: ROWS.length, list: ROWS});

export const fetchHubCriteria = async () => ({
    originList:     items(ROWS.flatMap((row) => row.origin)),
    varietalList:   items(ROWS.flatMap((row) => row.varietal)),
    processingList: items(ROWS.flatMap((row) => row.process)),
    flavorList:     items(ROWS.flatMap((row) => row.flavor)),
    roastList: items(["Light", "Medium light", "Medium", "Medium dark", "Dark"]),
    machineList: [], cupTypeList: [], coffeeTypeList: items(["Coffee"])
});

export async function fetchHubDetail(id) {
    const {pourCount, ...row} = ROWS[id - 1];
    const bloom = row.dose * 3;
    const each = Math.floor((row.dose * row.grandWater - bloom) / (pourCount - 1));
    return {
        ...row, uploadDate: null,
        introduce: "Pour gently and let the bed drain between the stages. Go two steps finer once the bag has rested for a month.",
        pourList: Array.from({length: pourCount}, (_, stage) => ({
            theName: stage === 0 ? "Bloom" : `Pour ${stage}`,
            volume: stage === 0 ? row.dose * row.grandWater - each * (pourCount - 1) : each,
            temperature: 93 - stage, pausing: stage === pourCount - 1 ? 0 : 30 - stage * 5,
            pattern: stage === 0 ? 3 : 2
        }))
    };
}
