import React from "react";
import {screen, within} from "@testing-library/react-native";
import {Dimensions, PixelRatio} from "react-native";

import BrewFigures, {
    brewFigureAdjustmentMeasures,
    flowRowMinHeight
} from "@/components/BrewFigures";
import {FLOW_SPARKLINE_HEIGHT} from "@/components/FlowSparkline";
import {accents} from "@/constants/colors";
import {
    brewFigureAdjustmentColumnWidth,
    BREW_FIGURE_INTERNAL_GAP,
    BREW_FIGURE_ROW_GAP
} from "@/library/brew/figureGeometry";
import {DOTO_MAX_FONT_SCALE} from "@/library/dotoMetrics";
import {renderWithProviders} from "@/test-utils/render";

jest.mock("@/components/FlowSparkline", () => {
    const React = jest.requireActual<typeof import("react")>("react");
    const {View} = jest.requireActual<typeof import("react-native")>("react-native");
    const actual = jest.requireActual("@/components/FlowSparkline");
    return {
        __esModule: true,
        ...actual,
        default: () => (
            <View
                testID="flow-sparkline-path"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
            />
        )
    };
});

const TEST_ACCENT = accents.coffee[1];
const DEFAULT_CONTENT_WIDTH = 333;
const DEFAULT_WINDOW = {fontScale: 1, height: 852, scale: 3, width: 393};

function mockWindowFontScale(fontScale: number): void {
    const window = {...DEFAULT_WINDOW, fontScale};
    Dimensions.set({screen: window, window});
}

