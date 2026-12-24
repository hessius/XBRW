/**
 * The demo-data build that the store pictures are taken from.
 *
 * Starts from `tools/foldable-shots`, which already swaps the machine and the
 * databases, and lays a library over it that is worth showing in a shop. Used
 * only through EXPO_OVERRIDE_METRO_CONFIG, so nothing here can reach a build
 * anybody installs.
 */
const path = require("path");

const config = require("../../foldable-shots/metro.config.js");

const root = path.resolve(__dirname, "../../..");
const shared = path.join(root, "tools/foldable-shots/fixtures");
const fixtures = path.join(__dirname, "fixtures");
const swapped = {
    [path.join(shared, "data.js")]:     "data.js",
    [path.join(shared, "history.js")]:  "history.js",
    [path.join(shared, "recipes.js")]:  "recipes.js",
    [path.join(shared, "settings.js")]: "settings.js",
    [path.join(root, "library/hub/hubApi.ts")]:            "hub.js",
    [path.join(root, "library/slots/SlotDatabase.ts")]:    "slots.js",
    [path.join(root, "library/cardDevice.ts")]:            "cardDevice.js",
    [path.join(root, "modules/recipe-text/index.ts")]:     "recipeText.js"
};

const before = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => {
    if (platform === "web" && name === "expo-sqlite") {
        return {type: "sourceFile", filePath: path.join(fixtures, "sqlite.js")};
    }
    const found = before(context, name, platform);
    // A fixture here that builds on the shared one of the same name gets the shared one.
    const ours = context.originModulePath.startsWith(fixtures + path.sep);
    const fixture = found.type === "sourceFile" && !(ours && found.filePath.endsWith("history.js"))
        ? swapped[found.filePath] : undefined;
    return fixture === undefined ? found
        : {type: "sourceFile", filePath: path.join(fixtures, fixture)};
};
// expo-sqlite's own web worker is still found by the bundler, and it names one.
config.resolver.assetExts.push("wasm");
config.cacheVersion = "store-shots";

module.exports = config;
