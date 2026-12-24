#!/usr/bin/env node
/**
 * Photographs the demo-data build at every device's exact size.
 *
 *   node capture/shoot.mjs [--app /tmp/xbrw-store/app] [--only home,brew] [--device ipad,duo]
 *
 * Writes `public/screenshots/<device>/<view>.png`. Never writes to
 * `public/screenshots/en`, which holds captures from a real phone.
 */
import {createReadStream, existsSync, mkdirSync, readFileSync, statSync} from "node:fs";
import {createServer} from "node:http";
import {dirname, extname, join, normalize, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";

import {DEVICES, VIEWS} from "./views.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const option = (name) => {
    const at = process.argv.indexOf(`--${name}`);
    return at < 0 ? undefined : process.argv[at + 1];
};
const app = resolve(option("app") ?? "/tmp/xbrw-store/app");
const out = resolve(option("out") ?? join(HERE, "../public/screenshots"));
const only = option("only")?.split(",");
const devices = option("device")?.split(",") ?? Object.keys(DEVICES);
if (!existsSync(join(app, "index.html"))) throw new Error(`No build in ${app}. Run capture/build.mjs first.`);

const TYPES = {".js": "text/javascript", ".html": "text/html", ".ttf": "font/ttf",
    ".png": "image/png", ".woff2": "font/woff2"};
const server = createServer((request, response) => {
    const asked = join(app, normalize(decodeURIComponent(new URL(request.url, "http://local").pathname)));
    const file = asked.startsWith(app) && existsSync(asked) && statSync(asked).isFile()
        ? asked : join(app, "index.html");
    response.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
    createReadStream(file).pipe(response);
});
await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
const origin = `http://127.0.0.1:${server.address().port}`;

/** A plain bag for each invented coffee, so a list of them does not look empty. */
const BAGS = [["#E9E2D3", "#C8553D"], ["#2F4858", "#F6AE2D"], ["#F0A0AB", "#7A1F3D"], ["#33658A", "#F2F4F3"],
    ["#F2C14E", "#2D3047"], ["#6D597A", "#FFD6BA"], ["#1B4332", "#D8F3DC"], ["#D9D9D9", "#1D1D1D"],
    ["#BC4749", "#F2E8CF"], ["#3D348B", "#F7B801"]];
function bag(index) {
    const [paper, ink] = BAGS[index % BAGS.length];
    const mark = [
        `<circle cx="150" cy="150" r="42" fill="${ink}"/>`,
        `<path d="M95 185 L130 120 L160 160 L205 105" stroke="${ink}" stroke-width="12" fill="none"/>`,
        `<rect x="105" y="110" width="90" height="16" fill="${ink}"/><rect x="105" y="142" width="60" height="16" fill="${ink}"/><rect x="105" y="174" width="76" height="16" fill="${ink}"/>`
    ][index % 3];
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><rect width="300" height="300" fill="#EDEBE7"/>
<path d="M70 40 H230 L238 268 H62 Z" fill="${paper}"/><path d="M70 40 H230 L231 62 H69 Z" fill="rgba(0,0,0,.16)"/>${mark}
<rect x="105" y="222" width="90" height="7" fill="${ink}" opacity=".6"/><rect x="105" y="236" width="56" height="7" fill="${ink}" opacity=".6"/></svg>`;
}

const ICONS = `<svg width="19" height="12" viewBox="0 0 19 12"><g fill="#fff"><rect y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" width="3" height="12" rx="1"/></g></svg>
<svg width="17" height="12" viewBox="0 0 17 12"><g fill="none" stroke="#fff" stroke-width="2"><path d="M1 4.4a11 11 0 0 1 15 0"/><path d="M3.6 7.2a7 7 0 0 1 9.8 0"/></g><path d="M8.5 11.8 6.2 9.4a3.3 3.3 0 0 1 4.6 0z" fill="#fff"/></svg>
<svg width="27" height="13" viewBox="0 0 27 13"><rect x=".5" y=".5" width="23" height="12" rx="3.8" fill="none" stroke="#fff" opacity=".45"/><rect x="2" y="2" width="20" height="9" rx="2.4" fill="#fff"/><path d="M25 4.4v4.2c.9-.3 1.4-1.1 1.4-2.1S25.900 4.700 25 4.400z" fill="#fff" opacity=".5"/></svg>`;

/** Runs in the page, before the app does. */
function prepare({css, bar, icons, changes}) {
    globalThis.__shot = changes;
    document.addEventListener("DOMContentLoaded", () => {
        const style = document.createElement("style");
        style.textContent = css;
        document.head.append(style);
        if (bar === undefined) return;
        const row = document.createElement("div");
        const [side, height] = bar === "phone" ? ["30px 0 44px", 54] : ["22px", 28];
        row.style.cssText = `position:fixed;inset:0 0 auto;height:${height}px;padding:${bar === "phone" ? "6px" : 0} ${side};`
            + "box-sizing:border-box;display:flex;justify-content:space-between;align-items:center;z-index:99999;"
            + `pointer-events:none;color:#fff;font:600 ${bar === "phone" ? 17 : 13}px Shot`;
        row.innerHTML = `<span>9:41${bar === "tablet" ? "&ensp;Sun 20 Dec" : ""}</span><span style="display:flex;gap:6px;align-items:center">${icons}</span>`;
        document.body.append(row);
    });
}

