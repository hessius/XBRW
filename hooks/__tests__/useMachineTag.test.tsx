import {act, renderHook} from "@testing-library/react-native";

import {useMachineTag} from "@/hooks/useMachineTag";
import {sharedSettings} from "@/hooks/useSetting";
import {serialiseSavedMachines, type SavedMachine} from "@/library/machine/savedMachines";
import {Providers} from "@/test-utils/render";

jest.mock("@/hooks/useSetting", () =>
    jest.requireActual("@/test-utils/settingsMock").settingsMock());

const machine = (id: string, label: string): SavedMachine => ({
    id, label, model: "studio", modelString: "", advertisedName: "", serial: ""
});

function save(...machines: SavedMachine[]): void {
    sharedSettings().set("savedMachines", serialiseSavedMachines(machines));
    sharedSettings().set("machineDeviceId", "A");
}

it("names the machine in use, or the one asked for", async () => {
    save(machine("A", "Kitchen"), machine("B", "Bar"));
    const {result} = await renderHook(() => [useMachineTag(), useMachineTag("B")], {wrapper: Providers});
    expect(result.current.map((tag) => tag?.name)).toEqual(["Kitchen", "Bar"]);
});

it("keeps naming the machine a run was on after another is chosen", async () => {
    save(machine("A", "Kitchen"), machine("B", "Bar"));
    const {result} = await renderHook(() => useMachineTag("A"), {wrapper: Providers});
    await act(async () => { sharedSettings().set("machineDeviceId", "B"); });
    expect(result.current?.name).toBe("Kitchen");
});

it("says nothing with one saved, or for a machine that is gone", async () => {
    save(machine("A", "Kitchen"));
    const one = await renderHook(() => useMachineTag(), {wrapper: Providers});
    expect(one.result.current).toBeUndefined();

    save(machine("A", "Kitchen"), machine("B", "Bar"));
    const gone = await renderHook(() => [useMachineTag("C"), useMachineTag("")], {wrapper: Providers});
    expect(gone.result.current).toEqual([undefined, undefined]);
});
