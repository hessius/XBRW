import {requireOptionalNativeModule} from "expo";

type BeanconquerorLinkNative = {
    /** Android only. False when Beanconqueror is not installed, and nothing was opened. */
    open(url: string): Promise<boolean>;
};

/** Null on iOS, on the web, and where the app was built before this module existed. */
export const BeanconquerorLink =
    requireOptionalNativeModule<BeanconquerorLinkNative>("BeanconquerorLink");
