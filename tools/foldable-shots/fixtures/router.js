import {Stack as RouterStack} from "expo-router";
import {useLinkingURL} from "expo-linking";

export * from "expo-router";

/**
 * The app's navigator, with the clock and battery hidden on every screen when
 * the link that opened the app says `fullscreen=1`.
 *
 * Asked of the screens and not of `StatusBar`: iOS ignores that component's
 * request in an app built around scenes, and a full screen modal decides for
 * itself. It needs UIViewControllerBasedStatusBarAppearance, which `shoot.mjs` sets.
 */
function FullscreenStack({screenOptions, ...props}) {
    const statusBarHidden = useLinkingURL()?.includes("fullscreen=1") ?? false;
    return <RouterStack {...props} screenOptions={{...screenOptions, statusBarHidden}}/>;
}

export const Stack = Object.assign(FullscreenStack, RouterStack);
