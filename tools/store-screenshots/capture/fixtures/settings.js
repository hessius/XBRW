import {useSyncExternalStore} from "react";

import {DRAWER_ACTION_SIGNATURE} from "@/library/drawerHint";
import {Settings} from "@/library/Settings";

import {NOW} from "./data";

const share = (id) => `https://pictures.invalid/recipe?id=${id}`;
const HOUR = 3_600_000;

/** [name, country, region, process, variety, notes, roast, on sale, bag drawn] */
const COFFEES = [
    ["Aricha Lot 12", "Ethiopia", "Yirgacheffe", "Washed", "Heirloom", ["Bergamot", "Apricot"], "Light", true, 0],
    ["Volcán Azul", "Costa Rica", "West Valley", "Honey", "Caturra", ["Honey", "Orange"], "Medium light", true, 4],
    ["Alto del Sol", "Peru", "Cajamarca", "Washed", "Typica", ["Lemon", "Panela"], "Light", true, 8],
    ["Guji Uraga", "Ethiopia", "Guji", "Washed", "Heirloom", ["Jasmine", "White peach"], "Light", false, 2],
    ["Huila Pink Bourbon", "Colombia", "Huila", "Washed", "Pink Bourbon", ["Mandarin", "Honey"], "Light", true, 1],
    ["Kiambu Peaberry", "Kenya", "Kiambu", "Washed", "SL34", ["Grapefruit", "Blackberry"], "Light", true, 6],
    ["Shantawene", "Ethiopia", "Sidama", "Natural", "74158", ["Blueberry", "Rose"], "Light", true, 5]
];

const feedOf = (roaster, coffees) => JSON.stringify({
    version: 1, roaster: {name: roaster, url: "https://pictures.invalid"},
    coffees: coffees.map(([name, country, region, processing, variety, flavours, level, available, bag], index) => ({
        id: `${roaster}-${index}`, name, available,
        image: `https://pictures.invalid/bag-${bag}.svg`,
        recipes: [{size: "15g", share: share(`${index}a`)}, {size: "18g", share: share(`${index}b`)}],
        roast: {level, rest_days: 14, peak_day: 30},
        bag_sizes_g: [250, 1000],
        bean: {roaster, country, region, processing, variety, flavours}
    }))
});

const ROASTERS = [
    ["Northlight", COFFEES], ["Slow Tide", COFFEES.slice(2, 6)], ["Harbour & Pine", COFFEES.slice(1, 4)]
].map(([roaster, coffees], index) => ({roaster, coffees, feed: `https://pictures.invalid/feed-${index}`}));

const saved = (id, label, model, colour, theme) => ({
    id, label, model, modelString: "", advertisedName: "", serial: "", colour,
    ...(theme === undefined ? {} : {theme})
});

const base = {
    machineDeviceId: "DEMO", machineName: "xBloom", firstBrewDone: true,
    // The tray demonstration slides the first cards sideways. Not in a picture.
    drawerHintSignature: DRAWER_ACTION_SIGNATURE, drawerHintLastSeenAt: Date.now(),
    drawerHintManualOpens: 99, drawerHintShownCount: 99, drawerHintLastShownAt: Date.now(),
    myShelves: JSON.stringify(["tag:morning", "tag:on the bar"]),
    roasterSubscriptions: JSON.stringify(ROASTERS.map(({roaster, feed}) => ({
        feed, roaster, lastSync: NOW - HOUR, lastAttempt: Date.now(), paused: false
    }))),
    roasterAlerts: JSON.stringify({[ROASTERS[0].feed]: {
        seen: COFFEES.slice(1).map((_, index) => `Northlight-${index + 1}`),
        fresh: ["Northlight-0"], shown: [], watch: [], back: ["Northlight-2"]
    }}),
    roasterCatalogue: JSON.stringify(Object.fromEntries(ROASTERS.map(({roaster, coffees, feed}) =>
        [feed, {body: feedOf(roaster, coffees), fetchedAt: NOW - HOUR}]))),
    savedMachines: JSON.stringify([saved("DEMO", "Home", "studio", 0)])
};

/** What one picture needs changed. `shoot.mjs` puts it on the page before the app starts. */
const {twoMachines, noCards: _, ...changes} = globalThis.__shot ?? {};
if (twoMachines) {
    changes.savedMachines = JSON.stringify([
        saved("DEMO", "Home", "studio", 0, "magenta"), saved("DEMO-2", "Work", "studio", 1, "blue")
    ]);
}

const values = new Map(Object.entries({...base, ...changes})
    .map(([key, value]) => [key, JSON.stringify(value)]));

const shared = new Settings({
    read:  (key) => values.get(key) ?? null,
    write: (key, value) => { values.set(key, value); }
});

export const sharedSettings = () => shared;

export function useSetting(key, settings = shared) {
    const value = useSyncExternalStore(settings.subscribe, () => settings.get(key));
    return [value, (next) => settings.set(key, next)];
}

export default useSetting;
