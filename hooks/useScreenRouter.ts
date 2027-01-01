import steadyRouter, {type ScreenRouter} from "@/hooks/steadyRouter";
import {usePane} from "@/hooks/usePane";

/** The router that moves the stack this screen is in: the app's, or its column's own. */
export function useScreenRouter(): ScreenRouter {
    return usePane()?.router ?? steadyRouter;
}

export default useScreenRouter;
