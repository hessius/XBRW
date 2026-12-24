import {emptySlotRecord, snapshotRecipe} from "@/library/slots/slotModel";

import {recipes} from "./data";

/** Three recipes on the machine's own A, B and C, already written. */
const slots = [recipes[0], recipes[1], recipes[7]].map(snapshotRecipe);
const record = {...emptySlotRecord(), drafts: slots, written: {at: Date.now() - 86_400_000, slots}};

export class SlotDatabase {
    read() { return record; }
    subscribe() { return () => {}; }
    assign() {}
    setScaleEnabled() {}
    clear() {}
}
