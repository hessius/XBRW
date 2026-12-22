import {connectionReport} from "@/library/machine/connectionReport";

const BASE = {app: "2.2.0 (11)", system: "Android 37", phone: "Google Pixel 10 Pro", error: null, events: []};

it("says what the phone is, what failed and what happened, in order", () => {
    expect(connectionReport({
        ...BASE,
        error: "Could not find a machine.",
        events: [{at: 0, text: "no machine remembered — scanning"},
                 {at: 1500, text: "scan heard 0 xBloom among 12 Bluetooth devices"}]
    })).toBe([
        "XBRW++ connection report",
        "App: 2.2.0 (11)",
        "System: Android 37",
        "Phone: Google Pixel 10 Pro",
        "Error: Could not find a machine.",
        "",
        "00:00:00.000  no machine remembered — scanning",
        "00:00:01.500  scan heard 0 xBloom among 12 Bluetooth devices"
    ].join("\n"));
});

it("leaves out Bluetooth ids and serials, but keeps two ids distinguishable", () => {
    const text = connectionReport({
        ...BASE,
        error: "J15A01D48G023 did not answer",
        events: [{at: 0, text: "connecting to AA:BB:CC:DD:EE:01"},
                 {at: 0, text: "connecting to 1b2c3d4e-0000-1111-2222-333344445555"}]
    });

    expect(text).not.toContain("J15A01D48G023");
    expect(text).not.toMatch(/AA:BB|1b2c3d4e/);
    expect(text).toContain("connecting to [id …EE01]");
    expect(text).toContain("connecting to [id …5555]");
});

it("leaves out the phone where the platform does not name it, and says when nothing was tried", () => {
    const text = connectionReport({...BASE, phone: ""});

    expect(text).not.toContain("Phone:");
    expect(text).toContain("No connection attempts recorded.");
});
