import {fireEvent, screen} from "@testing-library/react-native";
import React from "react";

import HomeHeader from "@/components/HomeHeader";
import MachineTabs, {buttonsThatFit} from "@/components/MachineTabs";
import {themeSwatch} from "@/constants/colors";
import type {SavedMachine} from "@/library/machine/savedMachines";
import {renderWithProviders} from "@/test-utils/render";

let mockRuns: {run: {machineId: string; phase: {name: string}}}[] = [];
jest.mock("@/hooks/useLiveBrew", () => ({useLiveBrews: () => mockRuns}));
beforeEach(() => { mockRuns = []; });

const machine = (id: string, theme?: SavedMachine["theme"]): SavedMachine => ({
    id, label: id, theme, model: "studio", modelString: "", advertisedName: "", serial: ""
});
const machines = [machine("Kitchen"), machine("Bar", "blue"), machine("Office"), machine("Shop")];

function props(overrides = {}) {
    return {machines, activeId: "Bar", onChoose: jest.fn(), onOpenList: jest.fn(), ...overrides};
}

async function layout(width: number) {
    await fireEvent(screen.getByTestId("machine-tabs"), "layout", {nativeEvent: {layout: {width}}});
}

it("names the machine in use and switches to another in one tap", async () => {
    const given = props({machines: machines.slice(0, 2)});
    await renderWithProviders(<MachineTabs {...given} fontSize={28}/>);

    expect(screen.getByTestId("machine-tabs-name")).toHaveTextContent("BAR");
    expect(screen.queryByLabelText("Switch to Bar")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Switch to Kitchen"));
    expect(given.onChoose).toHaveBeenCalledWith("Kitchen");
    await fireEvent.press(screen.getByLabelText("Bar, machine in use"));
    expect(given.onOpenList).toHaveBeenCalledTimes(1);
});

it("rings a machine that is brewing, and not one whose brew is over", async () => {
    mockRuns = [{run: {machineId: "Kitchen", phase: {name: "pouring"}}},
                {run: {machineId: "Bar", phase: {name: "done"}}}];
    const two = machines.slice(0, 2);
    const view = await renderWithProviders(<MachineTabs {...props({machines: two})} fontSize={28}/>);
    expect(screen.getByLabelText("Switch to Kitchen, brewing")).toBeTruthy();
    expect(screen.getAllByTestId("machine-tab-brewing")).toHaveLength(1);
    await view.rerender(<MachineTabs {...props({machines: two, activeId: "Kitchen"})} fontSize={28}/>);
    expect(screen.getByLabelText("Switch to Bar")).toBeTruthy();
    expect(screen.queryByTestId("machine-tab-brewing")).toBeNull();
});

it("fills a button with its machine's own theme", async () => {
    await renderWithProviders(<MachineTabs {...props({activeId: "Kitchen"})} fontSize={28}/>);
    expect(JSON.stringify(screen.toJSON())).toContain(themeSwatch("blue").fill);
});

it("puts machines there is no room for behind a last button", async () => {
    const given = props();
    await renderWithProviders(<MachineTabs {...given} fontSize={28}/>);
    await layout(229);

    expect(screen.getByLabelText("Switch to Kitchen")).toBeTruthy();
    expect(screen.queryByLabelText("Switch to Office")).toBeNull();
    await fireEvent.press(screen.getByLabelText("2 more machines"));
    expect(given.onOpenList).toHaveBeenCalledTimes(1);

    await layout(600);
    expect(screen.getByLabelText("Switch to Office")).toBeTruthy();
    expect(screen.queryByLabelText(/more machine/)).toBeNull();
});

it("keeps one button on the narrowest phone, and none once scrolled", () => {
    expect(buttonsThatFit(156)).toBe(1);
    expect(buttonsThatFit(97)).toBe(0);
});

it("draws only the name on a short rail", async () => {
    await renderWithProviders(<MachineTabs {...props()} vertical most={0} fontSize={17}/>);
    expect(screen.getByLabelText("Bar, machine in use")).toBeTruthy();
    expect(screen.queryByLabelText(/^Switch to|more machine/)).toBeNull();
});

it("takes the wordmark's place in the header only when given machines", async () => {
    const header = {count: 7, collapsed: false, onScan: jest.fn(), onImport: jest.fn(), onNew: jest.fn(),
        onSettings: jest.fn()};
    const {unmount} = await renderWithProviders(<HomeHeader {...header}/>);
    expect(screen.getByLabelText("XBRW++")).toBeTruthy();
    unmount();

    await renderWithProviders(<HomeHeader {...header} tabs={props()}/>);
    expect(screen.queryByLabelText("XBRW++")).toBeNull();
    expect(screen.getByLabelText("Bar, machine in use")).toBeTruthy();
});
