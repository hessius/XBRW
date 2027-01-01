/**
 * The columns with their real stacks and settings, over stand-in screens: what
 * one column does must stay in it.
 */
import {act, fireEvent, render, within} from "@testing-library/react-native";
import React from "react";
import {Text} from "react-native";

import MachineColumns from "@/components/MachineColumns";
import {sharedSettings} from "@/hooks/useSetting";
import {serialiseSavedMachines} from "@/library/machine/savedMachines";
import {columnsState} from "@/library/panes/columnsState";
import {Providers} from "@/test-utils/render";

jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
    __esModule: true, default: () => mockSize
}));
jest.mock("@/hooks/useSetting", () => {
    const {Settings} = jest.requireActual("@/library/Settings");
    const actual = jest.requireActual("@/hooks/useSetting");
    const rows = new Map<string, string>();
    const store = new Settings({
        read: (key: string) => rows.get(key) ?? null,
        write: (key: string, value: string) => { rows.set(key, value); }
    });
    return {
        ...actual,
        sharedSettings: () => store,
        useSetting: (key: string, given?: unknown) => {
            const {usePane} = jest.requireActual("@/hooks/usePane");
            // eslint-disable-next-line react-hooks/rules-of-hooks
            return actual.useSetting(key, given ?? usePane()?.settings ?? store);
        }
    };
});
jest.mock("@/hooks/useMachine", () => ({
    putMachineInUse: (id: string) => {
        jest.requireActual("@/library/machine/savedMachineSettings")
            .activateSavedMachine(jest.requireMock("@/hooks/useSetting").sharedSettings(), id);
    }
}));
jest.mock("@/components/LiveBrewBar", () => () => null);
jest.mock("@/library/panes/screens", () => {
    const React = jest.requireActual("react");
    const {Text} = jest.requireActual("react-native");
    const {useScreenRouter} = jest.requireActual("@/hooks/useScreenRouter");
    const {useRouteParams} = jest.requireActual("@/hooks/useRouteParams");
    const {useScreenSize} = jest.requireActual("@/hooks/useScreenSize");
    const {useSetting} = jest.requireMock("@/hooks/useSetting");
    const {useAppearance} = jest.requireActual("@/hooks/useAppearance");
    function Home() {
        const router = useScreenRouter();
        const [id] = useSetting("machineDeviceId");
        const {width} = useScreenSize();
        const {themedBy} = useAppearance();
        return <>
            <Text>{`Home of ${id}, ${width} wide, theme ${themedBy}`}</Text>
            <Text onPress={() => router.push({pathname: "/editRecipe", params: {recipeJSON: "50% & more"}})}>Edit</Text>
        </>;
    }
    function Edit() {
        const router = useScreenRouter();
        const {recipeJSON} = useRouteParams();
        const [count, setCount] = React.useState(0);
        return <>
            <Text>{`Editing ${recipeJSON}, ${count} changes`}</Text>
            <Text onPress={() => setCount(count + 1)}>Change</Text>
            <Text onPress={() => router.back()}>Back</Text>
        </>;
    }
    return {paneScreens: [{name: "index", load: () => Home}, {name: "editRecipe", load: () => Edit}]};
});

let mockSize = {width: 1376, height: 1032, scale: 2, fontScale: 1};
const show = <Providers><MachineColumns><Text>The app alone</Text></MachineColumns></Providers>;
const settings = () => sharedSettings();

function save(...ids: string[]): void {
    settings().set("savedMachines", serialiseSavedMachines(ids.map((id) => ({
        id, label: id, model: "studio", modelString: "", advertisedName: "", serial: "",
        ...(id === "B" ? {theme: "light" as const} : {})
    }))));
    settings().set("machineDeviceId", ids[0]);
}

beforeEach(() => {
    mockSize = {width: 1376, height: 1032, scale: 2, fontScale: 1};
    save("A", "B", "C");
    settings().set("machinesSideBySide", true);
});

const column = (view: Awaited<ReturnType<typeof render>>, id: string) =>
    within(view.getByTestId(`machine-column-${id}`, {includeHiddenElements: true}));

describe("machine columns", () => {
    it("leave the app alone until they are asked for, fit and have two machines", async () => {
        settings().set("machinesSideBySide", false);
        const view = await render(show);
        expect(view.getByText("The app alone")).toBeTruthy();
        expect(columnsState()).toMatchObject({room: 4, open: false, shown: []});
        await act(async () => { settings().set("machinesSideBySide", true); });
        expect(view.queryByText("The app alone")).toBeNull();
        await act(async () => { save("A"); });
        expect(view.getByText("The app alone")).toBeTruthy();
    });

    it("do not open on a phone", async () => {
        mockSize = {...mockSize, width: 393, height: 852};
        const view = await render(show);
        expect(view.getByText("The app alone")).toBeTruthy();
    });

    it("give each machine its own size, machine in use and theme", async () => {
        const view = await render(show);
        const each = 1376 / 3;
        expect(column(view, "A").getByText(`Home of A, ${each} wide, theme null`)).toBeTruthy();
        expect(column(view, "B").getByText(`Home of B, ${each} wide, theme B`)).toBeTruthy();
        expect(columnsState()).toMatchObject({open: true, shown: ["A", "B", "C"], inUse: "A"});
    });

    it("move one stack at a time, and put the machine moved to use", async () => {
        const view = await render(show);
        await fireEvent.press(column(view, "B").getByText("Edit"));
        expect(column(view, "B").getByText("Editing 50% & more, 0 changes")).toBeTruthy();
        expect(column(view, "A").queryByText(/Editing/)).toBeNull();
        expect(settings().get("machineDeviceId")).toBe("B");
        expect(columnsState().inUse).toBe("B");
        await fireEvent.press(column(view, "B").getByText("Back"));
        expect(column(view, "B").queryByText(/Editing/)).toBeNull();
    });

    it("keep what is open when the window narrows, and when only one is asked for", async () => {
        const view = await render(show);
        await fireEvent.press(column(view, "C").getByText("Edit"));
        await fireEvent.press(column(view, "C").getByText("Change"));
        await act(async () => { settings().set("machineDeviceId", "A"); });
        mockSize = {...mockSize, width: 500};
        await view.rerender(<Providers><MachineColumns><Text>The app alone</Text></MachineColumns></Providers>);
        expect(columnsState().shown).toEqual(["A"]);
        mockSize = {...mockSize, width: 1376};
        await act(async () => { settings().set("machinesSideBySide", false); });
        expect(columnsState().shown).toEqual(["A"]);
        await act(async () => { settings().set("machinesSideBySide", true); });
        expect(columnsState().shown).toEqual(["A", "B", "C"]);
        expect(column(view, "C").getByText("Editing 50% & more, 1 changes")).toBeTruthy();
    });

    it("say nothing about themselves once they are gone", async () => {
        const view = await render(show);
        await view.unmount();
        expect(columnsState()).toMatchObject({open: false, shown: [], room: 0});
    });
});
