import {Platform} from "react-native";

/**
 * Whether this device could ever hold a recipe card to itself.
 *
 * Core NFC is iPhone only, so on an iPad reading and writing cards is not
 * offered at all, rather than offered and then refused. An Android device
 * without NFC still has its offers: that is found out when one is taken
 * (`checkNfcAvailability`), and cannot be known without asking the system.
 *
 * Asked during render and never kept in a constant, so a test can be an iPad.
 */
export function takesCards(): boolean {
    return !(Platform.OS === "ios" && Platform.isPad);
}
