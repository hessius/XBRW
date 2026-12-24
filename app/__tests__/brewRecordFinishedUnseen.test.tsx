import React from "react";
import {fireEvent, screen} from "@testing-library/react-native";

import BrewRecord, {type RecipeLookup} from "@/app/brewRecord";
import {HANDOFF_TARGETS} from "@/library/brew/handoff/targets";
import {brewRecordFixture, type BrewRecordOpenResult} from "@/test-utils/brewRecordMocks";
import {renderWithProviders} from "@/test-utils/render";
import type {StoredBrew} from "@/library/BrewDatabase";

const mockFinishUnseen = jest.fn();
let mockFinish: string | undefined;
let mockOpened: BrewRecordOpenResult = null;

jest.mock("expo-router", () => ({
    router: {push: jest.fn(), back: jest.fn()},
    useLocalSearchParams: () => ({id: "brew-1", finish: mockFinish}),
    useNavigation: () => ({setOptions: jest.fn()})
}));

jest.mock("@/hooks/useSetting", () => {
    const mockSettings = jest.requireActual<typeof import("@/test-utils/settingsMock")>(
        "@/test-utils/settingsMock"
    );
    return mockSettings.settingsMock();
});

jest.mock("@/hooks/useBrewHistory", () => {
    const mocks = jest.requireActual<typeof import("@/test-utils/brewRecordMocks")>(
        "@/test-utils/brewRecordMocks"
    );
    return mocks.createBrewHistoryMock({
        brews: () => [],
        opened: () => mockOpened,
        judgementStore: () => ({judge: jest.fn(), finishUnseen: mockFinishUnseen})
    });
});

const plan = [1, 2].map((pourNumber) => ({
    pourNumber, volume: 120, temperature: 92, flowRate: 35,
    agitation: 0, pourPattern: 1, pauseTime: 10
})) as unknown as StoredBrew["plan"];
const lost: StoredBrew = {
    ...brewRecordFixture, outcome: "lostContact", plan, endedAt: 2000,
    waterTotal: 0, cupTotal: 0, heldSeconds: 0, hasStream: false
};
const lookup: RecipeLookup = {getRecipe: () => null};
const [target] = HANDOFF_TARGETS;

beforeEach(() => {
    mockFinishUnseen.mockClear();
    mockFinish = undefined;
    mockOpened = {record: lost, samples: []};
});

describe("a record of a brew that lost contact", () => {
    it("saves the answer, then shows planned figures and offers the handoff", async () => {
        await renderWithProviders(<BrewRecord recipeLookup={lookup} />);
        expect(screen.queryByLabelText(target.buttonLabel)).toBeNull();

        await fireEvent.press(screen.getByLabelText("Did it finish?"));
        await fireEvent.changeText(screen.getByTestId("unseen-cup-field"), "205,5");
        await fireEvent.press(screen.getByTestId("unseen-yes"));

        expect(mockFinishUnseen).toHaveBeenCalledWith("brew-1", {cup: 205.5});
        expect(screen.getByLabelText(target.buttonLabel)).toBeTruthy();
        expect(screen.getByText("LOST CONTACT · WATER AND TIME PLANNED")).toBeTruthy();
        expect(screen.getByLabelText("Change cup weight")).toBeTruthy();
    });

    it("asks straight away when the brew screen sent the user here", async () => {
        mockFinish = "1";
        await renderWithProviders(<BrewRecord recipeLookup={lookup} />);
        await fireEvent.press(screen.getByTestId("unseen-no"));
        expect(mockFinishUnseen).toHaveBeenCalledWith("brew-1", null);
        expect(screen.queryByLabelText(target.buttonLabel)).toBeNull();
    });

    it("will not save a weight that is not one", async () => {
        mockFinish = "1";
        await renderWithProviders(<BrewRecord recipeLookup={lookup} />);
        await fireEvent.changeText(screen.getByTestId("unseen-cup-field"), "0");
        await fireEvent.press(screen.getByTestId("unseen-yes"));
        expect(mockFinishUnseen).not.toHaveBeenCalled();
    });

    it("does not ask about a brew the app saw end", async () => {
        mockFinish = "1";
        mockOpened = {record: {...lost, outcome: "done"}, samples: []};
        await renderWithProviders(<BrewRecord recipeLookup={lookup} />);
        expect(screen.queryByLabelText("Did it finish?")).toBeNull();
        expect(screen.queryByTestId("unseen-yes")).toBeNull();
    });
});
