import {readdirSync} from "node:fs";
import path from "node:path";

import {paneScreens} from "@/library/panes/screens";

it("lists every screen the app has, with Home first", () => {
    const files = readdirSync(path.join(__dirname, "../../../app"))
        .filter((name) => /^[a-zA-Z]+\.tsx$/.test(name)).map((name) => name.replace(".tsx", ""));
    const names = paneScreens.map(({name}) => name);
    expect(names[0]).toBe("index");
    expect([...names].sort()).toEqual(files.sort());
});
