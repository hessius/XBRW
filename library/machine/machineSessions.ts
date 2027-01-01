import type Machine from "./Machine";
import type MachineControls from "./MachineControls";
import type {SlotPort} from "@/library/slots/slotWriter";

/** One machine's link and everything that belongs to that link alone. */
export type MachineSession = {
    /** The saved machine it is for, or "" for a phone that has none saved yet. */
    id: string;
    readonly machine: Machine;
    readonly controls: MachineControls;
    readonly slotPort: SlotPort;
    readonly dispose: () => void;
};

type Parts = Omit<MachineSession, "id">;

/**
 * One session per machine, for the life of the app.
 *
 * An xBloom takes one link, and a link's brew, tool and slot write all live on
 * its `Machine`. Keeping one of those per machine is what lets a brew carry on
 * when another machine is picked.
 *
 * A session is found by the peripheral it is linked to before the id it was
 * made for. The two differ for a machine being paired for the first time, and
 * for the only saved machine coming back under a new identifier. In both the
 * link comes first and the saved id follows, and a second session for the new
 * id would leave the live link behind.
 */
export class MachineSessions {
    private held: MachineSession[] = [];

    constructor(private readonly build: (id: () => string) => Parts) {}

    get all(): readonly MachineSession[] { return this.held; }

    find(id: string): MachineSession | undefined {
        return (id === "" ? undefined : this.held.find((entry) => entry.machine.linkedDeviceId === id))
            ?? this.held.find((entry) => entry.id === id);
    }

    of(machine: Machine): MachineSession | undefined {
        return this.held.find((entry) => entry.machine === machine);
    }

    /** The session for a machine, made on first use. Touches no radio. */
    for(id: string): MachineSession {
        const known = this.find(id);
        if (known !== undefined) {
            // Never taken from a session that has the id already, and never
            // given back to "": an unpaired phone keeps its session by name.
            if (known.id !== id && id !== "") known.id = id;
            return known;
        }
        // The session of a phone with nothing saved is the next machine's.
        const blank = this.held.find((entry) => entry.id === "" && entry.machine.linkedDeviceId === null);
        if (blank !== undefined) {
            blank.id = id;
            return blank;
        }
        // Filled in rather than spread together, because building reads the id.
        const session = {id} as MachineSession;
        Object.assign(session, this.build(() => session.id));
        this.held.push(session);
        return session;
    }

    /** After a machine is forgotten: its session goes, or waits for the next pairing. */
    release(id: string, last: boolean): void {
        const session = this.held.find((entry) => entry.id === id);
        if (session === undefined) return;
        if (last) {
            session.id = "";
            return;
        }
        this.held = this.held.filter((entry) => entry !== session);
        session.dispose();
    }

    clear(): void {
        this.held.forEach((entry) => entry.dispose());
        this.held = [];
    }
}
