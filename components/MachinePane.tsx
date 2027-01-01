import {Toasts, ToastPosition} from "@backpackapp-io/react-native-toast";
import {
    BaseNavigationContainer, createNavigationContainerRef, NavigationIndependentTree, type ParamListBase
} from "expo-router/react-navigation";
import {createNativeStackNavigator} from "expo-router/native-stack";
import React, {useEffect, useState} from "react";
import {BackHandler, View} from "react-native";
import {SafeAreaFrameContext, SafeAreaInsetsContext, type EdgeInsets} from "react-native-safe-area-context";

import LiveBrewBar from "@/components/LiveBrewBar";
import {AppearanceProvider, useAppearance} from "@/hooks/useAppearance";
import {CameraCornerContext, useCameraCorner} from "@/hooks/useCameraCorner";
import {putMachineInUse} from "@/hooks/useMachine";
import {useNavigationTheme} from "@/hooks/useNavigationTheme";
import {PaneContext, PaneNowContext, type Pane} from "@/hooks/usePane";
import {PaneParamsContext} from "@/hooks/useRouteParams";
import {PaneSizeContext} from "@/hooks/useScreenSize";
import {sharedSettings} from "@/hooks/useSetting";
import {NO_CORNER} from "@/library/foldingPhone";
import {columnsState, publishColumns} from "@/library/panes/columnsState";
import {openPaneRouter, textParams} from "@/library/panes/paneRouter";
import {PaneSettings} from "@/library/panes/PaneSettings";
import {paneScreens} from "@/library/panes/screens";
import {ownsSides} from "@/library/sideInsets";

const Stack = createNativeStackNavigator<ParamListBase>();

/** The app has already said what it could not read. */
const alreadySaid = () => {};

/** Everything a column keeps for as long as it is open. */
function openPane(machineId: string) {
    const stack = createNavigationContainerRef<ParamListBase>();
    const isInUse = () => sharedSettings().get("machineDeviceId") === machineId;
    const focus = () => {
        if (columnsState().inUse === machineId && isInUse()) return;
        putMachineInUse(machineId);
        // Said here as well as by the columns, which only hear of it once they
        // have been drawn again: a notice may follow within the same tap.
        publishColumns({...columnsState(), inUse: machineId});
    };
    const {router, guard, ready, noteRoute} = openPaneRouter(stack, focus);
    const pane: Pane = {
        machineId, router, guard, focus, isInUse,
        settings: new PaneSettings(sharedSettings(), machineId)
    };
    return {pane, stack, ready, noteRoute};
}

type Props = {
    machineId: string;
    width: number;
    height: number;
    /** What is left to clear on each side of this column. */
    insets: EdgeInsets;
    /** The leftmost column on screen. */
    leads: boolean;
    /** The rightmost, where a folding phone has its camera. */
    ends: boolean;
};

/**
 * One machine's whole app, in a column of the window.
 *
 * It has its own stack of screens, its own size, and settings in which its
 * machine is the one in use. The screens are the app's own and are not told.
 */
export default function MachinePane({machineId, width, height, insets, leads, ends}: Props) {
    const [{pane, stack, ready, noteRoute}] = useState(() => openPane(machineId));
    const [path, setPath] = useState("/");
    const [ratingNoteOpen, setRatingNoteOpen] = useState(false);
    const corner = useCameraCorner();

    function noteWhere(): void {
        const name = stack.getCurrentRoute()?.name ?? "index";
        const next = name === "index" ? "/" : `/${name}`;
        noteRoute(next);
        setPath(next);
    }

    // Android's Back belongs to the column touched last. Expo Router's own
    // listener only knows the app's stack, which has Home on top throughout.
    useEffect(() => {
        const back = BackHandler.addEventListener("hardwareBackPress", () => {
            if (!pane.isInUse() || !stack.isReady() || !stack.canGoBack()) return false;
            stack.goBack();
            return true;
        });
        return () => back.remove();
    }, [pane, stack]);

    return (
        <PaneContext.Provider value={pane}>
            <PaneNowContext.Provider value={{path, leads, ratingNoteOpen, setRatingNoteOpen}}>
                <PaneSizeContext.Provider value={{width, height}}>
                    <SafeAreaInsetsContext.Provider value={insets}>
                        <SafeAreaFrameContext.Provider value={{x: 0, y: 0, width, height}}>
                            <CameraCornerContext.Provider value={ends ? corner : NO_CORNER}>
                                <AppearanceProvider onInvalidPreferences={alreadySaid}>
                                    <PaneFrame machineId={machineId} insets={insets} onTouch={pane.focus}>
                                        <PaneStack stack={stack}
                                                   onReady={() => { noteWhere(); ready(); }}
                                                   onMove={noteWhere}/>
                                    </PaneFrame>
                                </AppearanceProvider>
                            </CameraCornerContext.Provider>
                        </SafeAreaFrameContext.Provider>
                    </SafeAreaInsetsContext.Provider>
                </PaneSizeContext.Provider>
            </PaneNowContext.Provider>
        </PaneContext.Provider>
    );
}

