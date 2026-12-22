/**
 * Exports the Google Play graphics from `/play` to `out/play/`.
 *
 *   bun run dev           # in another terminal
 *   bun run export:play
 *
 * Set CHROME_PATH to use a browser other than the installed Chrome.
 */
import {mkdirSync} from "node:fs";
import {dirname, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../out/play");
const ORIGIN = process.env.ORIGIN ?? "http://localhost:3000";
const PHONE = {width: 1080, height: 1920};
const SLIDES = ["hero", "brew", "stages", "beyond", "library", "shelves", "compare", "history"];
const JOBS = [
    {id: "feature", file: "feature-graphic-1024x500.png", size: {width: 1024, height: 500}},
    ...SLIDES.map((id, i) => ({id, file: `phone-${i + 1}-${id}-1080x1920.png`, size: PHONE}))
];

mkdirSync(OUT, {recursive: true});
const executablePath = process.env.CHROME_PATH;
const browser = await chromium.launch(executablePath ? {executablePath} : {channel: "chrome"});
try {
    const page = await browser.newPage({deviceScaleFactor: 1});
    for (const {id, file, size} of JOBS) {
        await page.setViewportSize(size);
        await page.goto(`${ORIGIN}/play?only=${id}`, {waitUntil: "load"});
        await page.waitForSelector("#shot");
        await page.evaluate(() => Promise.all([
            document.fonts.ready,
            ...[...document.images].map((i) => i.decode())
        ]));
        // The page is opaque, so Chrome writes a 24-bit PNG, which Play requires.
        await page.screenshot({path: resolve(OUT, file), clip: {x: 0, y: 0, ...size}});
        console.log(file);
    }
} finally {
    await browser.close();
}
