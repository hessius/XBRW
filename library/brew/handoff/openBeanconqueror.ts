import {Linking} from "react-native";

import {BeanconquerorLink} from "@/modules/beanconqueror-link";

/**
 * Opens a `beanconqueror://` link. Rejects when nothing could be opened.
 *
 * Android goes through our own module so the link is not replayed later; the
 * module says why (#325). Everywhere else, and when Beanconqueror is not where
 * the module looks for it, this is a plain link.
 */
export async function openBeanconqueror(url: string): Promise<void> {
    if (BeanconquerorLink !== null && await BeanconquerorLink.open(url)) return;
    await Linking.openURL(url);
}
