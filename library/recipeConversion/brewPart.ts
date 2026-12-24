/**
 * The part of a long text that is about brewing.
 *
 * A roaster's page has a shop around its recipe: bag weights, prices, and other
 * coffees. Read whole, a 250 g bag is a pour. So the rows are scored, and the
 * one stretch that is most about brewing is kept.
 */

import type {TextRow} from "./textLines";

/** Short enough to have been chosen by hand, so all of it counts. */
const READ_WHOLE = 30;

const MEASURE = /\d\s*(?:g|gr|grams?|ml|°|sec\w*|s|min\w*)(?![a-z])|\b\d{1,2}:\d{2}\b/;
const BREWING = /\b(?:bloom\w*|pour\w*|steep\w*|dose|ratio|grind|brew\w*|water|temp\w*|recipe|swirl|stir)\b/;
const SHOP = /[$€£]\s?\d|\d\s?(?:kr|sek|eur|usd|nok|dkk|gbp)\b|\b(?:add to|cart|checkout|shipping|sold out|in stock|subscri\w+|reviews?|newsletter|quantity|cookies?|you may also)\b/;

function score({clean}: TextRow): number {
    return (MEASURE.test(clean) ? 2 : 0) + (BREWING.test(clean) ? 2 : 0) - (SHOP.test(clean) ? 4 : 0) - 1;
}

export function brewPart(rows: readonly TextRow[]): TextRow[] {
    if (rows.length <= READ_WHOLE) return [...rows];
    let best = {from: 0, to: 0, total: 0};
    let from = 0;
    let total = 0;
    rows.forEach((row, index) => {
        if (total <= 0) { from = index; total = 0; }
        total += score(row);
        if (total > best.total) best = {from, to: index + 1, total};
    });
    return best.total === 0 ? [...rows] : rows.slice(Math.max(0, best.from - 1), best.to);
}
