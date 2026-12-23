import {useLinkingURL} from "expo-linking";
import {StatusBar as SystemStatusBar} from "expo-status-bar";

/** The app's own status bar, hidden when the link that opened it says `fullscreen=1`. */
export function StatusBar(props) {
    const fullscreen = useLinkingURL()?.includes("fullscreen=1") ?? false;
    return <SystemStatusBar {...props} hidden={fullscreen || props.hidden}/>;
}
