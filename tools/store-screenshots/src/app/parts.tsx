/**
 * What every set of slides is drawn from: the palette, the phone frame, the
 * type and the backgrounds. `page.tsx` holds the App Store iPhone slides,
 * `devices/` the iPad and iPhone Duo ones and `play/` the Google Play ones.
 */

/* ------------------------------------------------------------------ palette */

/** Lifted from `constants/colors.ts` so the slides cannot drift from the app. */
export const C = {
    base: "#000000",
    surface: "#101010",
    raised: "#161616",
    line: "#262626",
    dim: "#A3A3A3",
    text: "#FFFFFF",
    brand: "#FF007F",
    ink: "#0C0C0C"
} as const;

export const ACCENT = {
    sky: "#9FC3F0",
    peach: "#F0B98E",
    blossom: "#F0A0AB",
    mint: "#97D8C4",
    lilac: "#BDB2E8",
    oolong: "#DCC194"
} as const;

const imageCache: Record<string, string> = {};

export async function preloadAllImages(paths: readonly string[]) {
    await Promise.all(
        paths.map(async (path) => {
            const resp = await fetch(path);
            if (!resp.ok) throw new Error(`${path} -> ${resp.status}`);
            const blob = await resp.blob();
            imageCache[path] = await new Promise<string>((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result as string);
                reader.readAsDataURL(blob);
            });
        })
    );
}

/**
 * `html-to-image` re-fetches every `img` src while cloning the DOM into an SVG
 * `foreignObject`, and those re-fetches race: some hit the cache, some fail
 * silently and leave a transparent rectangle where a phone should be. Handing
 * it a data URI removes the fetch, so there is nothing left to race.
 */
export function img(path: string): string {
    return imageCache[path] ?? path;
}

/* -------------------------------------------------------------- phone frame */

const MK_W = 1022;
const MK_H = 2082;
export const MK_RATIO = MK_W / MK_H;
const SC_L = (52 / MK_W) * 100;
const SC_T = (46 / MK_H) * 100;
const SC_W = (918 / MK_W) * 100;
const SC_H = (1990 / MK_H) * 100;
const SC_RX = (126 / 918) * 100;
const SC_RY = (126 / 1990) * 100;

export function Phone({src, alt, style}: {src: string; alt: string; style?: React.CSSProperties}) {
    return (
        <div style={{position: "relative", aspectRatio: `${MK_W}/${MK_H}`, ...style}}>
            <img
                src={img("/mockup.png")}
                alt=""
                style={{
                    display: "block",
                    width: "100%",
                    height: "100%",
                    // The stock mockup is a warm gold titanium, which reads as a
                    // second brand colour next to the magenta and pulls the eye
                    // off the screen content. Desaturating to near-black keeps
                    // the frame as an outline and lets the app do the talking.
                    filter: "saturate(0.12) brightness(0.5)"
                }}
                draggable={false}
            />
            <div
                style={{
                    position: "absolute",
                    zIndex: 10,
                    overflow: "hidden",
                    left: `${SC_L}%`,
                    top: `${SC_T}%`,
                    width: `${SC_W}%`,
                    height: `${SC_H}%`,
                    borderRadius: `${SC_RX}% / ${SC_RY}%`
                }}>
                <img
                    src={src}
                    alt={alt}
                    style={{
                        display: "block",
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        objectPosition: "top"
                    }}
                    draggable={false}
                />
            </div>
        </div>
    );
}

/* --------------------------------------------------------------- decoration */

/**
 * The dot screen from the app icon, used as a ground texture.
 *
 * A flat gradient would have been easier, but the mark, the `Doto` face, the
 * pour-profile fill and the splash are all the same idea -- an image resolved
 * out of dots -- and these slides are the first thing anyone sees of it.
 */
export function DotScreen({
    cW,
    colour,
    size = 0.012
}: {
    cW: number;
    colour: string;
    size?: number;
}) {
    const step = cW * size;
    return (
        <div
            style={{
                position: "absolute",
                inset: 0,
                backgroundImage: `radial-gradient(circle, ${colour} ${step * 0.17}px, transparent ${step * 0.19}px)`,
                backgroundSize: `${step}px ${step}px`,
                pointerEvents: "none"
            }}
        />
    );
}

