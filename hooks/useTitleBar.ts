import {createContext, useContext} from "react";

export const TitleBarContext = createContext(false);

/** Whether a bar beside the window's own controls already names the app. */
export function useTitleBar(): boolean {
    return useContext(TitleBarContext);
}
