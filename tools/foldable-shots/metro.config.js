/**
 * The app's own Metro setup, with its machine and its databases swapped for
 * demo data. Used only through EXPO_OVERRIDE_METRO_CONFIG, for the simulator
 * screenshots, so nothing here can reach a build anybody installs.
 */
const path = require("path");
const {getDefaultConfig} = require("expo/metro-config");

const root = path.resolve(__dirname, "../..");
const fixtures = path.join(__dirname, "fixtures");
const swapped = {
    [path.join(root, "hooks/useBrewHistory.ts")]: "history.js",
    [path.join(root, "hooks/useLiveBrew.tsx")]:   "liveBrew.js",
    [path.join(root, "hooks/useMachine.ts")]:     "machine.js",
    [path.join(root, "hooks/useSetting.ts")]:     "settings.js",
    [path.join(root, "library/RecipeDatabase.ts")]: "recipes.js"
};

const config = getDefaultConfig(root);
const before = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => {
    // The clock and battery, which a picture can ask to be hidden.
    if (name === "expo-router" && context.originModulePath === path.join(root, "app/_layout.tsx")) {
        return {type: "sourceFile", filePath: path.join(fixtures, "router.js")};
    }
    const found = (before ?? context.resolveRequest)(context, name, platform);
    const fixture = found.type === "sourceFile" ? swapped[found.filePath] : undefined;
    return fixture === undefined ? found
        : {type: "sourceFile", filePath: path.join(fixtures, fixture)};
};
// Its own cache, so an ordinary build never picks up a swapped module.
config.cacheVersion = "foldable-shots";

module.exports = config;
