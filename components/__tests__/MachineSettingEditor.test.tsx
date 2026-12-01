import React from "react";
import {fireEvent, screen} from "@testing-library/react-native";
import {renderWithProviders} from "@/test-utils/render";
import MachineSettingEditor from "@/components/MachineSettingEditor";
import type {SettingEditorState} from "@/library/machine/controlModel";

it("never guesses missing numeric values, limits or units and renders busy fields read-only", async () => {
    const change = jest.fn();
    const read = jest.fn();
    const props = {
        draft: {id: "pourRadius", proposal: null} as SettingEditorState, policy: {},
        reading: "unavailable" as const, current: null,
        editable: true, canApply: false, pending: false, applied: false,
        unavailable: null, error: null, recoverable: false, reconnectable: false, onReconnect: jest.fn(),
        onChange: change, onChooseCurrent: jest.fn(), onRead: read, onApply: jest.fn(), onRecover: jest.fn()
    };
    const view = await renderWithProviders(<MachineSettingEditor {...props}/>);
    expect(screen.queryByLabelText("Increase Pour radius")).toBeNull();
    expect(screen.getByText(/No physical unit has been qualified/)).toBeTruthy();
    expect(screen.getByRole("button", {name: "Apply"})).toBeDisabled();
    await fireEvent.press(screen.getByRole("button", {name: "Read current value"}));
    expect(read).toHaveBeenCalledTimes(1);
    expect(change).not.toHaveBeenCalled();
    await view.rerender(<MachineSettingEditor {...props}
        draft={{id: "pourRadius", proposal: 2}} policy={{pourRadius: {min: 1, max: 3, step: 1}}}
        editable={false} pending/>);
    expect(screen.queryByLabelText("Increase Pour radius")).toBeNull();
    expect(screen.getByRole("button", {name: "Apply"})).toBeDisabled();
});

it("displays range bounds, seeds numeric Stepper from current reading, and shows proposed-change diff", async () => {
    const change = jest.fn();
    const apply = jest.fn();
    const props = {
        draft: {id: "pourRadius", proposal: null} as SettingEditorState,
        policy: {pourRadius: {min: 400, max: 1000, step: 20}},
        reading: "current" as const,
        current: 720,
        editable: true,
        canApply: false,
        pending: false,
        applied: false,
        unavailable: null,
        error: null,
        recoverable: false,
        reconnectable: false,
        onReconnect: jest.fn(),
        onChange: change,
        onRead: jest.fn(),
        onApply: apply,
        onRecover: jest.fn()
    };
    const view = await renderWithProviders(<MachineSettingEditor {...props}/>);
    expect(screen.getByTestId("setting-range-gauge")).toBeTruthy();
    expect(screen.getByText("MIN 400")).toBeTruthy();
    expect(screen.getByText("MAX 1000")).toBeTruthy();
    expect(screen.getAllByText("RANGE 400–1000 · STEP 20")).toHaveLength(2);
    expect(screen.queryByTestId("setting-proposal-diff")).toBeNull();
    expect(screen.getByRole("button", {name: "Apply"})).toBeDisabled();

    await fireEvent.press(screen.getByLabelText("Increase Pour radius"));
    expect(change).toHaveBeenCalledWith({id: "pourRadius", proposal: 740});

    await view.rerender(<MachineSettingEditor {...props} draft={{id: "pourRadius", proposal: 740}} canApply/>);
    expect(screen.getByTestId("setting-proposal-diff")).toBeTruthy();
    expect(screen.getByText("720 → 740")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", {name: "Apply"}));
    expect(apply).toHaveBeenCalledTimes(1);
});

it("offers only qualified water choices and leaves the physical-supply explanation visible before Apply", async () => {
    const change = jest.fn();
    const apply = jest.fn();
    await renderWithProviders(<MachineSettingEditor
        draft={{id: "waterSource", proposal: null}} policy={{waterSource: ["tank"]}}
        reading="current" current="tank" editable canApply={false} pending={false} applied={false}
        unavailable={null} error={null} recoverable={false} reconnectable={false} onReconnect={jest.fn()} onChange={change}
        onChooseCurrent={jest.fn()} onRead={jest.fn()} onApply={apply} onRecover={jest.fn()}/>);
    expect(screen.queryByRole("button", {name: "Plumbed supply"})).toBeNull();
    expect(screen.getByText(/actual connected water line/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", {name: "Tank"}));
    expect(change).toHaveBeenCalledWith({id: "waterSource", proposal: "tank"});
    expect(apply).not.toHaveBeenCalled();
});
