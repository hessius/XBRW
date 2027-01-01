import {DarkTheme, DefaultTheme} from "expo-router";

import {useAppearance} from "@/hooks/useAppearance";

/** The navigator's colours, which it paints behind a screen on its way in. */
export function useNavigationTheme(): typeof DefaultTheme {
    const {scheme, palette} = useAppearance();
    const base = scheme === "light" ? DefaultTheme : DarkTheme;
    return {
        ...base,
        colors: {
            ...base.colors,
            background: palette.base,
            card: palette.base,
            text: palette.text,
            border: palette.line,
            primary: palette.text,
            notification: palette.danger
        }
    };
}
