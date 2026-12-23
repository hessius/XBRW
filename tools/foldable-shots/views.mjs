/** The positions a Duo is photographed in, and how `duoctl` puts it there. */
export const POSES = [
    {id: "open-landscape", name: "Open, landscape", commands: [["open"], ["rotate", "landscape"]]},
    {id: "open-landscape-flipped", name: "Open, landscape, other way up",
        commands: [["open"], ["rotate", "landscape-flipped"]]},
    {id: "open-portrait", name: "Open, portrait", commands: [["open"], ["rotate", "portrait"]]},
    {id: "half", name: "Half folded, landscape", commands: [["open"], ["rotate", "landscape"], ["half"]]},
    {id: "half-portrait", name: "Half folded, portrait",
        commands: [["open"], ["half"], ["rotate", "portrait"]]},
    {id: "cover", name: "Closed", commands: [["close"], ["rotate", "portrait"]]}
];

const WIDE = ["open-landscape", "open-landscape-flipped", "half", "half-portrait"];

const recipe = (index) => encodeURIComponent(JSON.stringify(DEMO[index]));
/** The first demo recipe, as the editor's route carries it. */
const DEMO = [{
    uuid: "demo-0", name: "Ethiopia Guji", dosage: 15, ratio: 16, grindSize: 52, grinder: true,
    grindRPM: 90, description: "Bright and floral. Good with a cooler last pour.",
    pours: [[48, 93, 1, 0, 20], [48, 92, 0, 1, 18], [48, 91, 0, 2, 16], [48, 90, 0, 0, 14],
        [48, 89, 0, 1, 0]].map(([volume, temperature, agitation, pourPattern, pauseTime], index) => ({
        pourNumber: index + 1, volume, temperature, flowRate: 32, agitation, pourPattern, pauseTime
    }))
}];
const editor = `editRecipe?saveEnabled=true&recipeJSON=${recipe(0)}`;

/**
 * What is photographed. `url` opens it, `steps` are taps after that, by the
 * control's spoken label, the start of one (`starts`), or its test id.
 */
export const VIEWS = [
    {group: "Home", id: "home", name: "Before a recipe is chosen", url: ""},
    {group: "Home", id: "home-selected", name: "A recipe chosen", url: "", poses: WIDE,
        steps: [{starts: "Kenya Nyeri AA"}]},
    {group: "Home", id: "home-tune", name: "Tune for one brew", url: "", poses: WIDE,
        steps: [{starts: "Kenya Nyeri AA"}, {id: "action-tune"}]},
    {group: "Recipe editor", id: "editor", name: "Settings and stages", url: editor},
    {group: "Recipe editor", id: "editor-stage", name: "A stage opened", url: editor, poses: WIDE,
        steps: [{starts: "Stages, ", poses: ["half-portrait"]}, {starts: "Stage 3 of"}]},
    {group: "Recipe editor", id: "editor-tune", name: "Quick edit", url: editor, poses: WIDE,
        steps: [{id: "action-tune"}]},
    {group: "Recipe editor", id: "editor-about", name: "About", url: editor,
        steps: [{label: "About this recipe"}]},
    {group: "Brew history", id: "history", name: "All brews", url: "brewHistory"},
    {group: "Brew history", id: "history-recipe", name: "One recipe's brews",
        url: "brewHistory?recipeUuid=demo-0"},
    {group: "Brew history", id: "history-folded", name: "Folded with a record chosen",
        url: "brewHistory", poses: ["open-landscape"],
        steps: [{starts: "Kenya Nyeri AA"}, {pose: "cover"}]},
    {group: "Brew history", id: "record", name: "One brew's record", url: "brewRecord?id=brew-0"},
    {group: "Brew history", id: "record-no-trace", name: "A record whose trace has expired",
        url: "brewRecord?id=brew-3"},
    {group: "Live brew", id: "brew", name: "Pouring", url: "brew?view=1&shot=pouring"},
    {group: "Live brew", id: "brew-paused", name: "Paused", url: "brew?view=1&shot=paused"},
    {group: "Live brew", id: "brew-long", name: "Nine stages",
        url: "brew?view=1&shot=pouring&which=6"},
    {group: "Live brew", id: "brew-blocked", name: "Not enough water",
        url: "brew?view=1&shot=blocked"},
    {group: "Live brew", id: "brew-done", name: "Finished", url: "brew?view=1&shot=done"},
    {group: "Live brew", id: "brew-done-wide", name: "Finished, chart at full width",
        url: "brew?view=1&shot=done", poses: ["open-landscape", "open-landscape-flipped", "half"],
        steps: [{starts: "Show the chart across"}]},
    {group: "Other pages", id: "compare", name: "Compare two brews",
        url: "brewCompare?a=brew-0&b=brew-3"},
    {group: "Other pages", id: "settings", name: "Settings",
        url: "settings"},
    {group: "Other pages", id: "easy-mode", name: "Easy Mode",
        url: "easyMode"},
    {group: "Other pages", id: "machine", name: "Machine",
        url: "machineHome?machineId=DEMO"}
];
