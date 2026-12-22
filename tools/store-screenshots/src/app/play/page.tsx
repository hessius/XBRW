"use client";

/**
 * Google Play graphics for XBRW++: eight phone screenshots and the feature
 * graphic. Separate from the iPhone page because Play's rules differ:
 *
 * - The long side may be at most twice the short side, so Apple's 2.17:1
 *   canvases are refused. These are 1080x1920.
 * - No device imagery in the feature graphic, and none of another platform's
 *   hardware in the screenshots, so there is no iPhone frame here and the
 *   status bar is cropped off.
 * - Taglines should cover no more than a fifth of the image.
 * - No third-party brands in the artwork: nothing here names xBloom's app, and
 *   the community catalogue, which is full of roasters' packaging, is left out.
 *
 * The captures are the iPhone ones until Android captures exist. To swap them,
 * put the Android files in `public/screenshots/android/` and change `SOURCE`.
 */

import {useEffect, useState} from "react";

const SOURCE = {dir: "/screenshots/en", width: 1206, height: 2622, cropTop: 190};

const BRAND = "#FF007F";
const SKY = "#9FC3F0";
const PEACH = "#F0B98E";
const BLOSSOM = "#F0A0AB";
const MINT = "#97D8C4";
const LILAC = "#BDB2E8";
const OOLONG = "#DCC194";

function Dots({cW, size = 0.012, colour = "rgba(255,255,255,0.09)"}: {cW: number; size?: number; colour?: string}) {
    const step = cW * size;
    return (
        <div style={{
            position: "absolute", inset: 0,
            backgroundImage: `radial-gradient(circle, ${colour} ${step * 0.17}px, transparent ${step * 0.19}px)`,
            backgroundSize: `${step}px ${step}px`
        }}/>
    );
}

function Glow({cW, colour, x, y, size, opacity}: {
    cW: number; colour: string; x: string; y: string; size: number; opacity: number;
}) {
    const d = cW * size;
    return (
        <div style={{
            position: "absolute", left: x, top: y, width: d, height: d,
            marginLeft: -d / 2, marginTop: -d / 2, borderRadius: "50%",
            background: `radial-gradient(circle, ${colour} 0%, transparent 70%)`, opacity
        }}/>
    );
}

/** A capture with its status bar cropped off, on a plain rounded panel. */
function Screen({name, width, style}: {name: string; width: number; style?: React.CSSProperties}) {
    const k = width / SOURCE.width;
    return (
        <div style={{
            position: "absolute", width, height: (SOURCE.height - SOURCE.cropTop) * k,
            overflow: "hidden", borderRadius: width * 0.06, background: "#000",
            boxShadow: `0 0 0 ${width * 0.004}px rgba(255,255,255,0.22), 0 ${width * 0.04}px ${width * 0.12}px rgba(0,0,0,0.7)`,
            ...style
        }}>
            <img src={`${SOURCE.dir}/${name}.png`} alt="" draggable={false}
                 style={{display: "block", width: "100%", marginTop: -SOURCE.cropTop * k}}/>
        </div>
    );
}

type Slide = {id: string; eyebrow: string; tint: string; line: [string, string]; screens: string[]};

const SLIDES: Slide[] = [
    {id: "hero", eyebrow: "XBRW++", tint: BRAND, line: ["Brew straight", "from your phone"], screens: ["hero", "home", "brew"]},
    {id: "brew", eyebrow: "Bluetooth", tint: BRAND, line: ["Watch the pour", "happen"], screens: ["brew"]},
    {id: "stages", eyebrow: "Every stage", tint: PEACH, line: ["Change one degree.", "Or everything"], screens: ["stages"]},
    {id: "beyond", eyebrow: "No card needed", tint: BLOSSOM, line: ["Brew what a card", "cannot hold"], screens: ["recipe"]},
    {id: "library", eyebrow: "Your library", tint: LILAC, line: ["Every recipe,", "in one place"], screens: ["home"]},
    {id: "shelves", eyebrow: "Shelves", tint: MINT, line: ["A library that", "sorts itself"], screens: ["shelves"]},
    {id: "compare", eyebrow: "Compare", tint: SKY, line: ["See what changed", "between brews"], screens: ["compare"]},
    {id: "history", eyebrow: "History", tint: OOLONG, line: ["Every brew,", "kept"], screens: ["history"]}
];

