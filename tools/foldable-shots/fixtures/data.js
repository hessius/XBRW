import {accents} from "@/constants/colors";
import Pour from "@/library/Pour";
import Recipe from "@/library/Recipe";
import {planFromPours} from "@/library/brew/BrewRecord";

const DAY = 86_400_000;
const COLOURS = Object.values(accents).flat();
/** Fixed, so two runs draw the same words. */
export const NOW = new Date(2026, 11, 20, 8, 30).getTime();

const LIBRARY = [
    ["Ethiopia Guji", 5, "Bright and floral. Good with a cooler last pour."],
    ["Kenya Nyeri AA", 4, ""],
    ["Decaf Colombia Huila", 3, "For the evening."],
    ["Rwanda Anaerobic Honey", 6, ""],
    ["Sidamo Iced", 4, ""],
    ["House blend", 2, ""],
    ["Long nine stage competition recipe", 9, ""],
    ["Peru Cajamarca", 4, ""]
];

export const recipes = LIBRARY.map(([name, stages, note], index) => {
    const recipe = new Recipe();
    recipe.uuid = `demo-${index}`;
    recipe.name = name;
    recipe.description = note;
    recipe.accent = COLOURS[index % COLOURS.length];
    recipe.dosage = 15 + index % 4;
    recipe.ratio = 16;
    recipe.grinder = true;
    recipe.grindSize = 52 + index;
    recipe.grindRPM = 90;
    recipe.favourite = index % 3 === 0;
    const rest = recipe.dosage * recipe.ratio - 45;
    const each = Math.floor(rest / (stages - 1));
    recipe.pours = Array.from({length: stages}, (_, stage) => new Pour(
        stage + 1,
        stage === 0 ? 45 + rest - each * (stages - 1) : each,
        93 - stage, 32, stage === 0 ? 1 : 0, stage % 3,
        stage < stages - 1 ? Math.max(6, 20 - stage * 2) : 0
    ));
    return recipe;
});

// One recipe with everything a recipe can say about itself, one with a little.
Object.assign(recipes[0], {
    source: "import", sharedBy: "Demo Roastery", recipeUrl: "https://example.com/guji",
    xbloomName: "Guji Uraga", tags: ["Filter", "Morning", "Light roast"],
    createdAt: NOW - 40 * DAY,
    coffee: {
        name: "Guji Uraga", roaster: "Demo Roastery", country: "Ethiopia", region: "Guji",
        processing: "Washed", variety: "Heirloom", roast: "Light", elevation: 2100,
        flavours: ["Jasmine", "Peach"]
    }
});
recipes[2].tags = ["Decaf"];

/** A trace that follows the recipe: each pour, then its rest. */
export function samplesFor(recipe, until = Infinity) {
    const samples = [];
    let water = 0;
    let time = 0;
    let cup = 0;
    const add = (pour) => {
        cup += Math.max(0, water - 28 - cup) * 0.06;
        samples.push({at: time * 1000, water, cup, pour});
        time += 0.5;
    };
    for (const [stage, pour] of recipe.pours.entries()) {
        const target = water + pour.volume;
        while (water < target && time < until) {
            water = Math.min(target, water + 1.6);
            add(stage + 1);
        }
        for (let rest = 0; rest < pour.pauseTime * 2 && time < until; rest++) add(stage + 1);
    }
    for (let rest = 0; rest < 70 && time < until; rest++) add(recipe.pours.length);
    return samples;
}

export const brews = Array.from({length: 14}, (_, index) => {
    const recipe = recipes[index % 3];
    const samples = samplesFor(recipe);
    const startedAt = NOW - index * 1.3 * DAY;
    const last = samples.at(-1);
    return {
        id: `brew-${index}`, recipeUuid: recipe.uuid, recipeName: recipe.name,
        accent: recipe.accent, startedAt, pouringAt: startedAt + 15_000,
        endedAt: startedAt + 15_000 + last.at,
        outcome: index === 4 ? "cancelled" : index === 6 ? "endedOnMachine" : "done",
        failure: null, pours: recipe.pours.length,
        waterTotal: last.water, cupTotal: last.cup - index % 4,
        heldSeconds: 0, hasStream: index < 9 && index !== 3,
        rating: [4, 0, 5, 3, 0, 2][index % 6],
        note: index === 0 ? "Sweeter than last time." : "",
        dose: recipe.dosage, ratio: recipe.ratio, grindSize: recipe.grindSize,
        grinderUsed: true, dialAfter: index % 2 === 1 ? recipe.grindSize : undefined,
        watched: index !== 9, beverageKind: "coffee",
        plan: planFromPours(recipe.pours), stageWater: recipe.pours.map((pour) => pour.volume)
    };
});

export function evidence() {
    return Object.fromEntries(recipes.slice(0, 3).map((recipe, index) => [
        recipe.uuid, {avgRating: 4.3 - index * 0.4, brews: 12 - index * 3, lastBrewedAt: NOW - index * DAY}
    ]));
}