export function Glow({
    cW,
    colour,
    x,
    y,
    size,
    opacity
}: {
    cW: number;
    colour: string;
    x: string;
    y: string;
    size: number;
    opacity: number;
}) {
    const d = cW * size;
    return (
        <div
            style={{
                position: "absolute",
                left: x,
                top: y,
                width: d,
                height: d,
                marginLeft: -d / 2,
                marginTop: -d / 2,
                borderRadius: "50%",
                background: `radial-gradient(circle, ${colour} 0%, transparent 70%)`,
                opacity,
                pointerEvents: "none"
            }}
        />
    );
}

/* ------------------------------------------------------------------ caption */

export function Eyebrow({cW, children, colour = C.brand}: {cW: number; children: React.ReactNode; colour?: string}) {
    return (
        <div
            style={{
                fontFamily: "var(--font-doto)",
                fontWeight: 800,
                fontSize: cW * 0.032,
                letterSpacing: cW * 0.006,
                color: colour,
                textTransform: "uppercase",
                marginBottom: cW * 0.028
            }}>
            {children}
        </div>
    );
}

export function Headline({
    cW,
    children,
    colour = C.text,
    scale = 1
}: {
    cW: number;
    children: React.ReactNode;
    colour?: string;
    scale?: number;
}) {
    return (
        <div
            style={{
                fontFamily: "var(--font-inter)",
                fontWeight: 800,
                fontSize: cW * 0.093 * scale,
                lineHeight: 0.98,
                letterSpacing: `-${cW * 0.0032}px`,
                color: colour
            }}>
            {children}
        </div>
    );
}

/** Top-anchored caption block, the default for a portrait slide. */
export function Caption({
    cW,
    eyebrow,
    headline,
    align = "center",
    eyebrowColour,
    scale = 1
}: {
    cW: number;
    eyebrow: React.ReactNode;
    headline: React.ReactNode;
    align?: "center" | "left";
    eyebrowColour?: string;
    scale?: number;
}) {
    return (
        <div
            style={{
                position: "absolute",
                top: cW * 0.13,
                left: cW * 0.085,
                right: cW * 0.085,
                textAlign: align,
                zIndex: 5
            }}>
            <Eyebrow cW={cW} colour={eyebrowColour}>
                {eyebrow}
            </Eyebrow>
            <Headline cW={cW} scale={scale}>
                {headline}
            </Headline>
        </div>
    );
}

/* ------------------------------------------------------------------- slides */

export type SlideProps = {cW: number; cH: number};
export type SlideDef = {id: string; component: (p: SlideProps) => React.JSX.Element};

export const frame: React.CSSProperties = {
    width: "100%",
    height: "100%",
    position: "relative",
    overflow: "hidden",
    background: C.base
};

/* ------------------------------------------------------------------- motifs */

export function CardWall({cW, cH}: {cW: number; cH: number}) {
    const tints = Object.values(ACCENT);
    const cardW = cW * 0.105;
    const cardH = cardW * 1.5;
    const gap = cW * 0.028;
    const cols = Math.ceil((cW * 1.5) / (cardW + gap));
    const rows = Math.ceil((cH * 1.2) / (cardH + gap));
    return (
        <div
            style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: cW * 1.5,
                height: cH * 1.2,
                transform: "translate(-50%, -50%) rotate(-8deg)",
                pointerEvents: "none"
            }}>
            {Array.from({length: rows}).map((_, r) => (
                <div key={r} style={{display: "flex", gap, marginBottom: gap, marginLeft: r % 2 ? cardW * 0.5 : 0}}>
                    {Array.from({length: cols}).map((_, c) => (
                        <div
                            key={c}
                            style={{
                                width: cardW,
                                height: cardH,
                                flexShrink: 0,
                                borderRadius: cW * 0.014,
                                background: tints[(r * cols + c) % tints.length],
                                opacity: 0.14
                            }}
                        />
                    ))}
                </div>
            ))}
        </div>
    );
}

