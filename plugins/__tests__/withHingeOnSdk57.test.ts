import fs from "fs";
import path from "path";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const {useSdk57Window} = require("@/plugins/withHingeOnSdk57");

const source = fs.readFileSync(
    path.join(__dirname, "../../node_modules/expo-hinge/ios/HingeObserver.swift"), "utf8"
);
const sceneGeometry = fs.readFileSync(path.join(
    __dirname, "../../node_modules/expo-modules-core/ios/Utilities/SceneGeometry.swift"
), "utf8");

it("asks for the window by a name the installed SDK has", () => {
    const fixed = useSdk57Window(source);
    expect(fixed).toContain("SceneGeometry.keyWindow()");
    expect(fixed).not.toContain("Utilities.keyWindow()");
    expect(sceneGeometry).toContain("public static func keyWindow(");
});

it("changes nothing the second time", () => {
    const fixed = useSdk57Window(source);
    expect(useSdk57Window(fixed)).toBe(fixed);
});

it("says so when the package no longer needs it", () => {
    expect(() => useSdk57Window("")).toThrow("still needed");
});
