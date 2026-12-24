/**
 * A web page as lines of text, and the request that fetches it.
 *
 * No browser and no parser library: only the words and where a line breaks are
 * wanted, and a page is untrusted, so nothing in it is ever run or loaded.
 */

import {CELL} from "./plainText";

/** Left out whole: never shown as text, or never about the recipe. */
const SKIPPED = new Set(["head", "script", "style", "noscript", "template", "svg", "nav", "footer", "select"]);
const CELLS = new Set(["td", "th"]);
/** Tags that change how a word looks and not where it stands. */
const INLINE = new Set(["b", "strong", "i", "em", "u", "a", "sup", "sub", "small", "mark", "font", "wbr"]);
/** Set apart on most pages by styling alone: "Dose" and "15 g" in a span each. */
const SPACED = new Set(["span", "label", "img", "input", "time", "data", "abbr", "code"]);

const ENTITIES: Record<string, string> = {
    amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", deg: "°", times: "×",
    ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…",
    bull: "•", middot: "·", frac12: ".5", frac14: ".25", frac34: ".75", micro: "µ",
    prime: "′", Prime: "″", rarr: "→", thinsp: " ", ensp: " ", emsp: " "
};

export function decodeEntities(text: string): string {
    return text.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|([a-z]\w{1,7}));/gi,
        (whole, hex?: string, decimal?: string, name?: string) => {
            if (name !== undefined) return ENTITIES[name] ?? ENTITIES[name.toLowerCase()] ?? whole;
            const code = hex !== undefined ? parseInt(hex, 16) : Number(decimal);
            return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
        });
}

/** Where the element opened just before `from` ends, or -1 when it is never closed. */
function endOf(lower: string, name: string, from: number): number {
    const tag = new RegExp(`<(/?)${name}\\b`, "g");
    tag.lastIndex = from;
    let depth = 1;
    // A script's own text may hold "<script" in a string. Its first end tag ends it.
    const nests = name !== "script" && name !== "style";
    for (let match = tag.exec(lower); match !== null; match = tag.exec(lower)) {
        if (match[1] === "/") depth--;
        else if (nests) depth++;
        if (depth === 0) {
            const close = lower.indexOf(">", match.index);
            return close === -1 ? lower.length : close + 1;
        }
    }
    return -1;
}

export type PageText = {title: string; text: string};

export function textOfPage(html: string): PageText {
    const lower = html.toLowerCase();
    let text = "";
    let at = 0;
    let cell = 0;
    while (at < html.length) {
        const open = html.indexOf("<", at);
        const words = open === -1 ? html.slice(at) : html.slice(at, open);
        text += words.replace(/\s+/g, " ");
        if (open === -1) break;
        if (html.startsWith("<!--", open)) {
            const end = html.indexOf("-->", open + 4);
            at = end === -1 ? html.length : end + 3;
            continue;
        }
        const tag = /^<(\/?)([a-z][\w-]*)/.exec(lower.slice(open, open + 40));
        if (tag === null) {
            // "<" in running text, or a doctype.
            const end = html[open + 1] === "!" ? html.indexOf(">", open) : -1;
            if (end === -1) text += "<";
            at = end === -1 ? open + 1 : end + 1;
            continue;
        }
        const [, closing, name] = tag;
        const end = html.indexOf(">", open);
        at = end === -1 ? html.length : end + 1;
        if (closing === "" && SKIPPED.has(name)) {
            const after = endOf(lower, name, at);
            if (after !== -1) at = after;
        } else if (CELLS.has(name)) {
            if (closing === "") { text += CELL; cell++; } else cell = Math.max(0, cell - 1);
        } else if (SPACED.has(name)) {
            text += " ";
        } else if (!INLINE.has(name)) {
            if (name === "tr" || name === "table") cell = 0;
            // A paragraph inside a table's cell does not end the row.
            text += cell > 0 ? " " : "\n";
        }
    }
    const heading = /<h1\b[^>]*>([\s\S]{0,600}?)<\/h1>/i.exec(html)?.[1]
        ?? /<title\b[^>]*>([\s\S]{0,600}?)<\/title>/i.exec(html)?.[1] ?? "";
    return {
        title: decodeEntities(heading.replace(/<[^>]*>/g, " ")).split(/\s[|–—]\s/)[0]
            .replace(/\s+/g, " ").trim(),
        text: decodeEntities(text)
    };
}

/** The address, when this is a link and nothing else. */
export function linkIn(text: string): string | undefined {
    const link = text.trim();
    if (/\s/.test(link)) return undefined;
    if (!/^(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}(?:[/?#:].*)?$/i.test(link)) return undefined;
    // Never in the clear. Pages that only answer http are rare, and iOS refuses them.
    return `https://${link.replace(/^https?:\/\//i, "")}`;
}

export class PageError extends Error {
    constructor(readonly reason: "unreachable" | "notAPage") {
        super(reason);
    }
}

const TIMEOUT_MS = 15_000;
const MOST_CHARACTERS = 6_000_000;

/** Fetches one page. No cookies are sent, and nothing the page refers to is loaded. */
export async function fetchPage(url: string): Promise<PageText> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    try {
        const response = await fetch(url, {
            credentials: "omit",
            headers: {Accept: "text/html, text/plain"},
            signal: abort.signal
        });
        if (!response.ok) throw new PageError("unreachable");
        const type = response.headers.get("content-type") ?? "text/html";
        if (!/text\/|xhtml/i.test(type)) throw new PageError("notAPage");
        const body = await response.text();
        if (body.length > MOST_CHARACTERS) throw new PageError("notAPage");
        return /text\/plain/i.test(type) ? {title: "", text: body} : textOfPage(body);
    } catch (cause) {
        throw cause instanceof PageError ? cause : new PageError("unreachable");
    } finally {
        clearTimeout(timer);
    }
}
