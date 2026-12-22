import {existsSync, readFileSync} from "node:fs";
import {join} from "node:path";

import appConfig from "@/app.json";
import vercelConfig from "@/vercel.json";

const wellKnown = (name: string) => join(process.cwd(), "public/.well-known", name);
const {ios, android} = appConfig.expo;

it("claims only the import page, in the app on both platforms", () => {
    expect(ios.associatedDomains).toEqual(["applinks:xbrw.app"]);
    expect(android.intentFilters).toHaveLength(1);
    expect(android.intentFilters[0].autoVerify).toBe(true);
    // The landing page and the share endpoint are on the same host. A broader
    // claim would open the app for those, which it has nothing to show for.
    expect(android.intentFilters[0].data).toEqual([
        {scheme: "https", host: "xbrw.app", path: "/import"},
        {scheme: "https", host: "xbrw.app", path: "/import/"}
    ]);
});

it("names this app and the key its published APK is signed with", () => {
    // Read off XBRWplusplus-2.2.0-android.apk. A preview build is signed with
    // another key and does not open these links by itself.
    const [link] = JSON.parse(readFileSync(wellKnown("assetlinks.json"), "utf8"));

    expect(link.relation).toEqual(["delegate_permission/common.handle_all_urls"]);
    expect(link.target.package_name).toBe(android.package);
    expect(link.target.sha256_cert_fingerprints.map(
        (print: string) => print.replace(/:/g, "").toLowerCase()
    )).toEqual(["b003f18b1e4d7bf280edac00484d22e8cd1018a22da0da7ec8623b0647f93f98"]);
});

it("serves both files as JSON, which Apple's has no extension to say", () => {
    expect(vercelConfig.headers.map(({source, headers}) => [source, headers[0].value])).toEqual([
        ["/.well-known/apple-app-site-association", "application/json"],
        ["/.well-known/assetlinks.json", "application/json"]
    ]);
});

// The Apple file needs the team ID from the signed app, which is not in the
// repository. Until it is added, iOS opens these links in the browser.
const apple = wellKnown("apple-app-site-association");
(existsSync(apple) ? it : it.skip)("names this app to Apple, for the import page alone", () => {
    const {applinks} = JSON.parse(readFileSync(apple, "utf8"));

    expect(applinks.details).toHaveLength(1);
    expect(applinks.details[0].appID).toMatch(/^[A-Z0-9]{10}\.com\.hessius\.xbrwplusplus$/);
    expect(applinks.details[0].paths).toEqual(["/import", "/import/"]);
});
