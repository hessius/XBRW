import {
    CommonActions, StackActions, type NavigationContainerRefWithCurrent, type ParamListBase
} from "expo-router/react-navigation";

import {newMoveGuard, steady, type MoveGuard, type ScreenRouter} from "@/hooks/steadyRouter";

type Href = Parameters<ScreenRouter["push"]>[0];
export type Place = {name: string; params: Record<string, string>};

/**
 * Parameters as Expo Router hands them to a screen: always strings, and left
 * out altogether when they were not given.
 */
export function textParams(params: object | undefined): Record<string, string> {
    return Object.fromEntries(Object.entries(params ?? {})
        .filter(([, value]) => value !== undefined && value !== null)
        .map(([key, value]) => [key, String(value)]));
}

/** The screen an address names, and what it is opened with. */
export function placeOf(href: Href): Place {
    if (typeof href !== "string") {
        const {pathname, params} = href as {pathname: string; params?: object};
        const at = placeOf(pathname as Href);
        return {name: at.name, params: {...at.params, ...textParams(params)}};
    }
    const [path, query = ""] = href.split("?");
    const params: Record<string, string> = {};
    for (const pair of query.split("&")) {
        if (pair === "") continue;
        const [key, value = ""] = pair.split("=");
        params[decodeURIComponent(key)] = decodeURIComponent(value);
    }
    return {name: path.replace(/^\/+/, "") || "index", params};
}

/**
 * The router of one machine's column.
 *
 * Expo Router has one stack for the whole app and moves nothing else. This says
 * the same few moves to the column's own stack, in the same words, so a screen
 * need not know which of the two it is in.
 *
 * A move made before the stack is there waits for it: `ready` lets it go.
 *
 * @param moved called with every move, so that a tap a screen reader makes puts
 *              the column's machine to use as a touch would
 */
export function openPaneRouter(
    stack: NavigationContainerRefWithCurrent<ParamListBase>, moved: () => void
): {router: ScreenRouter; guard: MoveGuard; ready: () => void; noteRoute: (path: string) => void} {
    const guard = newMoveGuard();
    let waiting: (() => void)[] = [];

    function move(make: () => void): void {
        moved();
        if (stack.isReady()) make();
        else waiting.push(make);
    }

    const router: ScreenRouter = {
        push: (href) => move(() => {
            const {name, params} = placeOf(href);
            stack.dispatch(StackActions.push(name, params));
        }),
        replace: (href) => move(() => {
            const {name, params} = placeOf(href);
            stack.dispatch(StackActions.replace(name, params));
        }),
        dismissTo: (href) => move(() => {
            const {name, params} = placeOf(href);
            stack.dispatch(StackActions.popTo(name, params));
        }),
        back: () => move(() => {
            if (stack.canGoBack()) stack.goBack();
        }),
        setParams: (params) => move(() => {
            stack.dispatch(CommonActions.setParams(textParams(params)));
        })
    };
    return {
        router: steady(router, guard), guard,
        noteRoute: (path) => { guard.here = path; },
        ready: () => {
            const moves = waiting;
            waiting = [];
            for (const make of moves) make();
        }
    };
}
