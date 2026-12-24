/**
 * Text that was never on a picture, laid out as if it had been.
 *
 * Everything that reads a recipe works on lines with a box each. Copied text
 * and web pages have only an order, so each line gets a row to itself, and a
 * table's cells are set side by side.
 */

import type {TextLine} from "./textLines";

/** Parts one cell of a line from the next. */
export const CELL = "\t";

export function linesFromText(text: string): TextLine[] {
    const rows = text.split(/\r\n|[\r\n\u2028\u2029]/)
        .map((row) => row
            .replace(/^\s*\||\|\s*$/g, "")
            .split(/\t|\s\|\s|\s{4,}/)
            .map((cell) => cell.replace(/[*_`#]{2,}|^\s*#\s+/g, "").trim()))
        // The rule under a Markdown table's header, and lines with nothing on them.
        .filter((cells) => cells.some((cell) => /[\p{L}\d]/u.test(cell)));
    return rows.flatMap((cells, index) => cells.flatMap((cell, column) => cell === "" ? [] : [{
        text: cell,
        x: 0.05 + column * (0.9 / cells.length),
        y: index / rows.length,
        width: 0.7 / cells.length,
        height: 0.6 / rows.length
    }]));
}
