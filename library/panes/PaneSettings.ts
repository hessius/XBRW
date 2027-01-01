import {asMachineModel} from "@/library/machine/machineModel";
import {serialiseSavedMachines, updateSavedMachine, type SavedMachine} from "@/library/machine/savedMachines";
import {loadSavedMachines, saveSavedMachines} from "@/library/machine/savedMachineSettings";
import {Settings, type SettingKey, type SettingsStorage, type SettingValue} from "@/library/Settings";

/**
 * How the library is laid out. Each column keeps its own while it is open, or
 * turning one library to its shelves would turn them all.
 */
const OWN = ["librarySort", "librarySortDirection", "libraryFavouritesFirst", "libraryView"] as const;

/** The keys that describe the machine in use, and so describe another one here. */
const MACHINE = ["machineDeviceId", "machineModel", "machineModelString", "machineName"] as const;
type MachineKey = (typeof MACHINE)[number];

/** `Settings` wants a storage. Nothing here is ever read from this one. */
const NOWHERE: SettingsStorage = {read: () => "true", write: () => {}};

/**
 * The app's settings as one machine's column sees them.
 *
 * `machineDeviceId` and the three keys beside it say which machine the app is
 * using. With a column each, "the machine in use" is only the one touched last,
 * and a screen inside a column means its own. This answers those keys for that
 * machine, so no screen has to know whether it is in a column.
 *
 * Everything else is the app's own store, read and written straight through.
 */
export class PaneSettings extends Settings {
    private readonly own = new Map<SettingKey, unknown>();
    private listedFrom: unknown[] = [];
    private listed = "";

    constructor(private readonly base: Settings, private readonly machineId: string) {
        super(NOWHERE);
        for (const key of OWN) this.own.set(key, base.get(key));
    }

    public subscribe = (listener: () => void): (() => void) => this.base.subscribe(listener);

    public get<K extends SettingKey>(key: K): SettingValue<K> {
        if (this.own.has(key)) return this.own.get(key) as SettingValue<K>;
        if (key === "savedMachines") return this.list() as SettingValue<K>;
        if (!isMachineKey(key) || this.inUse()) return this.base.get(key);
        if (key === "machineDeviceId") return this.machineId as SettingValue<K>;
        const entry = this.entry();
        if (entry === undefined) return this.base.get(key);
        return (key === "machineModel" ? entry.model
            : key === "machineModelString" ? entry.modelString : entry.advertisedName) as SettingValue<K>;
    }

    public set<K extends SettingKey>(key: K, value: SettingValue<K>): void {
        // Kept here and in the store: the last one set is what the app opens with.
        if (this.own.has(key)) this.own.set(key, value);
        if (key === "machineModel" && !this.inUse()) {
            const model = asMachineModel(value as string);
            saveSavedMachines(this.base,
                updateSavedMachine(loadSavedMachines(this.base), this.machineId, {model}));
            return;
        }
        this.base.set(key, value);
    }

    private inUse(): boolean {
        return this.base.get("machineDeviceId") === this.machineId;
    }

    private entry(): SavedMachine | undefined {
        return loadSavedMachines(this.base).find((machine) => machine.id === this.machineId);
    }

    /**
     * The list with the machine in use brought up to date in it. The stored
     * entry of that one may be behind, because its own keys outrank it.
     */
    private list(): string {
        const from = ["savedMachines" as const, ...MACHINE].map((key) => this.base.get(key));
        if (from.some((value, index) => value !== this.listedFrom[index])) {
            this.listedFrom = from;
            this.listed = serialiseSavedMachines(loadSavedMachines(this.base));
        }
        return this.listed;
    }
}

function isMachineKey(key: SettingKey): key is MachineKey {
    return (MACHINE as readonly string[]).includes(key);
}
