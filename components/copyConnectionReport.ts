import * as Application from "expo-application";
import * as Clipboard from "expo-clipboard";
import {Platform} from "react-native";

import {notify} from "@/components/XbrwToast";
import {connectionReport} from "@/library/machine/connectionReport";
import type Machine from "@/library/machine/Machine";

/** Put the connection report on the clipboard, and say whether it got there. */
export function copyConnectionReport(
    machine: Pick<Machine, "linkHistory">, error: string | null
): void {
    // Android names the phone; iOS offers no model without another module.
    const constants = Platform.constants as {Manufacturer?: string; Model?: string};
    const report = connectionReport({
        app: `${Application.nativeApplicationVersion ?? "unknown"} (${Application.nativeBuildVersion ?? "unknown"})`,
        system: `${Platform.OS === "ios" ? "iOS" : "Android"} ${Platform.Version}`,
        phone: [constants.Manufacturer, constants.Model].filter(Boolean).join(" "),
        error,
        events: machine.linkHistory
    });
    Clipboard.setStringAsync(report).then(
        () => notify({tone: "success", message: "Connection report copied"}),
        () => notify({tone: "error", message: "Could not copy the connection report."})
    );
}
