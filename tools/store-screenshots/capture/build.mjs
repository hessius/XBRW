#!/usr/bin/env node
/**
 * Builds the app for a browser, with the demo library, into a folder.
 *
 *   node capture/build.mjs [--ref <git ref>] [--work /tmp/xbrw-store]
 *
 * The app does not support the web, so this happens in a scratch copy: the web
 * renderer is installed there and `app.json` is changed there, and neither
 * reaches the repository. The copy is made from a commit, plus this folder as it
 * is on disk, so uncommitted changes to the app itself are not photographed.
 */
import {execFileSync} from "node:child_process";
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../../..");
const option = (name, otherwise) => {
    const at = process.argv.indexOf(`--${name}`);
    return at < 0 ? otherwise : process.argv[at + 1];
};
const ref = option("ref", "HEAD");
const work = resolve(option("work", "/tmp/xbrw-store"));
const out = join(work, "app");
const copy = join(work, "source");

const run = (command, args, options = {}) =>
    execFileSync(command, args, {stdio: "inherit", cwd: copy, ...options});

const commit = execFileSync("git", ["rev-parse", `${ref}^{commit}`], {cwd: ROOT, encoding: "utf8"}).trim();
if (!existsSync(copy)) {
    mkdirSync(work, {recursive: true});
    run("git", ["worktree", "add", "--detach", copy, commit], {cwd: ROOT});
} else {
    // Only what this script changed last time is put back.
    run("git", ["checkout", "--", "app.json", "public"]);
    run("git", ["checkout", "--detach", commit]);
}
cpSync(HERE, join(copy, "tools/store-screenshots/capture"), {recursive: true});

const lock = readFileSync(join(copy, "package-lock.json"), "utf8");
const stamp = join(copy, "node_modules/.store-shots-lock");
if (!existsSync(stamp) || readFileSync(stamp, "utf8") !== lock) {
    run("npm", ["ci", "--no-audit", "--no-fund"]);
    run("npm", ["install", "--no-save", "--legacy-peer-deps", "--no-audit", "--no-fund",
        "react-native-web@0.21", "@fontsource-variable/inter", "@fontsource-variable/roboto"]);
    writeFileSync(stamp, lock);
}

const app = JSON.parse(readFileSync(join(copy, "app.json"), "utf8"));
app.expo.web.output = "single";
writeFileSync(join(copy, "app.json"), JSON.stringify(app, null, 2));
// The landing page, which would otherwise be copied over the app's own page.
rmSync(join(copy, "public"), {recursive: true, force: true});

run("npx", ["expo", "export", "--platform", "web", "--output-dir", out], {
    env: {
        ...process.env, CI: "1", EXPO_OFFLINE: "1",
        EXPO_OVERRIDE_METRO_CONFIG: "tools/store-screenshots/capture/metro.config.js"
    }
});
mkdirSync(join(out, "fonts"), {recursive: true});
for (const font of ["inter", "roboto"]) {
    cpSync(join(copy, `node_modules/@fontsource-variable/${font}/files/${font}-latin-wght-normal.woff2`),
        join(out, "fonts", `${font}.woff2`));
}
writeFileSync(join(out, "commit.txt"), `${commit}\n`);
console.log(`Built ${commit.slice(0, 8)} into ${out}`);
