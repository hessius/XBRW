#!/usr/bin/env node
/**
 * Photographs every view in every position of a booted iPhone Duo simulator.
 *
 *   node tools/foldable-shots/shoot.mjs --udid <UDID> --out <folder> [--only home,brew] [--pose open-landscape]
 *
 * Needs `duoctl` (folds, turns, taps, photographs) and `axe` (finds a control
 * by its label). Only ever talks to the simulator named by --udid.
 */
import {execFileSync} from "node:child_process";
import {existsSync, mkdirSync, writeFileSync} from "node:fs";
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
mkdirSync(out, {recursive: true});

const run = (command, args) => execFileSync(command, args, {encoding: "utf8", timeout: 60_000});
const duo = (...args) => run("duoctl", ["-d", udid, ...args]);

const shots = [];
const failures = [];

async function open(url) {
    try { run("xcrun", ["simctl", "terminate", udid, BUNDLE]); } catch { /* not running */ }
    run("xcrun", ["simctl", "openurl", udid, `xbrw:///${url}`]);
    await wait(3500);
}

async function put(position) {
    for (const command of position.commands) duo(...command);
    await wait(1200);
}

for (const position of POSES.filter(({id}) => pose === undefined || id === pose)) {
    await put(position);
    for (const view of VIEWS.filter(({id}) => only === undefined || only.includes(id))) {
        if (view.poses !== undefined && !view.poses.includes(position.id)) continue;
        const file = `${view.id}--${position.id}.png`;
        try {
            await open(view.url);
            for (const step of view.steps ?? []) {
                // A control that one layout has and another has not.
                if (step.poses !== undefined && !step.poses.includes(position.id)) continue;
                if (step.pose !== undefined) await put(POSES.find(({id}) => id === step.pose));
                else duo("tap", ...(step.id === undefined
                    ? ["--label", step.label] : ["--id", step.id]));
                await wait(900);
            }
            duo("screenshot", join(out, file));
            if (!existsSync(join(out, file))) throw new Error("no picture was written");
            shots.push({file, view: view.id, pose: position.id});
            console.log("ok  ", file);
        } catch (error) {
            failures.push({file, error: String(error.stderr ?? error.message).slice(0, 400)});
            console.log("FAIL", file, failures.at(-1).error);
        }
        // A view that folds the phone hands it back the way it was.
        if (view.steps?.some((step) => step.pose !== undefined)) await put(position);
    }
}

writeFileSync(join(out, "shots.json"), JSON.stringify({
    shots, failures, poses: POSES.map(({id, name}) => ({id, name})),
    views: VIEWS.map(({id, name, group}) => ({id, name, group}))
}, null, 2));
console.log(`${shots.length} pictures, ${failures.length} failures`);
process.exitCode = failures.length > 0 ? 1 : 0;
