import React from "react";
import {fireEvent, screen, within} from "@testing-library/react-native";
import {Dimensions, StyleSheet} from "react-native";
import {Text} from "tamagui";

import QuickEditPanel from "@/components/QuickEditPanel";
import {accents, palette, resolveAppearance} from "@/constants/colors";
import {AppearanceScope} from "@/hooks/useAppearance";
import {THEME_IDS} from "@/library/appearance";
import {contrast} from "@/test-utils/contrast";
import Pour from "@/library/Pour";
import Recipe, {CUP_TYPE, GRINDER_OFF_VALUE} from "@/library/Recipe";
import type {QuickEditAdjustments} from "@/library/quickEdit";
import type {TemperatureUnit} from "@/library/units";
import {renderWithProviders} from "@/test-utils/render";

const DEFAULT_WINDOW = {fontScale: 1, height: 852, scale: 3, width: 393};

function mockWindowFontScale(fontScale: number): void {
    const window = {...DEFAULT_WINDOW, fontScale};
    Dimensions.set({screen: window, window});
}

type CoffeeRecipeOptions = {
    dosage?: number;
    ratio?: number;
    grindSize?: number;
    grinder?: boolean;
};

function coffeeRecipe(options: CoffeeRecipeOptions = {}): Recipe {
    const recipe = new Recipe();
    recipe.cupType = CUP_TYPE.XPOD;
    recipe.dosage = options.dosage ?? 20;
    recipe.ratio = options.ratio ?? 16;
    recipe.grindSize = options.grindSize ?? 65;
    recipe.grinder = options.grinder ?? true;
    recipe.pours = [
        new Pour(1, 80, 88, 30, 0, 0, 20),
        new Pour(2, 120, 88, 30, 0, 0, 10),
        new Pour(3, 120, 90, 30, 0, 0, 0)
    ];
    return recipe;
}

function teaRecipe(): Recipe {
    const recipe = coffeeRecipe();
    recipe.cupType = CUP_TYPE.TEA;
    recipe.dosage = 5;
    recipe.ratio = 18;
    recipe.pours = [new Pour(1, 90, 88, 40, 0, 0, 0)];
    return recipe;
}

async function draw(
    adjustments: QuickEditAdjustments = {},
    recipe: Recipe = coffeeRecipe(),
    onChange = jest.fn(),
    temperatureUnit: TemperatureUnit = "C"
) {
    const rendered = await renderWithProviders(
        <QuickEditPanel recipe={recipe} adjustments={adjustments}
                        accent={palette.brand} temperatureUnit={temperatureUnit}
                        onChange={onChange}/>
    );
    return {onChange, ...rendered};
}

