import {accents} from "@/constants/colors";
import Pour from "@/library/Pour";
import Recipe, {CUP_TYPE} from "@/library/Recipe";
import {planFromPours} from "@/library/brew/BrewRecord";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/**
 * Mid-morning on the day the pictures are taken, so "today" on a card and a
 * date in the history agree with each other and nobody brews at three at night.
 */
export const NOW = (() => {
    const day = new Date();
    day.setHours(9, 12, 0, 0);
    return Math.min(day.getTime(), Date.now());
})();

const [SKY, PEACH, BLOSSOM, SAGE, MINT, LILAC, ICE, ROSE] = accents.coffee;

/**
 * Invented roasters and coffees. No real company's name belongs in a store
 * picture without its permission.
 *
 * `pours` is [ml, °C, seconds of rest, pattern, agitation].
 */
const LIBRARY = [
    {name: "Guji Uraga", roaster: "Northlight", accent: BLOSSOM, dose: 15, ratio: 16, grind: 53, star: true,
        note: "Jasmine and white peach.", tags: ["Morning"],
        pours: [[45, 93, 30, 2, 1], [70, 93, 18, 1, 0], [70, 92, 16, 1, 0], [55, 91, 0, 0, 0]]},
    {name: "Nyeri Hilltop AA", roaster: "Harbour & Pine", accent: LILAC, dose: 16, ratio: 16, grind: 50, star: true,
        note: "Blackcurrant. Grind finer when it is fresh.", tags: ["Morning"],
        pours: [[48, 94, 35, 1, 1], [104, 93, 24, 1, 0], [104, 92, 0, 0, 0]]},
    {name: "Seventeen Steps", roaster: "", accent: SKY, dose: 16, ratio: 15.5, grind: 54, star: true,
        note: "Too long for any card.", tags: ["On the bar"], bypass: 40,
        pours: Array.from({length: 17}, (_, stage) => [stage === 0 ? 40 : 13, 94 - Math.floor(stage / 3), stage < 16 ? 6 : 0, stage % 3, 0])},
    {name: "Huila Pink Bourbon", roaster: "Northlight", accent: MINT, dose: 15, ratio: 17, grind: 55,
        note: "", tags: ["On the bar"],
        pours: [[45, 92, 30, 2, 1], [80, 92, 20, 1, 0], [75, 91, 15, 1, 0], [55, 90, 0, 0, 0]]},
    {name: "Nyungwe Honey", roaster: "Slow Tide", accent: PEACH, dose: 18, ratio: 15, grind: 57,
        note: "Sweet and round.", tags: ["Weekend"],
        pours: [[54, 91, 40, 2, 1], [72, 90, 20, 1, 0], [72, 90, 20, 1, 0], [72, 88, 0, 0, 0]]},
    {name: "Sidama over ice", roaster: "Slow Tide", accent: ICE, dose: 20, ratio: 10, grind: 48,
        note: "Brew onto 120 g of ice.", tags: ["Iced"],
        pours: [[50, 95, 35, 2, 1], [80, 95, 15, 1, 0], [70, 94, 0, 1, 0]]},
    {name: "Evening Decaf", roaster: "Harbour & Pine", accent: ROSE, dose: 15, ratio: 16, grind: 52,
        note: "", tags: ["Evening"],
        pours: [[45, 90, 30, 1, 1], [100, 89, 20, 1, 0], [95, 88, 0, 0, 0]]},
    {name: "House Filter", roaster: "", accent: SAGE, dose: 30, ratio: 16, grind: 64,
        note: "Two mugs.", tags: ["Weekend"],
        pours: [[90, 94, 45, 2, 1], [130, 93, 25, 1, 0], [130, 93, 25, 1, 0], [130, 92, 0, 0, 0]]},
    {name: "Cajamarca Washed", roaster: "Slow Tide", accent: PEACH, dose: 15, ratio: 16, grind: 54,
        note: "", tags: [],
        pours: [[45, 93, 30, 2, 1], [65, 92, 18, 1, 0], [65, 92, 18, 1, 0], [65, 91, 0, 0, 0]]}
];

const DETAILS = {
    "Guji Uraga":         {country: "Ethiopia", region: "Guji", processing: "Washed", variety: "Heirloom", roast: "Light", elevation: 2150, flavours: ["Jasmine", "White peach", "Lime"]},
    "Nyeri Hilltop AA":   {country: "Kenya", region: "Nyeri", processing: "Washed", variety: "SL28", roast: "Light", elevation: 1800, flavours: ["Blackcurrant", "Tomato leaf"]},
    "Huila Pink Bourbon": {country: "Colombia", region: "Huila", processing: "Washed", variety: "Pink Bourbon", roast: "Light", elevation: 1750, flavours: ["Mandarin", "Honey"]},
    "Nyungwe Honey":      {country: "Rwanda", region: "Nyamasheke", processing: "Honey", variety: "Red Bourbon", roast: "Light", elevation: 1900, flavours: ["Red apple", "Caramel"]}
};

