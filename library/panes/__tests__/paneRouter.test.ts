import {forgetLastMove} from "@/hooks/steadyRouter";
import {openPaneRouter, placeOf, textParams} from "@/library/panes/paneRouter";

jest.mock("expo-router", () => ({router: {push: jest.fn(), back: jest.fn()}, useRouter: jest.fn()}));

function fakeStack(ready = true) {
    return {
        isReady: jest.fn(() => ready), dispatch: jest.fn(), goBack: jest.fn(), canGoBack: jest.fn(() => true)
    };
}
const open = (stack: ReturnType<typeof fakeStack>, moved = () => {}) =>
    openPaneRouter(stack as unknown as Parameters<typeof openPaneRouter>[0], moved);

beforeEach(() => forgetLastMove());

describe("the address of a screen", () => {
    it("reads a path, with and without a query", () => {
        expect(placeOf("/settings")).toEqual({name: "settings", params: {}});
        expect(placeOf("/brewHistory?recipeUuid=a%20b")).toEqual({name: "brewHistory", params: {recipeUuid: "a b"}});
        expect(placeOf("/")).toEqual({name: "index", params: {}});
    });

    it("hands parameters over as text, exactly as they were given", () => {
        const recipeJSON = JSON.stringify({name: "50% Ethiopia & Kenya"});
        expect(placeOf({pathname: "/editRecipe", params: {recipeJSON}}))
            .toEqual({name: "editRecipe", params: {recipeJSON}});
        expect(textParams({id: 7, gone: undefined})).toEqual({id: "7"});
    });
});

describe("a column's router", () => {
    it("moves its own stack", () => {
        const stack = fakeStack();
        open(stack).router.push("/settings");
        expect(stack.dispatch).toHaveBeenCalledWith(expect.objectContaining({
            type: "PUSH", payload: {name: "settings", params: {}}
        }));
    });

    it("counts a double tap once, and the same tap in another column as its own", () => {
        const [left, right] = [fakeStack(), fakeStack()];
        const a = open(left).router;
        a.push("/settings");
        a.push("/settings");
        open(right).router.push("/settings");
        expect(left.dispatch).toHaveBeenCalledTimes(1);
        expect(right.dispatch).toHaveBeenCalledTimes(1);
    });

    it("keeps a move made before the stack is there", () => {
        const stack = fakeStack(false);
        const {router, ready} = open(stack);
        router.push("/editRecipe");
        expect(stack.dispatch).not.toHaveBeenCalled();
        ready();
        ready();
        expect(stack.dispatch).toHaveBeenCalledTimes(1);
    });

    it("says it was used, for a tap that touches nothing", () => {
        const moved = jest.fn();
        open(fakeStack(), moved).router.back();
        expect(moved).toHaveBeenCalled();
    });

    it("does not go back from the first screen", () => {
        const stack = fakeStack();
        stack.canGoBack.mockReturnValue(false);
        open(stack).router.back();
        expect(stack.goBack).not.toHaveBeenCalled();
    });
});
