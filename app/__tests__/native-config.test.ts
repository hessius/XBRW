import appConfig from "@/app.json";
import easConfig from "@/eas.json";
import fs from "node:fs";
import path from "node:path";

type PluginEntry = string | [string, Record<string, unknown>];

describe("native release configuration", () => {
    /** Native patches must not reuse an earlier preview's runtime. */
    it("targets 2.4.0 with native-fingerprinted runtime compatibility", () => {
        expect(appConfig.expo.version).toBe("2.4.0");
        expect(appConfig.expo.runtimeVersion.policy).toBe("fingerprint");
        expect(appConfig.expo.ios).not.toHaveProperty("runtimeVersion");
        expect(appConfig.expo.android).not.toHaveProperty("runtimeVersion");
    });

    /** Without it, a build made with Xcode 27 is stopped by iOS at launch. */
    it("adopts the scene lifecycle that the iOS 27 SDK requires", () => {
        const plugins = appConfig.expo.plugins as PluginEntry[];
        const entry = plugins.find((plugin) => plugin[0] === "expo-build-properties");

        expect(entry?.[1]).toMatchObject({ios: {enableSceneSupport: true}});
    });

    /** expo-hinge leaves out folding when the iOS SDK is older than 27.1, without failing the build. */
    it("builds releases with an Xcode that knows about folding iPhones", () => {
        const xcode = /xcode-(\d+)\.(\d+)$/.exec(easConfig.build.production.ios.image);
        const [major, minor] = [Number(xcode?.[1]), Number(xcode?.[2])];
        expect(major > 27 || (major === 27 && minor >= 1)).toBe(true);
    });

    it("allows iOS central-role Bluetooth events in the background", () => {
        expect(appConfig.expo.ios.infoPlist.UIBackgroundModes).toEqual([
            "bluetooth-central"
        ]);
    });

    /**
     * iOS kills a process that reaches a privacy sensitive API without a
     * usage description, rather than denying the request, so the BrewMind
     * browser crashed the app the moment its page opened the camera.
     *
     * These strings are a declaration and not a request. Nobody is asked
     * anything by their presence: the system prompt fires only when a page
     * actually reaches for the camera, which only happens inside BrewMind. So
     * the "ask only where it is needed" behaviour comes for free and there is
     * no reason to pull in a camera module to drive a prompt by hand.
     *
     * The list is exhaustive on purpose. Apple's review asks what every
     * declared key is for, and a key for a capability the app does not use is
     * a question with no good answer, so a new one has to be added here
     * deliberately. Note there is no microphone key: BrewMind wants a picture
     * of a bag, and WebKit asks for camera and microphone separately.
     *
     * Of the two, only the camera key is known to be load bearing. That is the
     * one whose absence killed the app. WebKit has handed a file input's
     * library case to an out of process picker since iOS 14 and this app is
     * iOS 16.4 and up, so the library key should never be reached. It is
     * declared anyway because that routing is WebKit's choice rather than a
     * contract, and the cost of being wrong is asymmetric: one sentence at
     * review against a second crash nobody can reproduce from a desk.
     */
    it("declares the camera and photo library the BrewMind browser may reach", () => {
        expect(Object.keys(appConfig.expo.ios.infoPlist).sort()).toEqual([
            "NSCameraUsageDescription",
            "NSPhotoLibraryUsageDescription",
            "UIBackgroundModes",
            "UIViewControllerBasedStatusBarAppearance"
        ]);
        expect(appConfig.expo.ios.infoPlist.NSCameraUsageDescription)
            .toMatch(/BrewMind/);
        expect(appConfig.expo.ios.infoPlist.NSPhotoLibraryUsageDescription)
            .toMatch(/BrewMind/);
    });

    /** Without it iOS never asks a screen whether to hide the clock. */
    it("lets each screen decide about the status bar", () => {
        expect(appConfig.expo.ios.infoPlist.UIViewControllerBasedStatusBarAppearance).toBe(true);
    });

    /**
     * Android is the other way round, which is why the camera fix is iOS only.
     *
     * `RNCWebViewModuleImpl.needsCameraPermission` refuses to open the camera
     * when CAMERA is in the manifest and has not been granted at runtime.
     * Without it in the manifest the module fires a plain
     * `MediaStore.ACTION_IMAGE_CAPTURE` intent, which hands the job to the
     * camera app and needs no permission of ours at all. So declaring CAMERA
     * here would break the thing it looks like it enables, and cost a line on
     * the Play listing for it.
     */
    it("does not claim the Android camera permission", () => {
        expect(appConfig.expo.android.permissions)
            .not.toContain("android.permission.CAMERA");
    });

    /**
     * expo-image-picker's own manifest declares CAMERA, which would merge in and
     * break the BrewMind browser as described above. Blocking it is what keeps it
     * out, and why the app's own module takes the photo on Android.
     */
    it("keeps the picture picker from bringing the camera or microphone in", () => {
        expect(appConfig.expo.android.blockedPermissions).toEqual([
            "android.permission.CAMERA",
            "android.permission.RECORD_AUDIO"
        ]);
        const plugins = appConfig.expo.plugins as PluginEntry[];
        const entry = plugins.find((plugin) => plugin[0] === "expo-image-picker");
        expect(entry?.[1]).toEqual({microphonePermission: false});
    });

    /**
     * Android 11 and up hide other apps unless the manifest says which ones we
     * look for. The WebView asks whether a camera app exists before it opens
     * one, and when the answer is no it does nothing at all, without an error.
     * Declared in our own module so it stays if the picture picker is removed.
     */
    it("lets the Android WebView see the camera app", () => {
        const manifest = fs.readFileSync(
            path.join(__dirname, "../../modules/recipe-text/android/src/main/AndroidManifest.xml"),
            "utf8"
        );
        const queries = /<queries>([\s\S]*?)<\/queries>/.exec(manifest)?.[1];
        expect(queries).toContain("android.media.action.IMAGE_CAPTURE");
    });

    it("does not advertise an unused BLE plugin modes option", () => {
        const plugins = appConfig.expo.plugins as PluginEntry[];
        const entry = plugins.find(
            (plugin): plugin is [string, Record<string, unknown>] =>
                Array.isArray(plugin) && plugin[0] === "react-native-ble-manager"
        );

        expect(entry).toBeDefined();
        expect(entry?.[1]).not.toHaveProperty("modes");
    });
});

it("runs on an iPad at its own size, in a window of any shape", () => {
    expect(appConfig.expo.ios.supportsTablet).toBe(true);
    // Either would letterbox the app, or keep it out of Split View.
    expect(appConfig.expo.ios).not.toHaveProperty("requireFullScreen");
    expect(appConfig.expo.ios.infoPlist).not.toHaveProperty("UISupportedInterfaceOrientations~ipad");
});