describe("BrewFigures", () => {
    it("keeps tea totals and temperature, not coffee grind, drawdown or delay", async () => {
        await renderWithProviders(
            <BrewFigures beverageKind="tea" contentWidth={333}
                         water={90} cup={85} seconds={126} accent={TEST_ACCENT}
                         grind={{kind: "off"}} drawdown={0} delay={0} drawdownRate={0}
                         inlineDrawdown
                         adjustments={{temperature: {offset: -2, temperatures: [88]}}}/>
        );
        for (const label of ["WATER", "CUP", "TIME", "90", "85", "2:06", "TEMP"]) {
            expect(screen.getByText(label)).toBeTruthy();
        }
        for (const label of ["GRIND", "OFF", "DRAWDOWN", "DELAY", "0:00"]) {
            expect(screen.queryByText(label)).toBeNull();
        }
        expect(screen.queryByTestId("figures-detail-slot")).toBeNull();
    });

    beforeEach(() => {
        mockWindowFontScale(1);
    });

    it("shows water, cup and time", async () => {
        const {getByText} = await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={182} cup={174} seconds={126} accent={TEST_ACCENT} />
        );
        expect(getByText("182")).toBeTruthy();
        expect(getByText("174")).toBeTruthy();
        expect(getByText("2:06")).toBeTruthy();
    });

    it("labels each figure", async () => {
        const {getByText} = await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={0} cup={0} seconds={0} accent={TEST_ACCENT} />
        );
        ["WATER", "CUP", "TIME"].forEach((label) => expect(getByText(label)).toBeTruthy());
    });

    it("renders the figure gaps the story budget uses", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={0} cup={0} seconds={0} accent={TEST_ACCENT} />
        );

        expect(screen.getByTestId("brew-figures")).toHaveStyle({gap: BREW_FIGURE_ROW_GAP});
        expect(screen.getByTestId("figures-water")).toHaveStyle({
            gap: BREW_FIGURE_INTERNAL_GAP
        });
    });

    it("rounds to whole units", async () => {
        // The scale reports tenths and they flicker. A readout that changes
        // every 100 ms is unreadable at this size.
        const {getByText} = await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={182.4} cup={173.6} seconds={5.9} accent={TEST_ACCENT} />
        );
        expect(getByText("182")).toBeTruthy();
        expect(getByText("174")).toBeTruthy();
        expect(getByText("0:05")).toBeTruthy();
    });

    it("pads the seconds", async () => {
        const {getByText} = await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={0} cup={0} seconds={65} accent={TEST_ACCENT} />
        );
        expect(getByText("1:05")).toBeTruthy();
    });

    it("breaks the bypass out beside the water, rather than folding it in", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={240} cup={200} seconds={196} accent="#8ab4f8" bypass={5} />
        );
        expect(screen.getByText("240")).toBeTruthy();
        expect(screen.getByText("+5")).toBeTruthy();
    });

    it("gives the drawdown its own smaller figure", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={240} cup={200} seconds={196} accent="#8ab4f8"
                         drawdown={22} />
        );
        expect(screen.getByText("DRAWDOWN")).toBeTruthy();
        expect(screen.getByText("0:22")).toBeTruthy();
        expect(screen.getByLabelText("Drawdown, 22 seconds")).toBeTruthy();
    });

    it("floors the drawdown rather than rounding it up", async () => {
        // A clock that shows 0:23 at 22.6 s is wrong for the same reason TIME
        // is floored. The figure arrives unrounded so that the floor here is
        // the only rounding it meets.
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={240} cup={200} seconds={196} accent="#8ab4f8"
                         drawdown={22.6} />
        );
        expect(screen.getByText("0:22")).toBeTruthy();
    });

    it("says nothing about a drawdown it has not been given", async () => {
        // A cancelled brew never drew down and an old record cannot say. 0:00
        // for either would invent a figure somebody might dial a grind by.
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={240} cup={200} seconds={196} accent="#8ab4f8" />
        );
        expect(screen.queryByTestId("figures-drawdown")).toBeNull();
        expect(screen.queryByTestId("figures-detail-slot")).toBeNull();
    });

    it("shows no badge without a bypass", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={240} cup={200} seconds={196} accent="#8ab4f8" />
        );
        expect(screen.queryByTestId("figures-bypass")).toBeNull();
    });

    it("shows the live rate with its sparkline", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH}
                water={120} cup={90} seconds={60} accent={TEST_ACCENT}
                flow={2.4} flowTail={[1, 2, 2.4, 2.2]}
            />
        );
        expect(screen.getByTestId("figures-flow")).toBeTruthy();
        expect(screen.getByText("FLOW")).toBeTruthy();
        expect(screen.getByText(/2\.4/)).toBeTruthy();
        expect(screen.getByLabelText("Flow, 2.4 grams per second")).toBeTruthy();
        expect(screen.getByTestId("flow-sparkline-path", {includeHiddenElements: true}))
            .toBeTruthy();
    });

    it("draws no flow row at all when there is no rate to report", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={0} cup={0} seconds={0} accent={TEST_ACCENT} />
        );
        expect(screen.queryByTestId("figures-flow")).toBeNull();
        expect(screen.queryByTestId("figures-flow-slot")).toBeNull();
    });

    it("draws the row without a sparkline when the tail is too short", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH}
                water={120} cup={90} seconds={60} accent={TEST_ACCENT}
                flow={2.4} flowTail={[2.4]}
            />
        );
        expect(screen.getByTestId("figures-flow")).toBeTruthy();
        expect(screen.queryByTestId("flow-sparkline-path", {includeHiddenElements: true}))
            .toBeNull();
    });

    it("shows the pour rate as the second flow figure", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH}
                water={120} cup={90} seconds={60} accent={TEST_ACCENT}
                flow={2.4} pourRate={3.1}
            />
        );
        expect(screen.getByText("FLOW")).toBeTruthy();
        expect(screen.getByText("2.4 G/S")).toBeTruthy();
        expect(screen.getByText("POUR 3.1 ML/S")).toBeTruthy();
        expect(screen.getByLabelText(
            "Flow, 2.4 grams per second, pouring 3.1 millilitres per second"
        )).toBeTruthy();
    });

    it("leaves the pour rate out when only the cup rate is known", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH}
                water={120} cup={90} seconds={60} accent={TEST_ACCENT}
                flow={2.4}
            />
        );
        expect(screen.getByText("FLOW")).toBeTruthy();
        expect(screen.getByText("2.4 G/S")).toBeTruthy();
        expect(screen.queryByText(/^POUR /)).toBeNull();
    });

    it("does not print negative-zero flow rates", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH}
                water={120} cup={90} seconds={60} accent={TEST_ACCENT}
                flow={-0.04} pourRate={-0.04}
            />
        );
        expect(screen.getByText("0.0 G/S")).toBeTruthy();
        expect(screen.getByText("POUR 0.0 ML/S")).toBeTruthy();
    });

    it("reserves the flow row height when asked", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH}
                water={120} cup={90} seconds={60} accent={TEST_ACCENT}
                reserveFlow
            />
        );
        expect(screen.getByTestId("figures-flow-slot"))
            .toHaveStyle({minHeight: flowRowMinHeight()});
        expect(screen.queryByTestId("figures-flow")).toBeNull();
    });

    it("reserves enough height for accessibility-scaled dot-matrix text", async () => {
        const scaleSpy = jest.spyOn(PixelRatio, "getFontScale").mockReturnValue(1.4);

        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH}
                water={120} cup={90} seconds={60} accent={TEST_ACCENT}
                reserveFlow
            />
        );

        const reserved = flowRowMinHeight();
        expect(screen.getByTestId("figures-flow-slot"))
            .toHaveStyle({minHeight: reserved});
        expect(reserved).toBeGreaterThan(FLOW_SPARKLINE_HEIGHT + 4);
        scaleSpy.mockRestore();
    });

    it("does not reserve the flow row height by default", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={120} cup={90} seconds={60} accent={TEST_ACCENT} />
        );
        expect(screen.queryByTestId("figures-flow-slot")).toBeNull();
    });

    it("says the live drawdown in the flow row, without a second row", async () => {
        // #294: a second row took its height from the stage ladder.
        const at = (extra: object) => (
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH}
                water={120} cup={90} seconds={60} accent={TEST_ACCENT}
                reserveFlow inlineDrawdown flow={2} pourRate={0} {...extra}
            />
        );
        const {rerender} = await renderWithProviders(at({}));
        expect(screen.getByText("POUR 0.0 ML/S")).toBeTruthy();

        await rerender(at({drawdown: 12, delay: 3}));

        const slot = within(screen.getByTestId("figures-flow-slot"));
        expect(slot.getByText("0:12")).toBeTruthy();
        expect(slot.getByText("+3")).toBeTruthy();
        expect(slot.getByText("2.0 G/S")).toBeTruthy();
        expect(slot.queryByText("POUR 0.0 ML/S")).toBeNull();
        expect(screen.queryByTestId("figures-detail-slot")).toBeNull();
        expect(screen.getByTestId("figures-flow-slot"))
            .toHaveStyle({minHeight: flowRowMinHeight()});
    });

    it("puts the average rate below drawdown in the three-column row", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH}
                water={240} cup={200} seconds={140} accent={TEST_ACCENT}
                drawdown={40} drawdownRate={2}
            />
        );
        expect(screen.getByText("0:40")).toBeTruthy();
        expect(screen.queryByTestId("figures-rate")).toBeNull();
        expect(screen.getByTestId("figures-detail-row").children).toHaveLength(3);
        expect(screen.getByText("2.0 G/S")).toBeTruthy();
        expect(screen.getByLabelText(
            "Drawdown, 40 seconds, average 2.0 grams per second"
        )).toBeTruthy();
    });

    it("leaves the drawdown badge out when there is no rate", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH}
                water={240} cup={200} seconds={140} accent={TEST_ACCENT}
                drawdown={40}
            />
        );
        expect(screen.queryByTestId("figures-drawdown-rate")).toBeNull();
    });

    it("orders the second-row figures by related columns", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH}
                water={240} cup={200} seconds={140} accent={TEST_ACCENT}
                drawdown={40}
                delay={5}
                grind={{kind: "dial", dial: 53, recipe: null}}
            />
        );
        const labels = screen.getAllByText(/^(GRIND|DELAY|DRAWDOWN)$/)
            .map((node) => node.props.children);

        expect(labels).toEqual(["GRIND", "DELAY", "DRAWDOWN"]);
    });

    it("shows the delay as the middle second-row figure", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH}
                water={240} cup={200} seconds={140} accent={TEST_ACCENT}
                delay={5}
            />
        );
        expect(screen.getByText("DELAY")).toBeTruthy();
        expect(screen.getByText("+5")).toBeTruthy();
        expect(screen.getByLabelText("Delay, 5 seconds")).toBeTruthy();
        expect(screen.getByTestId("figures-drawdown-placeholder")).toBeTruthy();
        expect(screen.getByTestId("figures-grind-placeholder")).toBeTruthy();
    });

    it("draws no second-row slot when every second-row figure is absent", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={120} cup={90} seconds={60} accent={TEST_ACCENT} />
        );
        expect(screen.queryByTestId("figures-detail-slot")).toBeNull();
    });

    it("keeps an unchanged record to the original single-row structure", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={120} cup={90} seconds={60} accent={TEST_ACCENT} />
        );

        expect(screen.getByTestId("brew-figures").children).toHaveLength(1);
        expect(screen.getByTestId("figures-main-row").children).toHaveLength(3);
        expect(screen.getByTestId("figures-water")).toBeTruthy();
        expect(screen.getByTestId("figures-cup")).toBeTruthy();
        expect(screen.getByTestId("figures-time")).toBeTruthy();
    });

    it("shows confirmed quick edits with saved recipe badges", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH}
                         water={240} cup={200} seconds={140} accent={TEST_ACCENT}
                         grind={{kind: "dial", dial: 61, recipe: null, savedRecipe: 50}}
                         adjustments={{
                             temperature: {offset: 2, temperatures: [90, 92]}
                         }} />
        );

        expect(screen.getByTestId("figures-adjustments-row")).toBeTruthy();
        expect(screen.getByTestId("figures-grind-recipe"))
            .toHaveStyle({borderStyle: "dashed"});
        expect(screen.queryByTestId("figures-adjusted-dose")).toBeNull();
        expect(screen.queryByTestId("figures-adjusted-ratio")).toBeNull();
        expect(screen.getByText("TEMP")).toBeTruthy();
        expect(screen.getByText("90, 92")).toBeTruthy();
        expect(screen.getByText("OFFSET +2")).toBeTruthy();
        expect(screen.getByText("GRIND")).toBeTruthy();
        expect(screen.getByText("61")).toBeTruthy();
        expect(screen.getByText("RECIPE 50")).toBeTruthy();
        expect(screen.getByLabelText(
            "Temperature, 90, 92 degrees, offset +2 degrees"
        )).toBeTruthy();
        expect(screen.getByLabelText("Grind, dial 61, saved recipe 50")).toBeTruthy();
    });

    it("shows a saturating temperature edit as used temperatures, not a reconstructed recipe", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH}
                         water={240} cup={200} seconds={140} accent={TEST_ACCENT}
                         adjustments={{temperature: {
                             offset:       3,
                             temperatures: [99, 98, 93]
                         }}} />
        );

        expect(screen.getByText("TEMP")).toBeTruthy();
        expect(screen.getByText("99, 98, 93")).toBeTruthy();
        expect(screen.getByText("OFFSET +3")).toBeTruthy();
        expect(screen.queryByText("RECIPE 96, 95, 90")).toBeNull();
        expect(screen.queryByText("RECIPE 94")).toBeNull();
        expect(screen.getByLabelText(
            "Temperature, 99, 98, 93 degrees, offset +3 degrees"
        )).toBeTruthy();
    });

    it("applies the measured adjustment width at the font cap on a 375 pt story card", async () => {
        mockWindowFontScale(DOTO_MAX_FONT_SCALE);
        const contentWidth = 375 - 56;
        const adjustments = {
            temperature: {offset: -2, temperatures: [88, 86, 84]}
        };
        const expectedWidth = brewFigureAdjustmentColumnWidth(
            contentWidth,
            DOTO_MAX_FONT_SCALE,
            brewFigureAdjustmentMeasures(adjustments)
        );

        await renderWithProviders(
            <BrewFigures contentWidth={contentWidth}
                         water={240} cup={200} seconds={140} accent={TEST_ACCENT}
                         adjustments={adjustments} />
        );

        expect(screen.getByTestId("figures-adjusted-temperature"))
            .toHaveStyle({width: expectedWidth});
    });

    it("keeps unconfirmed adjusted grind in the single outlined grind figure", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH}
                         water={240} cup={200} seconds={140} accent={TEST_ACCENT}
                         grind={{kind: "recipe", recipe: 61, savedRecipe: 50}} />
        );

        expect(screen.getByTestId("figures-grind-outline")).toBeTruthy();
        expect(screen.getByText("RECIPE 50")).toBeTruthy();
        expect(screen.getByLabelText(
            "Grind, recipe 61, saved recipe 50"
        )).toBeTruthy();
    });

    describe("the detail row's columns", () => {
        /** The three figures above are required props and say nothing here. */
        const detail = (props: Partial<React.ComponentProps<typeof BrewFigures>>) =>
            renderWithProviders(
                <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={182} cup={174} seconds={126}
                             accent={TEST_ACCENT} drawdown={30} {...props} />
            );

        it("keeps the rate under drawdown at the default text size", async () => {
            await detail({
                drawdownRate: 1.04, grind: {kind: "dial", dial: 62, recipe: 58}
            });
            expect(screen.queryByTestId("figures-rate")).toBeNull();
            expect(screen.getByText("1.0 G/S")).toBeTruthy();
            expect(screen.getByTestId("figures-grind-recipe")).toBeTruthy();
        });

        it("keeps the rate's unit with its value even with no grind badge",
            async () => {
                await detail({
                    drawdownRate: 1.04, grind: {kind: "dial", dial: 62, recipe: null}
                });
                expect(screen.getByText("1.0 G/S")).toBeTruthy();
                expect(screen.queryByText("RATE")).toBeNull();
                expect(screen.queryByTestId("figures-grind-recipe")).toBeNull();
            });

        it("falls back to three columns above the OS font scale threshold", async () => {
            mockWindowFontScale(DOTO_MAX_FONT_SCALE);

            await detail({
                drawdownRate: 1.04,
                grind: {kind: "dial", dial: 62, recipe: 58}
            });
            // The rate rejoins drawdown as its quiet line, which is the layout
            // large type can afford. It is still said, just not in a column.
            expect(screen.queryByTestId("figures-rate")).toBeNull();
            expect(screen.getByTestId("figures-drawdown-rate")).toBeTruthy();
        });

        it("keeps three columns for a shrunken story card at default OS font scale",
            async () => {
                mockWindowFontScale(1);

                await detail({
                    drawdownRate: 1.04, textScale: 0.5,
                    grind: {kind: "dial", dial: 62, recipe: 58}
                });
                expect(screen.queryByTestId("figures-rate")).toBeNull();
                expect(screen.getByTestId("figures-detail-row").children).toHaveLength(3);
                expect(screen.getByText("1.0 G/S")).toBeTruthy();
            });

        it("still says nothing about a rate nobody could measure", async () => {
            await detail({
                drawdownRate: null, grind: {kind: "dial", dial: 62, recipe: 58}
            });
            expect(screen.getByTestId("figures-grind")).toBeTruthy();
            expect(screen.queryByTestId("figures-rate")).toBeNull();
            expect(screen.queryByTestId("figures-drawdown-rate")).toBeNull();
        });

        it("draws a recipe-only grind in the outline that means asked for",
            async () => {
                // Task 5's variant, seen from the renderer. The outline is the
                // whole distinction: 58 plain would read as a measurement.
                await detail({grind: {kind: "recipe", recipe: 58}});
                expect(screen.getByText("58")).toBeTruthy();
                expect(screen.getByTestId("figures-grind-outline")).toBeTruthy();
                expect(screen.queryByTestId("figures-grind-recipe")).toBeNull();
            });

        it("draws a confirmed dial without the outline", async () => {
            await detail({grind: {kind: "dial", dial: 62, recipe: 58}});
            expect(screen.getByTestId("figures-grind")).toBeTruthy();
            expect(screen.queryByTestId("figures-grind-outline")).toBeNull();
        });
    });
});

