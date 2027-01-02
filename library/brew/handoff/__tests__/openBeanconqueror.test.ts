import {Linking} from "react-native";

import {openBeanconqueror} from "@/library/brew/handoff/openBeanconqueror";

const mockLink: {current: {open: jest.Mock} | null} = {current: null};
jest.mock("@/modules/beanconqueror-link", () => ({
    get BeanconquerorLink() { return mockLink.current; }
}));

const URL = "beanconqueror://ADD_BREW?len=4&shareBrew0=abcd";

describe("openBeanconqueror", () => {
    let openURL: jest.SpiedFunction<typeof Linking.openURL>;

    beforeEach(() => {
        openURL = jest.spyOn(Linking, "openURL");
        openURL.mockReset();
        openURL.mockResolvedValue(undefined);
    });
    afterEach(() => {
        mockLink.current = null;
        jest.restoreAllMocks();
    });

    it("lets the native module open the link, once, where there is one (#325)", async () => {
        mockLink.current = {open: jest.fn().mockResolvedValue(true)};
        await openBeanconqueror(URL);
        expect(mockLink.current.open).toHaveBeenCalledWith(URL);
        expect(openURL).not.toHaveBeenCalled();
    });

    it("opens a plain link without the module, and when it found no app", async () => {
        await openBeanconqueror(URL);
        mockLink.current = {open: jest.fn().mockResolvedValue(false)};
        await openBeanconqueror(URL);
        expect(openURL).toHaveBeenCalledTimes(2);
    });

    it("rejects when the module could not open it, and does not try twice", async () => {
        mockLink.current = {open: jest.fn().mockRejectedValue(new Error("no activity"))};
        await expect(openBeanconqueror(URL)).rejects.toThrow("no activity");
        expect(openURL).not.toHaveBeenCalled();
    });
});
