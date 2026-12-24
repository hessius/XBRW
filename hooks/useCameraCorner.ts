import {createContext, useContext} from "react";

import {NO_CORNER, type Corner} from "@/library/foldingPhone";

export const CameraCornerContext = createContext<Corner>(NO_CORNER);

/** The corner a header leaves to the camera. Zero on every phone that does not fold. */
export function useCameraCorner(): Corner {
    return useContext(CameraCornerContext);
}
