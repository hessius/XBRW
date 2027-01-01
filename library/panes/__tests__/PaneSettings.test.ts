import {PaneSettings} from "@/library/panes/PaneSettings";
import {resolveSavedMachines, serialiseSavedMachines, type SavedMachine} from "@/library/machine/savedMachines";
import {activateSavedMachine, loadSavedMachines} from "@/library/machine/savedMachineSettings";
import {Settings} from "@/library/Settings";

const machine = (id: string, model: "studio" | "original"): SavedMachine => ({
    id, label: "", model, modelString: `${id}-string`, advertisedName: `${id}-name`, serial: ""
});

function store(): Settings {
    const rows = new Map<string, string>();
    const settings = new Settings({
        read: (key) => rows.get(key) ?? null, write: (key, value) => { rows.set(key, value); }
    });
    settings.set("savedMachines", serialiseSavedMachines([machine("a", "studio"), machine("b", "original")]));
    activateSavedMachine(settings, "a");
    return settings;
}

describe("the settings in a machine's column", () => {
    it("have that machine in use, whichever the app is using", () => {
        const app = store();
        const column = new PaneSettings(app, "b");
        expect(column.get("machineDeviceId")).toBe("b");
        expect(column.get("machineModel")).toBe("original");
        expect(column.get("machineModelString")).toBe("b-string");
        expect(column.get("machineName")).toBe("b-name");
        expect(app.get("machineDeviceId")).toBe("a");
        activateSavedMachine(app, "b");
        expect(column.get("machineModel")).toBe("original");
    });

    it("keep the machine in use up to date in the list", () => {
        const app = store();
        app.set("machineModel", "original");
        const column = new PaneSettings(app, "b");
        const read = resolveSavedMachines(column.get("savedMachines"), {
            deviceId: "b", model: "original", modelString: "", name: ""
        });
        expect(read.find(({id}) => id === "a")?.model).toBe("original");
        expect(column.get("savedMachines")).toBe(column.get("savedMachines"));
    });

    it("change the model of their own machine and no other", () => {
        const app = store();
        new PaneSettings(app, "b").set("machineModel", "studio");
        expect(loadSavedMachines(app).map(({model}) => model)).toEqual(["studio", "studio"]);
        new PaneSettings(app, "a").set("machineModel", "original");
        expect(app.get("machineModel")).toBe("original");
        expect(loadSavedMachines(app).map(({model}) => model)).toEqual(["original", "studio"]);
    });

    it("lay out one library without turning the others", () => {
        const app = store();
        const [left, right] = [new PaneSettings(app, "a"), new PaneSettings(app, "b")];
        left.set("libraryView", "shelves");
        expect(left.get("libraryView")).toBe("shelves");
        expect(right.get("libraryView")).toBe("list");
        expect(app.get("libraryView")).toBe("shelves");
    });

    it("share everything else, and hear of it", () => {
        const app = store();
        const column = new PaneSettings(app, "b");
        const heard = jest.fn();
        const stop = column.subscribe(heard);
        app.set("temperatureUnit", "F");
        expect(heard).toHaveBeenCalledTimes(1);
        expect(column.get("temperatureUnit")).toBe("F");
        column.set("askForRatings", false);
        expect(app.get("askForRatings")).toBe(false);
        stop();
        app.set("temperatureUnit", "C");
        expect(heard).toHaveBeenCalledTimes(2);
    });
});
