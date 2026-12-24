/**
 * What is photographed, on what.
 *
 * `width` and `height` are the window in points. Times `scale` they are exactly
 * the store's pixel size for that device, so a capture is never resampled
 * upwards. `bar` draws the clock and battery Apple's devices have; the iPhone
 * Duo hides them, and Google asks for them to be left out.
 */
export const DEVICES = {
    iphone:         {width: 402, height: 874, scale: 3, top: 62, bottom: 34, bar: "phone"},
    duo:            {width: 951, height: 669, scale: 3, top: 24, bottom: 20},
    "duo-cover":    {width: 466, height: 678, scale: 3, top: 24, bottom: 20},
    ipad:           {width: 1376, height: 1032, scale: 2, top: 32, bottom: 20, bar: "tablet",
        // iPads have no NFC, and the app does not offer them cards.
        noCards: true},
    android:        {width: 412, height: 868, scale: 3, top: 16, bottom: 16, font: "roboto"},
    "android-tablet": {width: 1280, height: 720, scale: 2, top: 16, bottom: 16, font: "roboto"}
};

const WIDE = ["duo", "ipad", "android-tablet"];
const PHONES = ["iphone", "duo-cover", "android"];
/** The iPhone's own set is photographed on a real phone, so only its spare slides are here. */
const NOT_IPHONE = ["duo-cover", "android", ...WIDE];

/** A recipe as somebody would copy it from a roaster's page. Invented. */
const COPIED = "Kiambu Peaberry\n15 g coffee, 240 g water at 94°C\nGrind: medium-coarse\n0:00 pour 45 g\n0:45 pour to 140 g\n1:30 pour to 240 g";

const CONVERT = [{tap: "Create a recipe", on: WIDE}, {text: "NEW", on: PHONES}, {tap: "Convert a recipe"},
    {type: COPIED, into: "convert-text"}];

/**
 * `url` opens the view. `steps` are then taps on a control, by the start of its
 * spoken label (`tap`), its test id (`id`) or its own words (`text`), or text to `type` into one.
 * `with` changes settings first. `on` limits a view to some devices.
 */
export const VIEWS = [
    {id: "home", url: "", on: ["duo-cover", "android"]},
    {id: "library", url: "", on: WIDE, steps: [{tap: "Guji Uraga"}]},
    {id: "shelves", url: "", on: NOT_IPHONE, with: {libraryView: "shelves"}, steps: [{tap: "Show Guji Uraga", on: WIDE}]},
    {id: "brew", url: "brew?view=1&shot=pouring", on: NOT_IPHONE},
    {id: "recipe", url: "", on: NOT_IPHONE, steps: [{tap: "Seventeen Steps"}, {id: "action-edit", on: WIDE}]},
    {id: "hero", url: "", on: ["android"], steps: [{tap: "Guji Uraga"}]},
    {id: "stages", url: "", on: NOT_IPHONE, steps: [{tap: "Guji Uraga"}, {id: "action-edit", on: WIDE},
        {tap: "Stages, ", on: PHONES}, {tap: "Stage 2 of", on: WIDE}]},
    {id: "history", url: "brewHistory", on: WIDE},
    {id: "record", url: "brewRecord?id=brew-0", on: ["duo-cover", "android"]},
    {id: "compare", url: "brewCompare?a=brew-0&b=brew-6", on: NOT_IPHONE},
    // Not on Google Play: its rules on other companies' names are stricter.
    {id: "hub", url: "hub", on: ["duo-cover"]},
    {id: "hub", url: "hub", on: ["duo", "ipad"], steps: [{tap: "El Mirador"}]},
    {id: "convert", url: "", on: ["iphone"], steps: CONVERT},
    {id: "converted", url: "",
        steps: [...CONVERT, {tap: "Convert the link"}, {tap: "Open the recipe in the editor"}]},
    {id: "easy", url: "easyMode", on: [...PHONES, "duo"]},
    {id: "roaster", url: "roaster?feed=https%3A%2F%2Fpictures.invalid%2Ffeed-0", on: ["iphone", "android"]},
    {id: "machines", url: "", on: ["iphone", "ipad", "android"], with: {twoMachines: true},
        steps: [{tap: "Guji Uraga", on: WIDE}]},
    {id: "story", url: "brewRecord?id=brew-0", on: ["iphone", "android"], steps: [{tap: "Share this brew as a story"}]}
];
