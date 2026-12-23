/**
 * Text as a phone's text recognition hands it over, put back in reading order.
 *
 * Recognition returns fragments with a box each, not sentences: a table comes
 * back as loose cells and a label can arrive apart from its value. Everything
 * after this file reads rows, so the layout is only worked out here.
 *
 * Pure, and free of React and native code, so it is tested as arithmetic.
 */

/** One recognised fragment. The box is in fractions of the picture, from its top left. */
export type TextLine = {
    text: string;
    x: number;
    y: number;
    width: number;
    height: number;
};

export type TextCell = TextLine & {
    /** `text` in lower case, with the usual misreadings of digits put right. */
    clean: string;
};

export type TextRow = {
    cells: TextCell[];
    /** Every cell's clean text, left to right. */
    clean: string;
};

/** How far apart two centres may be, in line heights, and still be one row. */
const ROW_TOLERANCE = 0.6;

/**
 * Lower case, one spelling per symbol, and digits that were read as letters.
 *
 * Letters become digits only when they touch one, so "9O°C" is mended and
 * "Oolong" is left alone.
 */
export function cleanText(text: string): string {
    return text
        .replace(/[‐‑‒–—−]/g, "-")
        .replace(/[×✕]/g, "x")
        .replace(/[º˚]/g, "°")
        .replace(/[：]/g, ":")
        .replace(/[’′]/g, "'")
        .replace(/[“”″]/g, "\"")
        .replace(/(\d)[Oo](?=\d|\s*(?:°|g\b|ml\b|s\b))/g, "$10")
        .replace(/\b[Oo](?=[:.]\d)/g, "0")
        .replace(/\b[lI|](?=\d)/g, "1")
        .replace(/(\d)[lI|](?=\d|\s*(?:°|g\b|ml\b))/g, "$11")
        // A decimal comma, but never the comma of "1,000".
        .replace(/(\d),(\d{1,2})(?!\d)/g, "$1.$2")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
}

function centre(line: TextLine): number {
    return line.y + line.height / 2;
}

export function toRows(lines: readonly TextLine[]): TextRow[] {
    const cells: TextCell[] = lines
        .map((line) => ({...line, clean: cleanText(line.text)}))
        .filter((cell) => cell.clean !== "")
        .sort((a, b) => centre(a) - centre(b));

    const groups: TextCell[][] = [];
    for (const cell of cells) {
        const group = groups[groups.length - 1];
        const last = group?.[group.length - 1];
        const near = last !== undefined
            && Math.abs(centre(cell) - centre(last))
                < ROW_TOLERANCE * Math.min(cell.height, last.height);
        // Two fragments that overlap sideways are stacked, not side by side,
        // however tightly the lines are set.
        const beside = group?.every((other) =>
            cell.x >= other.x + other.width * 0.9 || other.x >= cell.x + cell.width * 0.9);
        if (near && beside) group.push(cell);
        else groups.push([cell]);
    }

    return groups.map((group) => {
        const ordered = [...group].sort((a, b) => a.x - b.x);
        return {cells: ordered, clean: ordered.map((cell) => cell.clean).join(" ")};
    });
}

function overlapsSideways(a: TextLine, b: TextLine): boolean {
    return a.x < b.x + b.width && b.x < a.x + a.width;
}

/**
 * The text belonging to a label that stands in a cell of its own.
 *
 * Beside it first, then under it, then over it: an app draws "15 g" above
 * "DOSE" about as often as below. Callers check that what comes back has the
 * unit they want, so each candidate is offered rather than the nearest alone.
 */
export function valuesNear(rows: readonly TextRow[], label: RegExp): string[] {
    const found: string[] = [];
    rows.forEach((row, index) => {
        row.cells.forEach((cell, at) => {
            if (!label.test(cell.clean) || /\d/.test(cell.clean)) return;
            const beside = row.cells[at + 1];
            if (beside !== undefined && /\d/.test(beside.clean)) found.push(beside.clean);
            for (const neighbour of [rows[index + 1], rows[index - 1]]) {
                for (const other of neighbour?.cells ?? []) {
                    if (overlapsSideways(cell, other) && /^\D{0,3}\d/.test(other.clean)) {
                        found.push(other.clean);
                    }
                }
            }
        });
    });
    return found;
}