const control = (page, step) => step.id !== undefined ? page.getByTestId(step.id)
    : step.text !== undefined ? page.getByText(step.text, {exact: true})
    : page.locator(`[aria-label^="${step.tap}"]`);

async function shoot(browser, name, view) {
    const device = DEVICES[name];
    const context = await browser.newContext({
        viewport: {width: device.width, height: device.height}, deviceScaleFactor: device.scale,
        colorScheme: "dark", hasTouch: true, reducedMotion: "no-preference"
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message.slice(0, 200)));
    // One moment for every picture, so dates agree across the whole set.
    await page.clock.install({time: new Date(2026, 11, 20, 9, 41)});
    await page.route("https://pictures.invalid/bag-*", (route) => route.fulfill({
        contentType: "image/svg+xml", body: bag(Number(/bag-(\d+)/.exec(route.request().url())[1]))
    }));
    const devtools = await context.newCDPSession(page);
    await devtools.send("Emulation.setSafeAreaInsetsOverride",
        {insets: {top: device.top, bottom: device.bottom}});
    const font = device.font ?? "inter";
    await page.addInitScript(prepare, {
        css: `@font-face{font-family:Shot;src:url(/fonts/${font}.woff2) format("woff2");font-weight:100 900}`
            + ":where(*){font-family:Shot}input{field-sizing:content}button{text-align:left}"
            + "*{caret-color:transparent!important;scrollbar-width:none}",
        bar: device.bar, icons: ICONS, changes: {...view.with, noCards: device.noCards === true}
    });
    try {
        await page.goto(`${origin}/${view.url}`);
        await page.waitForTimeout(2200);
        for (const step of view.steps ?? []) {
            if (step.on !== undefined && !step.on.includes(name)) continue;
            if (step.type !== undefined) {
                const field = page.getByTestId(step.into);
                await field.fill(step.type);
                // As it was pasted: from the top, with no focus ring.
                await field.evaluate((element) => { element.blur(); element.scrollTop = 0; });
            }
            else await control(page, step).first().click({timeout: 4000, force: true});
            await page.waitForTimeout(900);
        }
        await page.evaluate(() => document.fonts.ready);
        mkdirSync(join(out, name), {recursive: true});
        await page.screenshot({path: join(out, name, `${view.id}.png`)});
    } catch (error) {
        errors.push(error.message.slice(0, 200));
    }
    await context.close();
    return errors;
}

const jobs = devices.flatMap((name) => VIEWS
    .filter(({id, on}) => (only === undefined || only.includes(id)) && (on === undefined || on.includes(name)))
    .map((view) => ({name, view})));
const browser = await chromium.launch(process.env.CHROME_PATH
    ? {executablePath: process.env.CHROME_PATH} : {channel: "chrome"});
let failures = 0;
await Promise.all(Array.from({length: 4}, async () => {
    for (let job; (job = jobs.shift()) !== undefined;) {
        const errors = await shoot(browser, job.name, job.view);
        if (errors.length > 0) failures++;
        console.log(errors.length > 0 ? "FAIL" : "ok  ", `${job.name}/${job.view.id}`, [...new Set(errors)].join(" | "));
    }
}));
await browser.close();
server.close();
console.log(`From build ${readFileSync(join(app, "commit.txt"), "utf8").slice(0, 8)}, ${failures} failures`);
process.exitCode = failures > 0 ? 1 : 0;
