/**
 * Headless export.
 *
 * Drives the generator's `?only=` mode with Playwright and screenshots the page
 * at exactly the target resolution. This is the preferred path over the in-page
 * "Export all" button: no six-download click dance, deterministic output, and
 * it can run unattended.
 *
 * It also sidesteps `html-to-image` entirely. That library clones the DOM into
 * an SVG `foreignObject`, which is a re-implementation of rendering and has its
 * own failure modes around fonts and images; here the browser simply paints the
 * real page and we take the pixels.
 *
 *   bun run export                 # everything below
 *   bun run export -- 6.9          # just one iPhone size
 *   bun run export -- promo        # just the Discord/promo banner
 *   bun run export -- ipad         # a set from src/app/sets.json: ipad, duo-inner,
 *                                  # duo-outer or iphone-extra
 *   bun run export -- play         # Google Play: phone, tablet, feature graphic
 *
 * Set CHROME_PATH to use a browser other than the installed Chrome.
 */
import {copyFileSync, mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {dirname, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, "../out");
const ORIGIN = process.env.ORIGIN ?? "http://localhost:3000";

const SLIDE_IDS = ["hero", "brew", "beyond", "dial", "history", "library", "convert", "hub", "stages", "read"];
/** Drawn by the iPhone page, but exported with the spares in `iphone-extra`. */
const SPARE_IDS = ["shelves"];

const IPHONE_SIZES = [
    {label: "6.9", w: 1320, h: 2868},
    {label: "6.5", w: 1284, h: 2778},
    {label: "6.3", w: 1206, h: 2622},
    {label: "6.1", w: 1125, h: 2436}
];

const read = (file) => JSON.parse(readFileSync(resolve(HERE, "../src/app", file), "utf8"));
/** The iPad and iPhone Duo slides, and the iPhone's spare ones. */
const SETS = read("sets.json");
const PLAY = read("play.json");

const PROMO = {label: "promo", w: 1920, h: 1080};

const wanted = process.argv.slice(2).filter((a) => !a.startsWith("-"));
const wantsPromo = !wanted.length || wanted.includes(PROMO.label);
const wantsPlay = !wanted.length || wanted.includes("play");
const sizes = wanted.length ? IPHONE_SIZES.filter((s) => wanted.includes(s.label)) : IPHONE_SIZES;
const sets = Object.entries(SETS).filter(([key]) => !wanted.length || wanted.includes(key));

const known = [...IPHONE_SIZES.map((s) => s.label), PROMO.label, ...Object.keys(SETS), "play"];
const unknown = wanted.filter((name) => !known.includes(name));
if (unknown.length) {
    console.error(`No target called ${unknown.join(", ")}. Known: ${known.join(", ")}`);
    process.exit(1);
}

// Uses the Chrome already installed on the machine rather than Playwright's own
// download. The cached bundles here belong to other Playwright versions, and a
// 150 MB fetch to render six static pages is not a good trade.
const browser = await chromium.launch(process.env.CHROME_PATH
    ? {executablePath: process.env.CHROME_PATH} : {channel: "chrome"});

async function capture(page, id, size, dir, file, route = "/?") {
    await page.setViewportSize({width: size.w, height: size.h});
    await page.goto(`${ORIGIN}${route}only=${id}&w=${size.w}&h=${size.h}`, {waitUntil: "networkidle"});
    await page.waitForSelector("#shot", {timeout: 15_000});
    // Web fonts resolve after first paint; a slide captured before they land
    // silently falls back to a system face, which is the exact failure this
    // whole pipeline exists to avoid.
    await page.evaluate(() => Promise.all([
        document.fonts.ready,
        ...[...document.images].map((image) => image.decode())
    ]));
    const buf = await page.screenshot({clip: {x: 0, y: 0, width: size.w, height: size.h}});
    mkdirSync(dir, {recursive: true});
    writeFileSync(resolve(dir, file), buf);
    console.log(`${file}  ${buf.length.toLocaleString()} bytes`);
}

try {
    const page = await browser.newPage({deviceScaleFactor: 1});

    for (const size of sizes) {
        const dir = resolve(OUT, `iphone-${size.label}`);
        for (const [i, id] of SLIDE_IDS.entries()) {
            await capture(page, id, size, dir, `${String(i + 1).padStart(2, "0")}-${id}-en-${size.w}x${size.h}.png`);
        }
    }

    for (const [key, set] of sets) {
        for (const size of set.sizes) {
            for (const [i, {id}] of set.slides.entries()) {
                await capture(page, id, size, resolve(OUT, key),
                    `${String(i + 1).padStart(2, "0")}-${id}-en-${size.w}x${size.h}.png`, `/devices?set=${key}&`);
            }
            if (key === "iphone-extra") {
                for (const [i, id] of SPARE_IDS.entries()) {
                    const nth = String(set.slides.length + i + 1).padStart(2, "0");
                    await capture(page, id, size, resolve(OUT, key), `${nth}-${id}-en-${size.w}x${size.h}.png`);
                }
            }
        }
    }

    if (wantsPlay) {
        const dir = resolve(OUT, "play");
        const phone = {w: 1080, h: 1920};
        await capture(page, "feature", {w: 1024, h: 500}, dir, "feature-graphic-1024x500.png", "/play?");
        for (const [i, {id}] of PLAY.slides.entries()) {
            await capture(page, id, phone, dir, `phone-${i + 1}-${id}-1080x1920.png`, "/play?");
        }
        for (const {id} of PLAY.spare) {
            await capture(page, id, phone, resolve(dir, "spare"), `phone-${id}-1080x1920.png`, "/play?");
        }
        // Google wants these without added text, so the captures are the pictures.
        for (const [i, id] of PLAY.tablet.entries()) {
            copyFileSync(resolve(HERE, `../public/screenshots/android-tablet/${id}.png`),
                resolve(dir, `tablet-${i + 1}-${id}-2560x1440.png`));
        }
    }

    if (wantsPromo) {
        await capture(page, "promo", PROMO, resolve(OUT, "promo"), `xbrw-promo-${PROMO.w}x${PROMO.h}.png`);
    }
} finally {
    await browser.close();
}

console.log(`\nWrote to ${OUT}`);
