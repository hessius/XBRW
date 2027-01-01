import type {ComponentType} from "react";

/**
 * The screens a machine's column can open: every one the app has.
 *
 * Expo Router finds its own from the files in `app/`. A column's stack has to be
 * told, and a test checks this list against those files.
 *
 * Loaded when first opened. Home is one of them, and it is Home that the
 * columns stand in for, so loading them here would go round in a circle.
 */
type Load = () => ComponentType<object>;

export const paneScreens: readonly {name: string; load: Load}[] = [
    {name: "index", load: () => require("@/app/index").default as ComponentType<object>},
    {name: "about", load: () => require("@/app/about").default as ComponentType<object>},
    {name: "brew", load: () => require("@/app/brew").default as ComponentType<object>},
    {name: "brewCompare", load: () => require("@/app/brewCompare").default as ComponentType<object>},
    {name: "brewHistory", load: () => require("@/app/brewHistory").default as ComponentType<object>},
    {name: "brewRecord", load: () => require("@/app/brewRecord").default as ComponentType<object>},
    {name: "easyMode", load: () => require("@/app/easyMode").default as ComponentType<object>},
    {name: "editRecipe", load: () => require("@/app/editRecipe").default as ComponentType<object>},
    {name: "hub", load: () => require("@/app/hub").default as ComponentType<object>},
    {name: "hubRecipe", load: () => require("@/app/hubRecipe").default as ComponentType<object>},
    {name: "importCloud", load: () => require("@/app/importCloud").default as ComponentType<object>},
    {name: "licences", load: () => require("@/app/licences").default as ComponentType<object>},
    {name: "machine", load: () => require("@/app/machine").default as ComponentType<object>},
    {name: "machineHome", load: () => require("@/app/machineHome").default as ComponentType<object>},
    {name: "machineSetting", load: () => require("@/app/machineSetting").default as ComponentType<object>},
    {name: "machineTool", load: () => require("@/app/machineTool").default as ComponentType<object>},
    {name: "network", load: () => require("@/app/network").default as ComponentType<object>},
    {name: "roaster", load: () => require("@/app/roaster").default as ComponentType<object>},
    {name: "roasterCoffee", load: () => require("@/app/roasterCoffee").default as ComponentType<object>},
    {name: "roasters", load: () => require("@/app/roasters").default as ComponentType<object>},
    {name: "settings", load: () => require("@/app/settings").default as ComponentType<object>},
    {name: "subscription", load: () => require("@/app/subscription").default as ComponentType<object>},
    {name: "subscriptions", load: () => require("@/app/subscriptions").default as ComponentType<object>}
];
