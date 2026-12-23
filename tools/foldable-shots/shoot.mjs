#!/usr/bin/env node
/**
 * Photographs every view in every position of a booted iPhone Duo simulator.
 *
 *   node tools/foldable-shots/shoot.mjs --udid <UDID> --out <folder> [--only home,brew] [--pose open-landscape] [--fullscreen]
 *
 * Needs `duoctl` (folds, turns, taps, photographs) and `axe` (finds a control
 * by its label). Only ever talks to the simulator named by --udid.
 */
import {execFileSync} from "node:child_process";
import {existsSync, mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {setTimeout as wait} from "node:timers/promises";

import {POSES, VIEWS} from "./views.mjs";

const BUNDLE = "com.hessius.xbrwplusplus";
const option = (name) => {
    const at = process.argv.indexOf(`--${name}`);
    return at < 0 ? undefined : process.argv[at + 1];
};
const udid = option("udid");
const out = option("out");
if (udid === undefined || out === undefined) throw new Error("--udid and --out are needed");
const only = option("only")?.split(",");
const pose = option("pose");
/** With the clock and battery hidden. A set of its own, beside the usual one. */
const fullscreen = process.argv.includes("--fullscreen");
mkdirSync(out, {recursive: true});

const run = (command, args) => execFileSync(command, args,
    {encoding: "utf8", timeout: 60_000, maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "pipe"]});
const duo = (...args) => run("duoctl", ["-d", udid, ...args]);

const shots = [];
const failures = [];

async function open(url) {
    try { run("xcrun", ["simctl", "terminate", udid, BUNDLE]); } catch { /* not running */ }
    run("xcrun", ["simctl", "openurl", udid, `xbrw:///${url}${
        fullscreen ? `${url.includes("?") ? "&" : "?"}fullscreen=1` : ""}`]);
    await wait(1000);
    await settle();
}

/**
 * Waits until the app has drawn something and stopped moving: two readings of
 * the screen in a row that name the same controls in the same places.
 */
async function settle() {
    let last;
    for (const end = Date.now() + 12_000; Date.now() < end; await wait(250)) {
        const seen = [];
        const walk = ({AXLabel, frame, children}) => {
            // Rounded, and in a fixed order: the raw output is in neither.
            if (AXLabel) seen.push([AXLabel, ...["x", "y", "width", "height"]
                .map((side) => Math.round(frame?.[side] ?? 0))].join());
            children?.forEach(walk);
        };
        JSON.parse(run("axe", ["describe-ui", "--udid", udid])).forEach(walk);
        const now = seen.sort().join("\n");
        if (now.includes("Invalid machine link")) throw new Error("the link opened an error page");
        if (now === last && seen.length > 5) return;
        last = now;
    }
    throw new Error("the screen never settled");
}

/** Taps the smallest visible control whose spoken label begins with `text`. */
function tapStarting(text) {
    const {sizePoints: [width, height]} = JSON.parse(duo("state"));
    const [found] = JSON.parse(duo("elements"))
        .filter(({label}) => label?.startsWith(text))
        .map(({frame}) => ({x: frame.x + frame.width / 2, y: frame.y + frame.height / 2,
            area: frame.width * frame.height}))
        .filter(({x, y}) => x >= 0 && y >= 0 && x <= width && y <= height)
        .sort((one, other) => one.area - other.area);
    if (found === undefined) throw new Error(`nothing on screen starts with "${text}"`);
    duo("tap", String(found.x), String(found.y));
}

async function put(position) {
    for (const command of position.commands) duo(...command);
    await wait(600);
}

// Without this the simulator asks "Open in XBRW++?" over every picture. Only
// this simulator's own settings are written.
run("xcrun", ["simctl", "spawn", udid, "defaults", "write",
    "com.apple.launchservices.schemeapproval",
    "com.apple.CoreSimulator.CoreSimulatorBridge-->xbrw", "-string", BUNDLE]);

// iOS hides the clock for a screen only if the app's Info.plist lets screens
// decide. That also changes the clock's colour, so the usual pictures are taken
// with the plist as the app ships it. Only the copy in this simulator is edited.
try { run("xcrun", ["simctl", "terminate", udid, BUNDLE]); } catch { /* not running */ }
run("plutil", ["-replace", "UIViewControllerBasedStatusBarAppearance", "-bool", fullscreen ? "YES" : "NO",
    join(run("xcrun", ["simctl", "get_app_container", udid, BUNDLE, "app"]).trim(), "Info.plist")]);

for (const position of POSES.filter(({id}) => pose === undefined || id === pose)) {
    await put(position);
    for (const view of VIEWS.filter(({id}) => only === undefined || only.includes(id))) {
        if (view.poses !== undefined && !view.poses.includes(position.id)) continue;
        const file = `${view.id}--${position.id}${fullscreen ? "--fullscreen" : ""}.png`;
        try {
            await open(view.url);
            for (const step of view.steps ?? []) {
                // A control that one layout has and another has not.
                if (step.poses !== undefined && !step.poses.includes(position.id)) continue;
                if (step.pose !== undefined) await put(POSES.find(({id}) => id === step.pose));
                else if (step.starts !== undefined) tapStarting(step.starts);
                else duo("tap", ...(step.id === undefined
                    ? ["--label", step.label] : ["--id", step.id]));
                await wait(400);
                await settle();
            }
            if (!run("xcrun", ["simctl", "spawn", udid, "launchctl", "list"]).includes(BUNDLE)) {
                throw new Error("the app is not running, so it crashed on this view");
            }
            duo("screenshot", join(out, file));
            if (!existsSync(join(out, file))) throw new Error("no picture was written");
            // A view that folds the phone is a picture of where it ended.
            const ended = view.steps?.findLast((step) => step.pose !== undefined)?.pose;
            shots.push({file, view: view.id, pose: ended ?? position.id,
                ...(fullscreen ? {fullscreen} : {})});
            console.log("ok  ", file);
        } catch (error) {
            failures.push({file, error: String(error.stderr || error.message).slice(0, 400)});
            console.log("FAIL", file, failures.at(-1).error);
        }
        // A view that folds the phone hands it back the way it was.
        if (view.steps?.some((step) => step.pose !== undefined)) await put(position);
    }
}

// A run of some views or positions adds to what earlier runs left in the folder.
const index = join(out, "shots.json");
const before = existsSync(index) ? JSON.parse(readFileSync(index, "utf8"))
    : {shots: [], failures: []};
const retaken = new Set([...shots, ...failures].map(({file}) => file));
const merged = (old, fresh) => [...old.filter(({file}) => !retaken.has(file)), ...fresh];
writeFileSync(index, JSON.stringify({
    shots: merged(before.shots, shots), failures: merged(before.failures, failures), poses: POSES.map(({id, name}) => ({id, name})),
    views: VIEWS.map(({id, name, group}) => ({id, name, group}))
}, null, 2));
console.log(`${shots.length} pictures, ${failures.length} failures`);
process.exitCode = failures.length > 0 ? 1 : 0;