export const recipes = LIBRARY.map((entry, index) => {
    const recipe = new Recipe();
    recipe.uuid = `demo-${index}`;
    recipe.name = entry.name;
    recipe.description = entry.note;
    recipe.accent = entry.accent;
    recipe.accentIndex = accents.coffee.indexOf(entry.accent);
    recipe.cupType = CUP_TYPE.OMNI;
    recipe.dosage = entry.dose;
    recipe.ratio = entry.ratio;
    recipe.grinder = true;
    recipe.grindSize = entry.grind;
    recipe.grindRPM = 90;
    recipe.favourite = entry.star === true;
    recipe.tags = entry.tags;
    recipe.createdAt = NOW - (index + 2) * 9 * DAY;
    if (entry.bypass !== undefined) {
        recipe.bypassEnabled = true;
        recipe.bypassVolume = entry.bypass;
    }
    if (DETAILS[entry.name] !== undefined) {
        recipe.source = "import";
        recipe.xbloomName = entry.name;
        recipe.coffee = {name: entry.name, roaster: entry.roaster, ...DETAILS[entry.name]};
    }
    recipe.pours = entry.pours.map(([volume, temperature, rest, pattern, agitation], stage) =>
        new Pour(stage + 1, volume, temperature, 32, agitation, pattern, rest));
    return recipe;
});

const STEP = 0.5;

/**
 * A trace that follows the recipe the way a real one does: each pour ramps up
 * and tails off, and the cup fills late and then drips.
 *
 * `slower` stretches the drip, which is what a finer grind does.
 */
export function samplesFor(recipe, until = Infinity, slower = 1) {
    const samples = [];
    const held = recipe.dosage * 2.1;
    let water = 0;
    let time = 0;
    let cup = 0;
    const add = (pour) => {
        const drip = Math.max(0, water - held - cup) * 0.05 / slower;
        cup += drip * (1 + 0.12 * Math.sin(time * 0.9));
        samples.push({at: time * 1000, water, cup, pour});
        time += STEP;
    };
    recipe.pours.forEach((pour, stage) => {
        const from = water;
        const target = water + pour.volume;
        while (water < target - 0.01 && time < until) {
            const done = (water - from) / pour.volume;
            const ease = Math.min(1, 0.35 + done * 6, 0.3 + (1 - done) * 7);
            water = Math.min(target, water + 3.2 * STEP * ease);
            add(stage + 1);
        }
        for (let rest = 0; rest < pour.pauseTime / STEP && time < until; rest++) add(stage + 1);
    });
    const last = recipe.pours.length;
    for (let rest = 0; rest < 75 * slower && time < until; rest++) add(last);
    return samples;
}

/** [recipe, days ago, hour, minute, stars, grind, note] */
const LOG = [
    [0, 0, 7, 48, 5, 53, "Sweeter than yesterday. Keep this one."],
    [0, 1, 7, 52, 4, 55, "A little thin."],
    [1, 1, 13, 20, 4, 50, ""],
    [3, 2, 8, 5, 5, 55, ""],
    [6, 2, 20, 31, 4, 52, ""],
    [4, 3, 9, 40, 4, 57, ""],
    [0, 4, 7, 45, 3, 57, "Too coarse."],
    [2, 5, 10, 16, 5, 54, "Seventeen pours. Worth it."],
    [1, 6, 8, 2, 5, 49, ""],
    [5, 7, 15, 10, 4, 48, ""],
    [3, 8, 7, 58, 4, 56, ""],
    [7, 9, 10, 30, 4, 64, ""],
    [0, 10, 7, 50, 3, 58, ""],
    [8, 11, 8, 12, 4, 54, ""],
    [1, 13, 13, 5, 4, 51, ""],
    [4, 14, 9, 25, 5, 57, ""]
];

const slownessOf = (recipe, grind) => 1 + (recipe.grindSize - grind) * 0.06;

const traces = new Map();
export function traceOf(id) {
    const [recipe, , , , , grind] = LOG[Number(id.replace("brew-", ""))];
    if (!traces.has(id)) {
        traces.set(id, samplesFor(recipes[recipe], Infinity, slownessOf(recipes[recipe], grind)));
    }
    return traces.get(id);
}

export const brews = LOG.map(([which, daysAgo, hour, minute, rating, grind, note], index) => {
    const recipe = recipes[which];
    const day = new Date(NOW - daysAgo * DAY);
    day.setHours(hour, minute, 0, 0);
    const startedAt = day.getTime();
    const last = traceOf(`brew-${index}`).at(-1);
    return {
        id: `brew-${index}`, recipeUuid: recipe.uuid, recipeName: recipe.name,
        accent: recipe.accent, startedAt, pouringAt: startedAt + 15_000,
        endedAt: startedAt + 15_000 + last.at,
        outcome: "done", failure: null, pours: recipe.pours.length,
        waterTotal: last.water, cupTotal: last.cup,
        heldSeconds: 0, hasStream: true, rating, note,
        dose: recipe.dosage, ratio: recipe.ratio, grindSize: grind,
        grinderUsed: true, watched: true, beverageKind: "coffee",
        plan: planFromPours(recipe.pours), stageWater: recipe.pours.map((pour) => pour.volume)
    };
});

export function evidence() {
    return Object.fromEntries(recipes.map((recipe, index) => {
        const mine = brews.filter((brew) => brew.recipeUuid === recipe.uuid);
        // A library somebody has used for months, not one that began last week.
        const times = mine.length + [14, 9, 2, 6, 5, 3, 7, 11, 1][index];
        return [recipe.uuid, {
            avgRating: mine.reduce((sum, brew) => sum + brew.rating, 0) / mine.length,
            brews: times, lastBrewedAt: mine[0].startedAt
        }];
    }));
}
