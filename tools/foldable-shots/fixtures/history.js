import {useState} from "react";

import {brews, recipes, samplesFor, NOW} from "./data";
import {quiet} from "./quiet";

const samples = (id) => {
    const brew = brews.find((entry) => entry.id === id);
    return brew?.hasStream
        ? samplesFor(recipes.find((recipe) => recipe.uuid === brew.recipeUuid)) : [];
};
const summary = {
    times: 6, lastAt: NOW, avgRating: 4.2, rated: 4, timed: 5, meanBrewSeconds: 200,
    measured: 4, meanCupMl: 210, abandoned: 0, lastDial: 53
};
const profile = {rows: [], untagged: {brews: 0, rated: 0, avgRating: 0}, counted: 0};

const database = quiet({
    all:       () => brews,
    samples,
    get:       (id) => brews.find((brew) => brew.id === id) ?? null,
    brewsFor:  (uuid) => brews.filter((brew) => brew.recipeUuid === uuid),
    judge:     (id, verdict) => Object.assign(brews.find((brew) => brew.id === id), verdict),
    summaryFor: () => summary, beanProfileFor: () => profile, beanVocabulary: () => []
});

export const sharedBrewDatabase = () => database;
export const sweepOnLaunch = () => {};
export const useRecipeRating = () => ({summary, rate: () => {}});
export const useBeanProfile = () => ({profile, refresh: () => {}});

export function useBrewJudgement(resolveId, initial, store = database) {
    const [judgement, setJudgement] = useState(initial);
    const write = (part) => {
        setJudgement((was) => ({...was, ...part}));
        store.judge(resolveId(), part);
    };
    return {...judgement, rate: (rating) => write({rating}), annotate: (note) => write({note})};
}

export function useBrewHistory() {
    const [list, setList] = useState(brews);
    return {
        brews:   list,
        open:    (id) => {
            const record = database.get(id);
            return record === null ? null : {record, samples: samples(id)};
        },
        remove:  (id) => setList((was) => was.filter((brew) => brew.id !== id)),
        clear:   () => setList([]),
        refresh: () => setList([...brews])
    };
}

export default useBrewHistory;
