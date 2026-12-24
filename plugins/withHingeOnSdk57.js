const {withDangerousMod} = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const NEWER = 'Utilities.keyWindow()';
const OURS = 'SceneGeometry.keyWindow()';

/** The package's iOS source, asking for the window by the name SDK 57 has for it. */
function useSdk57Window(source) {
    if (source.includes(OURS)) return source;
    if (!source.includes(NEWER)) {
        throw new Error(
            `[withHingeOnSdk57] Could not find "${NEWER}" in expo-hinge. ` +
            'The package changed; check whether this plugin is still needed.'
        );
    }
    return source.replace(NEWER, OURS);
}

/**
 * Lets expo-hinge, which begins with SDK 58, compile for iOS on SDK 57.
 *
 * It calls one helper that expo-modules-core only has from 58. SDK 57 has the
 * same lookup under another name, and nothing else in the package differs. The
 * version is pinned in package.json so this always meets the source it was
 * written for. Android needs nothing.
 *
 * Remove it, and the pin, with the upgrade to SDK 58.
 */
module.exports = function withHingeOnSdk57(config) {
    return withDangerousMod(config, [
        'ios',
        async (cfg) => {
            const file = path.join(
                path.dirname(require.resolve('expo-hinge/package.json')), 'ios', 'HingeObserver.swift'
            );
            const source = fs.readFileSync(file, 'utf8');
            const fixed = useSdk57Window(source);
            if (fixed !== source) fs.writeFileSync(file, fixed);
            return cfg;
        }
    ]);
};

module.exports.useSdk57Window = useSdk57Window;