/** The column's ground, with its own brew bar and notices over the screens. */
function PaneFrame({machineId, insets, onTouch, children}: {
    machineId: string; insets: EdgeInsets; onTouch: () => void; children: React.ReactNode;
}) {
    const {palette} = useAppearance();
    return (
        <View style={{flex: 1, backgroundColor: palette.base, overflow: "hidden"}}
              // Asked first about every touch in the column, and never takes one.
              onStartShouldSetResponderCapture={() => { onTouch(); return false; }}>
            {children}
            <LiveBrewBar/>
            {/* The library centres a notice in the window. At the left of a box
                as wide as the column, with a width of its own, it is centred here. */}
            <View pointerEvents="box-none" style={{
                position: "absolute", top: 0, bottom: 0, left: 0, right: 0
            }}>
                <SafeAreaInsetsContext.Provider value={{...insets, left: 0, right: 0}}>
                    <Toasts providerKey={machineId} defaultPosition={ToastPosition.TOP_LEFT}/>
                </SafeAreaInsetsContext.Provider>
            </View>
        </View>
    );
}

type StackRef = ReturnType<typeof openPane>["stack"];

function PaneStack({stack, onReady, onMove}: {stack: StackRef; onReady: () => void; onMove: () => void}) {
    const theme = useNavigationTheme();
    return (
        <NavigationIndependentTree>
            <BaseNavigationContainer ref={stack} theme={theme} onReady={onReady} onStateChange={onMove}>
                <Stack.Navigator
                    initialRouteName="index"
                    screenOptions={{headerShown: false}}
                    screenLayout={({route, children}) => (
                        <PaneScreen name={route.name} params={route.params}>{children}</PaneScreen>
                    )}>
                    {paneScreens.map(({name, load}) => (
                        <Stack.Screen key={name} name={name} getComponent={load}
                                      // Not a modal, as it is in a window: that
                                      // would cover the other machines too.
                                      options={name === "brew" ? {animation: "slide_from_bottom"}
                                          : name === "editRecipe" ? {animation: "slide_from_right"} : undefined}/>
                    ))}
                </Stack.Navigator>
            </BaseNavigationContainer>
        </NavigationIndependentTree>
    );
}

/** What `SideSafeArea` and Expo Router do around a screen in the app's own stack. */
function PaneScreen({name, params, children}: {name: string; params: object | undefined; children: React.ReactNode}) {
    const insets = React.useContext(SafeAreaInsetsContext);
    const frame = React.useContext(SafeAreaFrameContext);
    const own = ownsSides(name);
    const {left = 0, right = 0} = insets ?? {};
    const inner = insets === null || own ? insets : {...insets, left: 0, right: 0};
    const innerFrame = frame === null || own ? frame : {...frame, x: left, width: frame.width - left - right};
    return (
        <PaneParamsContext.Provider value={textParams(params)}>
            <View style={own ? {flex: 1} : {flex: 1, paddingLeft: left, paddingRight: right}}>
                <SafeAreaInsetsContext.Provider value={inner}>
                    <SafeAreaFrameContext.Provider value={innerFrame}>
                        {children}
                    </SafeAreaFrameContext.Provider>
                </SafeAreaInsetsContext.Provider>
            </View>
        </PaneParamsContext.Provider>
    );
}
