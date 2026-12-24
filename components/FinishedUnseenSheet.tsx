import React, {useState} from "react";
import {TextInput} from "react-native";
import {Text, XStack, YStack} from "tamagui";

import DotMatrixText, {dotMatrixTextProps} from "@/components/DotMatrixText";
import FillLabel from "@/components/FillLabel";
import XbrwSheet from "@/components/XbrwSheet";
import {
    FINISHED_UNSEEN_BAD_CUP, FINISHED_UNSEEN_BODY, FINISHED_UNSEEN_NO,
    FINISHED_UNSEEN_TITLE, FINISHED_UNSEEN_YES
} from "@/constants/brewCopy";
import {useAppearance} from "@/hooks/useAppearance";
import {unseenCupFrom, type FinishedUnseen} from "@/library/brew/finishedUnseen";

/**
 * Asks how a brew ended when the app lost contact with it.
 *
 * Both answers can be changed later, because somebody may open this before the
 * machine is done.
 */
export default function FinishedUnseenSheet({open, onOpenChange, current, onAnswer}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    current?: FinishedUnseen;
    /** The answer, or null for "it did not finish". */
    onAnswer: (answer: FinishedUnseen | null) => void;
}) {
    const {palette, primary} = useAppearance();
    const [cup, setCup] = useState(current?.cup === undefined ? "" : String(current.cup));
    const grams = unseenCupFrom(cup);
    const bad = cup.trim() !== "" && grams === null;
    const doto = dotMatrixTextProps({fontSize: 16, letterSpacing: 1.5});

    function answer(value: FinishedUnseen | null) {
        onAnswer(value);
        onOpenChange(false);
    }

    return (
        <XbrwSheet open={open} onOpenChange={onOpenChange}
                   title={FINISHED_UNSEEN_TITLE} heightPercent={48}>
            <YStack gap="$3" paddingHorizontal="$4" paddingBottom="$4">
                <Text fontSize={13} color={palette.dim}>{FINISHED_UNSEEN_BODY}</Text>
                <TextInput
                    testID="unseen-cup-field"
                    accessibilityLabel="Cup weight in grams, optional"
                    value={cup}
                    onChangeText={setCup}
                    keyboardType="decimal-pad"
                    maxLength={6}
                    placeholder="CUP WEIGHT (G)"
                    placeholderTextColor={palette.placeholder}
                    maxFontSizeMultiplier={doto.maxFontSizeMultiplier}
                    style={[doto.style, {
                        color: palette.text,
                        backgroundColor: palette.raised,
                        borderRadius: 12,
                        paddingHorizontal: 14,
                        paddingVertical: 12
                    }]}/>
                {bad && (
                    <Text fontSize={13} color={palette.danger}>{FINISHED_UNSEEN_BAD_CUP}</Text>
                )}
                <XStack
                    accessibilityRole="button"
                    accessibilityLabel={FINISHED_UNSEEN_YES}
                    accessibilityState={{disabled: bad}}
                    testID="unseen-yes"
                    opacity={bad ? 0.4 : 1}
                    onPress={bad ? undefined : () => answer(grams === null ? {} : {cup: grams})}
                    height={48} alignItems="center" justifyContent="center"
                    borderRadius="$4"
                    backgroundColor={primary.fill}>
                    <FillLabel fontSize={13} letterSpacing={1.5} color={primary.ink}>
                        {FINISHED_UNSEEN_YES.toUpperCase()}
                    </FillLabel>
                </XStack>
                <XStack accessibilityRole="button"
                        accessibilityLabel={FINISHED_UNSEEN_NO}
                        testID="unseen-no"
                        onPress={() => answer(null)}
                        height={44} alignItems="center" justifyContent="center">
                    <DotMatrixText fontSize={12} weight="bold" letterSpacing={1.5}
                                   color={palette.dim}>
                        {FINISHED_UNSEEN_NO.toUpperCase()}
                    </DotMatrixText>
                </XStack>
            </YStack>
        </XbrwSheet>
    );
}
