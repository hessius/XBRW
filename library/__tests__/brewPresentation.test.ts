import {Platform} from "react-native";

import {brewPresentation} from "@/library/brewPresentation";
import {FOLDED, restoreWindow, setWindow, UNFOLDED} from "@/test-utils/foldable";

afterEach(restoreWindow);

it("fills a wide iPhone screen, and never changes for a brew already open", () => {
    const wide = Platform.OS === "ios" ? "fullScreenModal" : "modal";
    setWindow(UNFOLDED);
    expect(brewPresentation("opened-wide")).toBe(wide);
    setWindow(FOLDED);
    expect(brewPresentation("opened-wide")).toBe(wide);
    expect(brewPresentation("opened-folded")).toBe("modal");
    setWindow(UNFOLDED);
    expect(brewPresentation("opened-folded")).toBe("modal");
});