function PhoneSlide({slide, cW, cH}: {slide: Slide; cW: number; cH: number}) {
    const top = cH * 0.215;
    const [main, left, right] = slide.screens;
    return (
        <div style={{position: "relative", width: cW, height: cH, overflow: "hidden", background: "#0A0508"}}>
            <Glow cW={cW} colour={slide.tint} x="50%" y="62%" size={1.7} opacity={0.42}/>
            <Dots cW={cW}/>
            <div style={{position: "absolute", top: cH * 0.04, left: 0, right: 0, textAlign: "center"}}>
                <div style={{
                    fontFamily: "var(--font-doto)", fontWeight: 800, fontSize: cW * 0.036,
                    letterSpacing: cW * 0.006, color: slide.tint, textTransform: "uppercase", marginBottom: cW * 0.018
                }}>{slide.eyebrow}</div>
                <div style={{
                    fontFamily: "var(--font-inter)", fontWeight: 800, fontSize: cW * 0.085,
                    lineHeight: 1.02, letterSpacing: -cW * 0.003, color: "#fff"
                }}>
                    {slide.line[0]}<br/><span style={{color: slide.tint}}>{slide.line[1]}</span>
                </div>
            </div>
            {left && <Screen name={left} width={cW * 0.6} style={{left: -cW * 0.13, top: top + cH * 0.09, transform: "rotate(-7deg)", opacity: 0.7}}/>}
            {right && <Screen name={right} width={cW * 0.6} style={{right: -cW * 0.13, top: top + cH * 0.09, transform: "rotate(7deg)", opacity: 0.7}}/>}
            <Screen name={main} width={cW * (left ? 0.68 : 0.76)}
                    style={{left: cW * (left ? 0.16 : 0.12), top}}/>
        </div>
    );
}

/** 1024x500. The brew graph and the app's own name, and nothing else. */
function Feature({cW, cH}: {cW: number; cH: number}) {
    const pts = [[0, .96], [.13, .82], [.27, .82], [.46, .63], [.6, .63], [.83, .24], [1, .24]];
    const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x * cW} ${y * cH}`).join(" ");
    return (
        <div style={{position: "relative", width: cW, height: cH, overflow: "hidden", background: "linear-gradient(120deg, #7A003D 0%, #C80064 55%, #FF2A92 100%)"}}>
            <Dots cW={cW} size={0.0125} colour="rgba(255,255,255,0.26)"/>
            <svg width={cW} height={cH} style={{position: "absolute", inset: 0}}>
                <path d={`${line} L${cW} ${cH} L0 ${cH} Z`} fill="rgba(40,0,20,0.34)"/>
                <path d={line} fill="none" stroke="#fff" strokeWidth={7} strokeLinejoin="round"/>
                {pts.slice(1, -1).map(([x, y]) => <circle key={x} cx={x * cW} cy={y * cH} r={11} fill="#fff"/>)}
            </svg>
            <div style={{position: "absolute", left: cW * 0.075, top: cH * 0.15, color: "#fff"}}>
                <div style={{fontFamily: "var(--font-doto)", fontWeight: 800, fontSize: 116, lineHeight: 1, letterSpacing: -2}}>XBRW++</div>
                <div style={{fontFamily: "var(--font-inter)", fontWeight: 700, fontSize: 34, marginTop: 10}}>Brew it. Keep it. Change it.</div>
            </div>
        </div>
    );
}

export default function PlayPage() {
    const [only, setOnly] = useState<string | null | undefined>(undefined);
    useEffect(() => setOnly(new URLSearchParams(window.location.search).get("only")), []);
    if (only === undefined) return null;
    if (only === "feature") return <div id="shot"><Feature cW={1024} cH={500}/></div>;
    const slide = SLIDES.find((s) => s.id === only);
    if (slide) return <div id="shot"><PhoneSlide slide={slide} cW={1080} cH={1920}/></div>;
    return (
        <div style={{display: "flex", flexWrap: "wrap", gap: 24, padding: 24}}>
            <Feature cW={1024} cH={500}/>
            {SLIDES.map((s) => <PhoneSlide key={s.id} slide={s} cW={1080} cH={1920}/>)}
        </div>
    );
}