describe("the grind dial", () => {
    it("shows the measured dial once while distinguishing the sent recipe and saved baseline", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={182} cup={174} seconds={126}
                         accent={TEST_ACCENT}
                         grind={{kind: "dial", dial: 47, recipe: 53, savedRecipe: 48}} />
        );
        expect(screen.getAllByText("GRIND")).toHaveLength(1);
        expect(screen.getByText("47")).toBeOnTheScreen();
        expect(screen.getByText("RECIPE 53")).toBeOnTheScreen();
        expect(screen.getByText("SAVED 48")).toBeOnTheScreen();
        expect(screen.getByLabelText("Grind, dial 47, recipe 53, saved recipe 48"))
            .toBeOnTheScreen();
    });

    it("shows the confirmed dial as the grind figure", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={182} cup={174} seconds={126} accent={TEST_ACCENT}
                         grind={{kind: "dial", dial: 47, recipe: null}} />
        );
        expect(screen.getByText("GRIND")).toBeTruthy();
        expect(screen.getByText("47")).toBeTruthy();
        expect(screen.queryByTestId("figures-grind-recipe")).toBeNull();
        expect(screen.getByLabelText("Grind, dial 47")).toBeTruthy();
    });

    it("badges the recipe grind when it differed from the dial", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={182} cup={174} seconds={126} accent={TEST_ACCENT}
                         grind={{kind: "dial", dial: 53, recipe: 60}} />
        );
        expect(screen.getByText("53")).toBeTruthy();
        expect(screen.getByText("RECIPE 60")).toBeTruthy();
        expect(screen.getByLabelText("Grind, dial 53, recipe 60")).toBeTruthy();
    });

    it("shows off without a recipe badge when the grinder was off", async () => {
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={182} cup={174} seconds={126} accent={TEST_ACCENT}
                         grind={{kind: "off"}} />
        );
        expect(screen.getByText("GRIND")).toBeTruthy();
        expect(screen.getByText("OFF")).toBeTruthy();
        expect(screen.queryByTestId("figures-grind-recipe")).toBeNull();
        expect(screen.getByLabelText("Grind, the grinder was off")).toBeTruthy();
    });

    it("draws no grind figure at all for a brew that took no reading", async () => {
        // Absent, never zero. A dial of 0 is not a setting, and printing one
        // would be an invented fact next to three measured ones.
        await renderWithProviders(
            <BrewFigures contentWidth={DEFAULT_CONTENT_WIDTH} water={182} cup={174} seconds={126} accent={TEST_ACCENT} />
        );
        expect(screen.queryByTestId("figures-grind")).toBeNull();
    });
});