describe("QuickEditPanel", () => {
    beforeEach(() => {
        mockWindowFontScale(1);
    });

    it("offers sorted coffee dose shortcuts with gram labels and selected state", async () => {
        await draw({dose: 18}, coffeeRecipe({dosage: 17}));
        const chips = within(screen.getByTestId("quick-edit-dose-presets")).getAllByRole("button");
        expect(chips.map(chip => chip.props.accessibilityLabel)).toEqual([
            "Quick edit dose 15 grams", "Quick edit dose 17 grams",
            "Quick edit dose 18 grams", "Quick edit dose 20 grams"
        ]);
        expect(screen.getByLabelText("Quick edit dose 18 grams").props.accessibilityState)
            .toEqual({selected: true});
        expect(screen.queryByText(/SAVE AS/)).toBeNull();
    });

    it("walks a half-point ratio in halves, so it can come back to the recipe's", async () => {
        const {onChange} = await draw({}, coffeeRecipe({ratio: 14.5}));
        await fireEvent.press(screen.getByLabelText("Increase Quick edit ratio"));
        expect(onChange).toHaveBeenLastCalledWith({ratio: 15});
    });

    it("keeps whole steps on a whole-number ratio", async () => {
        const {onChange} = await draw({}, coffeeRecipe({ratio: 16}));
        await fireEvent.press(screen.getByLabelText("Increase Quick edit ratio"));
        expect(onChange).toHaveBeenLastCalledWith({ratio: 17});
    });

    it("preserves other knobs and removes dose when its own shortcut is selected", async () => {
        const {onChange} = await draw({dose: 18, grind: 60}, coffeeRecipe({dosage: 17}));
        await fireEvent.press(screen.getByLabelText("Quick edit dose 20 grams"));
        expect(onChange).toHaveBeenLastCalledWith({dose: 20, grind: 60});
        await fireEvent.press(screen.getByLabelText("Quick edit dose 17 grams"));
        expect(onChange).toHaveBeenLastCalledWith({grind: 60});
    });

    it("refreshes its own shortcut after an in-place source edit", async () => {
        const recipe = coffeeRecipe({dosage: 17});
        const {rerender} = await draw({}, recipe);
        recipe.dosage = 19;
        await rerender(<QuickEditPanel recipe={recipe} adjustments={{}} accent={palette.brand}
            temperatureUnit="C" onChange={jest.fn()}/>);
        expect(screen.queryByLabelText("Quick edit dose 17 grams")).toBeNull();
        expect(screen.getByLabelText("Quick edit dose 19 grams").props.accessibilityState)
            .toEqual({selected: true});
    });

    it("does not offer coffee dose shortcuts for tea", async () => {
        await draw({}, teaRecipe());
        expect(screen.queryByTestId("quick-edit-dose-presets")).toBeNull();
    });

    it.each(THEME_IDS.flatMap(theme =>
        (["original", "themed"] as const).map(recipeColours => ({theme, recipeColours}))
    ))("keeps selected shortcuts readable in $theme/$recipeColours", async choice => {
        const accent = accents.coffee[0];
        const appearance = resolveAppearance(choice);
        await renderWithProviders(<AppearanceScope choice={choice}>
            <QuickEditPanel recipe={coffeeRecipe()} adjustments={{dose: 18}} accent={accent}
                temperatureUnit="C" onChange={jest.fn()}/>
        </AppearanceScope>);
        const chip = screen.getByLabelText("Quick edit dose 18 grams");
        const fill = appearance.recipe(accent).fill;
        expect(chip).toHaveStyle({backgroundColor: fill, height: 44});
        expect(contrast(StyleSheet.flatten(within(chip).getByText("18 g").props.style).color, fill))
            .toBeGreaterThanOrEqual(4.5);
    });

    it("reports dose changes as deviations from the saved recipe", async () => {
        const {onChange} = await draw();

        await fireEvent.press(screen.getByLabelText("Increase Quick edit dose"));

        expect(onChange).toHaveBeenCalledWith({dose: 21});
    });

    it("reports ratio changes as deviations from the saved recipe", async () => {
        const {onChange} = await draw();

        await fireEvent.press(screen.getByLabelText("Increase Quick edit ratio"));

        expect(onChange).toHaveBeenCalledWith({ratio: 17});
    });

    it("reports grind changes and shows grinder off as OFF", async () => {
        const {onChange, rerender} = await draw({grind: 80});

        await fireEvent.press(screen.getByLabelText("Increase Quick edit grind"));

        expect(onChange).toHaveBeenCalledWith({grind: GRINDER_OFF_VALUE});

        await rerender(
            <QuickEditPanel recipe={coffeeRecipe()} adjustments={{grind: GRINDER_OFF_VALUE}}
                            accent={palette.brand} temperatureUnit="C" onChange={onChange}/>
        );

        expect(screen.getByText("OFF")).toBeTruthy();
    });

    it("reports temperature offset changes", async () => {
        const {onChange} = await draw();

        await fireEvent.press(screen.getByLabelText("Increase Temperature offset"));

        expect(onChange).toHaveBeenCalledWith({tempOffset: 1});
    });

    it.each([
        ["dose", {dose: 21}, "Increase Quick edit dose", "Decrease Quick edit dose"],
        ["ratio", {ratio: 17}, "Increase Quick edit ratio", "Decrease Quick edit ratio"],
        ["grind", {grind: 66}, "Increase Quick edit grind", "Decrease Quick edit grind"],
        ["tempOffset", {tempOffset: 1}, "Increase Temperature offset", "Decrease Temperature offset"],
    ] as const)("removes %s when it returns to the saved value", async (
        key, adjustments, action, restoreAction
    ) => {
        const recipe = coffeeRecipe();
        const {onChange, rerender} = await draw({}, recipe);

        await fireEvent.press(screen.getByLabelText(action));
        expect(onChange).toHaveBeenCalledWith(adjustments);

        await rerender(
            <QuickEditPanel recipe={recipe} adjustments={adjustments}
                            accent={palette.brand} temperatureUnit="C" onChange={onChange}/>
        );
        await fireEvent.press(screen.getByLabelText(restoreAction));
        await fireEvent.press(screen.getByLabelText(restoreAction));

        const emitted = onChange.mock.calls.at(-1)?.[0] ?? {};
        expect(Object.keys(emitted)).not.toContain(key);
    });

    it("hides ratio for tea and shows it for coffee", async () => {
        const {rerender} = await draw({}, teaRecipe());

        expect(screen.queryByLabelText("Quick edit ratio, 18")).toBeNull();

        await rerender(
            <QuickEditPanel recipe={coffeeRecipe()} adjustments={{}}
                            accent={palette.brand} temperatureUnit="C" onChange={jest.fn()}/>
        );

        expect(screen.getByLabelText("Quick edit ratio, 16")).toBeTruthy();
    });

    it("hides grind for tea and shows it for coffee", async () => {
        const {rerender} = await draw({}, teaRecipe());

        expect(screen.queryByLabelText(/Quick edit grind/)).toBeNull();

        await rerender(
            <QuickEditPanel recipe={coffeeRecipe()} adjustments={{}}
                            accent={palette.brand} temperatureUnit="C" onChange={jest.fn()}/>
        );

        expect(screen.getByLabelText("Quick edit grind, 65")).toBeTruthy();
    });

    it.each([
        [{tempOffset: 2}, "Temperature offset, +2 °C"],
        [{}, "Temperature offset, 0 °C"],
        [{tempOffset: -3}, "Temperature offset, -3 °C"]
    ] as const)("shows signed temperature offset %#", async (adjustments, label) => {
        await draw(adjustments);

        expect(screen.getByLabelText(label)).toBeTruthy();
    });

    it("shows the temperature baseline from the saved recipe", async () => {
        await draw();

        expect(screen.getByTestId("quick-edit-temperature-baseline"))
            .toHaveTextContent(/88, 88, 90 °C/);
    });

    it("says nothing about the recipe's dose until the dose is adjusted", async () => {
        await draw({}, coffeeRecipe({dosage: 18}));

        expect(screen.queryByTestId("quick-edit-dose-baseline")).toBeNull();
    });

    it("says what the recipe's dose was once it has been adjusted", async () => {
        await draw({dose: 20}, coffeeRecipe({dosage: 18}));

        expect(screen.getByTestId("quick-edit-dose-baseline"))
            .toHaveTextContent("recipe 18 g");
    });

    it("says what the recipe's grind was once it has been adjusted", async () => {
        await draw({grind: 70}, coffeeRecipe({grinder: true, grindSize: 65}));

        expect(screen.getByTestId("quick-edit-grind-baseline"))
            .toHaveTextContent("recipe 65");
    });

    it("shows Fahrenheit temperatures and stores the canonical positive offset", async () => {
        const {onChange} = await draw({tempOffset: 1}, coffeeRecipe(), jest.fn(), "F");

        expect(screen.getByTestId("quick-edit-temperature-baseline"))
            .toHaveTextContent(/190, 190, 194 °F/);
        expect(screen.getByLabelText("Temperature offset, +2 °F")).toBeTruthy();

        await fireEvent.press(screen.getByLabelText("Increase Temperature offset"));

        expect(onChange).toHaveBeenCalledWith({tempOffset: 2});
    });

    it("shows Fahrenheit negative offsets as differences, not absolute temperatures", async () => {
        const {onChange} = await draw({tempOffset: -1}, coffeeRecipe(), jest.fn(), "F");

        expect(screen.getByLabelText("Temperature offset, -2 °F")).toBeTruthy();

        await fireEvent.press(screen.getByLabelText("Decrease Temperature offset"));

        expect(onChange).toHaveBeenCalledWith({tempOffset: -2});
    });

    it("reserves the baseline line on every row, adjusted or not", async () => {
        await draw();

        // Four knobs, four slots, with only TEMP OFFSET's line in one of them.
        // The slot is held open so that moving a knob cannot shift the rows
        // below it out from under the finger that moved it.
        const slots = screen.getAllByTestId("quick-edit-baseline-slot");
        expect(slots).toHaveLength(4);
        for (const slot of slots) {
            const style = StyleSheet.flatten(slot.props.style) ?? {};
            expect((style as {minHeight?: number}).minHeight).toBe(16);
        }
        expect(screen.queryByTestId("quick-edit-dose-baseline")).toBeNull();
    });

    it("explains dose and ratio volume rescaling", async () => {
        const {rerender} = await draw({dose: 18});

        expect(screen.getByTestId("quick-edit-explainer"))
            .toHaveTextContent("Stage volumes rescale to 288 ml to match the new dose.");

        await rerender(
            <QuickEditPanel recipe={coffeeRecipe()} adjustments={{ratio: 17}}
                            accent={palette.brand} temperatureUnit="C" onChange={jest.fn()}/>
        );

        expect(screen.getByTestId("quick-edit-explainer"))
            .toHaveTextContent("Stage volumes rescale to 340 ml to match the new ratio.");
    });

    it("omits the explainer for grind and temperature changes", async () => {
        const {rerender} = await draw({grind: 66});

        expect(screen.queryByTestId("quick-edit-explainer")).toBeNull();

        await rerender(
            <QuickEditPanel recipe={coffeeRecipe()} adjustments={{tempOffset: 2}}
                            accent={palette.brand} temperatureUnit="C" onChange={jest.fn()}/>
        );

        expect(screen.queryByTestId("quick-edit-explainer")).toBeNull();
    });

    it("surfaces problems and reports brewability through the render prop", async () => {
        await renderWithProviders(
            <QuickEditPanel recipe={coffeeRecipe()} adjustments={{ratio: 100}}
                            accent={palette.brand} temperatureUnit="C" onChange={jest.fn()}
                            renderBrewAction={({brewable}) => (
                                <Text testID="host-brewable">
                                    {brewable ? "brewable" : "blocked"}
                                </Text>
                            )}/>
        );

        expect(screen.getByTestId("quick-edit-problems"))
            .toHaveTextContent(/Stage 1 pours/);
        expect(screen.getByTestId("host-brewable")).toHaveTextContent("blocked");
    });

    it("shows quick edit problems in the selected temperature unit", async () => {
        const recipe = coffeeRecipe();
        recipe.pours[0].temperature = 38;

        await draw({}, recipe, jest.fn(), "F");

        expect(screen.getByTestId("quick-edit-problems"))
            .toHaveTextContent(/Stage 1 brews at 100 F\. The range is 102-210 F\./);
    });

    it("reports brewable when there are no problems", async () => {
        await renderWithProviders(
            <QuickEditPanel recipe={coffeeRecipe()} adjustments={{grind: 66}}
                            accent={palette.brand} temperatureUnit="C" onChange={jest.fn()}
                            renderBrewAction={({brewable}) => (
                                <Text testID="host-brewable">
                                    {brewable ? "brewable" : "blocked"}
                                </Text>
                            )}/>
        );

        expect(screen.queryByTestId("quick-edit-problems")).toBeNull();
        expect(screen.getByTestId("host-brewable")).toHaveTextContent("brewable");
    });

    it("resets every adjustment", async () => {
        const {onChange} = await draw({
            dose: 18,
            ratio: 15,
            grind: 66,
            tempOffset: -2
        });

        await fireEvent.press(screen.getByLabelText("Reset quick edits"));

        expect(onChange).toHaveBeenCalledWith({});
    });
});

describe("QuickEditPanel on a wide screen", () => {
    const panel = (twoColumns: boolean) => (
        <QuickEditPanel recipe={coffeeRecipe()} adjustments={{}} accent={accents.coffee[0]}
                        temperatureUnit="C" twoColumns={twoColumns} onChange={() => {}}/>
    );

    it("stands its knobs in two columns, and keeps them when it folds", async () => {
        const view = await renderWithProviders(panel(true));
        const parent = () => StyleSheet.flatten(
            screen.getByTestId("quick-edit-amounts").parent?.props.style);
        expect(parent().flexDirection).toBe("row");
        expect(within(screen.getByTestId("quick-edit-amounts")).getByText("RATIO")).toBeTruthy();
        expect(within(screen.getByTestId("quick-edit-grind-and-heat")).getByText("TEMP OFFSET"))
            .toBeTruthy();
        await view.rerender(panel(false));
        expect(parent().flexDirection).toBe("column");
    });
});