export function TraceMotif({
    cW,
    cH,
    colour,
    opacity = 1
}: {
    cW: number;
    cH: number;
    colour: string;
    opacity?: number;
}) {
    const pts: [number, number][] = [
        [-0.04, 0.9],
        [0.16, 0.72],
        [0.3, 0.7],
        [0.48, 0.48],
        [0.62, 0.46],
        [0.8, 0.22],
        [1.04, 0.16]
    ];
    const path = pts.map(([x, y], i) => `${i ? "L" : "M"}${x * cW} ${y * cH}`).join(" ");
    return (
        <svg
            width={cW}
            height={cH}
            style={{position: "absolute", inset: 0, opacity, pointerEvents: "none"}}
            aria-hidden="true">
            <path
                d={path}
                fill="none"
                stroke={colour}
                strokeWidth={cW * 0.006}
                strokeLinecap="round"
                strokeDasharray={`${cW * 0.001} ${cW * 0.026}`}
                opacity={0.55}
            />
            {pts.slice(1, -1).map(([x, y]) => (
                <circle key={`${x}`} cx={x * cW} cy={y * cH} r={cW * 0.011} fill={colour} opacity={0.75} />
            ))}
        </svg>
    );
}

export function CatalogueColumns({cW, cH, colour}: {cW: number; cH: number; colour: string}) {
    const cols = 5;
    const rows = 30;
    const barH = cH * 0.0125;
    const gap = cH * 0.0115;
    return (
        <div
            style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                justifyContent: "center",
                gap: cW * 0.028,
                transform: "rotate(-6deg) scale(1.3)",
                pointerEvents: "none"
            }}>
            {Array.from({length: cols}).map((_, c) => (
                <div
                    key={c}
                    style={{
                        display: "flex",
                        flexDirection: "column",
                        gap,
                        marginTop: c % 2 ? cH * 0.035 : 0
                    }}>
                    {Array.from({length: rows}).map((_, r) => (
                        <div
                            key={r}
                            style={{
                                // Varied widths, because a column of identical
                                // bars is a loading skeleton and a column of
                                // ragged ones is a list of names.
                                width: cW * (0.1 + ((r * 5 + c * 3) % 7) * 0.013),
                                height: barH,
                                borderRadius: barH / 2,
                                background: colour,
                                opacity: 0.06 + ((r * 7 + c * 3) % 5) * 0.022
                            }}
                        />
                    ))}
                </div>
            ))}
        </div>
    );
}

export function GhostTraces({cW, cH, colour}: {cW: number; cH: number; colour: string}) {
    const layers = [0.5, 0.36, 0.25, 0.16, 0.09];
    return (
        <div style={{position: "absolute", left: 0, top: cH * 0.2, width: cW, height: cH * 0.34}}>
            {layers.map((opacity, i) => (
                <div
                    key={opacity}
                    style={{
                        position: "absolute",
                        inset: 0,
                        transform: `translateY(${i * cH * 0.035}px) scaleY(${1 - i * 0.06})`
                    }}>
                    <TraceMotif cW={cW} cH={cH * 0.34} colour={colour} opacity={opacity} />
                </div>
            ))}
        </div>
    );
}

export function MarkGrid({cW, cH}: {cW: number; cH: number}) {
    const tints = [ACCENT.mint, ACCENT.lilac, ACCENT.peach, ACCENT.sky, ACCENT.blossom, ACCENT.oolong];
    const cols = 5;
    const rows = 7;
    const size = cW * 0.135;
    const gap = cW * 0.045;
    return (
        <div
            style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap,
                transform: "rotate(-5deg) scale(1.25)",
                pointerEvents: "none"
            }}>
            {Array.from({length: rows}).map((_, r) => (
                <div key={r} style={{display: "flex", gap}}>
                    {Array.from({length: cols}).map((_, c) => {
                        const i = r * cols + c;
                        return (
                            <div
                                key={c}
                                style={{
                                    width: size,
                                    height: size,
                                    borderRadius: size * 0.26,
                                    background: tints[i % tints.length],
                                    opacity: 0.1 + ((i * 3) % 4) * 0.035
                                }}
                            />
                        );
                    })}
                </div>
            ))}
        </div>
    );
}
