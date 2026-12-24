"use client";

/**
 * The App Store slides for iPad and iPhone Duo, and spare slides for iPhone.
 *
 * What is on each slide is in `../sets.json`, which the export script reads
 * too, so a slide is added in one place. This page only knows how a set is laid
 * out: a wide canvas has its caption on one line above the device, and an
 * upright one has it on two, as the iPhone slides in `../page.tsx` do.
 *
 * The captures come from `capture/`, not from hand-held devices. See the README.
 */

import {useEffect, useState} from "react";

import {
    ACCENT, C, CardWall, CatalogueColumns, DotScreen, Eyebrow, frame, GhostTraces, Glow, Headline, MarkGrid,
    Phone, TraceMotif
} from "../parts";
import sets from "../sets.json";

type Slide = {
    id: string; eyebrow: string; tint: string; line: string[]; shots: string[];
    motif?: string; scale?: number; end?: string;
    /** The Duo's other state, drawn with this one: a view of the closed or the open phone. */
    closed?: string; open?: string;
};
type DeviceSet = {name: string; captures: string; frame: string; sizes: {w: number; h: number}[]; slides: Slide[]};
const SETS = sets as Record<string, DeviceSet>;

/** Screen shape, and the bezel and corner as fractions of the screen's width. */
const FRAMES: Record<string, {ratio: number; bezel: number; corner: number}> = {
    ipad:  {ratio: 1376 / 1032, bezel: 0.017, corner: 0.022},
    duo:   {ratio: 951 / 669, bezel: 0.012, corner: 0.052},
    cover: {ratio: 466 / 678, bezel: 0.022, corner: 0.105}
};

/** A device drawn in CSS: Apple's own mock-ups may not be redistributed. */
function Slab({kind, src, width, style}: {kind: string; src: string; width: number; style?: React.CSSProperties}) {
    const {ratio, bezel, corner} = FRAMES[kind];
    const edge = width * bezel;
    const screen = width - edge * 2;
    return (
        <div style={{
            position: "absolute", width, height: screen / ratio + edge * 2, borderRadius: width * corner + edge,
            background: "#050505", boxSizing: "border-box", padding: edge,
            boxShadow: `inset 0 0 0 ${width * 0.0022}px #6B6B6B, inset 0 0 0 ${width * 0.0055}px #1C1C1C, `
                + `0 ${width * 0.03}px ${width * 0.09}px rgba(0,0,0,0.75)`,
            ...style
        }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" draggable={false}
                 style={{display: "block", width: "100%", height: "100%", borderRadius: width * corner}}/>
        </div>
    );
}

function Motif({slide, cW, cH, tint}: {slide: Slide; cW: number; cH: number; tint: string}) {
    switch (slide.motif) {
        // Lowered on a wide canvas, where it would otherwise end in the headline.
        case "trace":   return (
            <div style={{position: "absolute", left: 0, top: cH * (cW > cH ? 0.24 : 0.12), width: cW, height: cH * 0.6}}>
                <TraceMotif cW={cW} cH={cH * 0.6} colour={tint}/>
            </div>
        );
        case "ghosts":  return <GhostTraces cW={cW} cH={cH} colour={tint}/>;
        case "columns": return <CatalogueColumns cW={cW} cH={cH} colour={tint}/>;
        case "marks":   return <MarkGrid cW={cW} cH={cH}/>;
        case "wall":    return <CardWall cW={cW} cH={cH}/>;
        default:        return null;
    }
}

function DeviceSlide({set, slide, cW, cH}: {set: DeviceSet; slide: Slide; cW: number; cH: number}) {
    const wide = cW > cH;
    const tint = slide.tint === "brand" ? C.brand : ACCENT[slide.tint as keyof typeof ACCENT];
    const src = (view: string, device = set.captures) => `/screenshots/${device}/${view}.png`;
    const [main, second] = slide.shots;
    const type = wide ? cW * 0.56 : cW;

    return (
        <div style={frame}>
            <Motif slide={slide} cW={cW} cH={cH} tint={tint}/>
            <Glow cW={cW} colour={tint} x="50%" y={wide ? "62%" : "70%"} size={wide ? 1.45 : 1.6}
                  opacity={wide ? 0.55 : 0.42}/>
            {/* Dark behind the words, so a motif never runs through them. */}
            <Glow cW={cW} colour={C.base} x="50%" y="3%" size={wide ? 0.95 : 1.8} opacity={0.85}/>
            <DotScreen cW={cW} colour="rgba(255,255,255,0.09)" size={wide ? 0.0062 : 0.012}/>
            <div style={{
                position: "absolute", top: wide ? cH * 0.052 : cW * (set.frame === "phone" ? 0.13 : 0.075),
                left: 0, right: 0, textAlign: "center", zIndex: 5
            }}>
                <Eyebrow cW={type} colour={tint}>{slide.eyebrow}</Eyebrow>
                <Headline cW={type} scale={(slide.scale ?? 1) * 0.92}>
                    {slide.line[0]}{wide ? " " : <br/>}
                    <span style={{color: tint}}>{slide.line[1]}</span>{slide.end ?? "."}
                </Headline>
            </div>
            <Devices set={set} slide={slide} cW={cW} cH={cH} main={src(main)}
                     second={second === undefined ? undefined : src(second)}
                     other={slide.closed !== undefined ? src(slide.closed, "duo-cover")
                         : slide.open !== undefined ? src(slide.open, "duo") : undefined}/>
        </div>
    );
}

function Devices({set, slide, cW, cH, main, second, other}: {
    set: DeviceSet; slide: Slide; cW: number; cH: number; main: string; second?: string; other?: string;
}) {
    if (set.frame === "phone") {
        return (
            <>
                {second !== undefined && (
                    <Phone src={second} alt="" style={{
                        position: "absolute", bottom: 0, width: "62%", right: "-9%", opacity: 0.55,
                        transform: "translateY(-3%) rotate(7deg)"
                    }}/>
                )}
                <Phone src={main} alt={slide.eyebrow} style={{
                    position: "absolute", bottom: 0, width: second === undefined ? "76%" : "72%",
                    left: second === undefined ? "12%" : "4%",
                    transform: `translateY(12%) rotate(${second === undefined ? 0 : -3}deg)`
                }}/>
            </>
        );
    }
    if (cW > cH) {
        const top = cH * 0.225;
        if (second !== undefined) {
            return (
                <>
                    <Slab kind={set.frame} src={second} width={cW * 0.6}
                          style={{right: -cW * 0.05, top: top + cH * 0.01, transform: "rotate(5deg)", opacity: 0.6}}/>
                    <Slab kind={set.frame} src={main} width={cW * 0.72} style={{left: cW * 0.05, top: top + cH * 0.03}}/>
                </>
            );
        }
        if (other !== undefined) {
            return (
                <>
                    <Slab kind="duo" src={main} width={cW * 0.72} style={{left: cW * 0.045, top}}/>
                    <Slab kind="cover" src={other} width={cW * 0.29} style={{right: cW * 0.045, top: top + cH * 0.12}}/>
                </>
            );
        }
        // As large as leaves the whole screen on the canvas.
        const width = Math.min(cW * 0.82, (cH * 0.965 - top) * FRAMES[set.frame].ratio);
        return <Slab kind={set.frame} src={main} width={width} style={{left: (cW - width) / 2, top}}/>;
    }
    const top = cH * 0.255;
    const width = Math.min(cW * 0.8, (cH * 0.965 - top) * FRAMES[set.frame].ratio);
    return (
        <>
            {other !== undefined && (
                <Slab kind="duo" src={other} width={cW * 1.02}
                      style={{left: cW * 0.22, top: top + cH * 0.02, opacity: 0.6}}/>
            )}
            <Slab kind={set.frame} src={main} width={other === undefined ? width : cW * 0.62}
                  style={{left: other === undefined ? (cW - width) / 2 : cW * 0.07, top: top + (other === undefined ? 0 : cH * 0.1)}}/>
        </>
    );
}

/** `?set=ipad&only=brew&w=&h=` draws one slide and nothing else, for the export. */
export default function DevicesPage() {
    const [query, setQuery] = useState<URLSearchParams | null>(null);
    useEffect(() => setQuery(new URLSearchParams(window.location.search)), []);
    if (query === null) return null;

    const only = query.get("only");
    if (only !== null) {
        const set = SETS[query.get("set") ?? ""];
        const slide = set?.slides.find(({id}) => id === only);
        if (slide === undefined) return <p>No such slide</p>;
        const [cW, cH] = [Number(query.get("w")), Number(query.get("h"))];
        return (
            <div id="shot" style={{width: cW, height: cH, overflow: "hidden"}}>
                <DeviceSlide set={set} slide={slide} cW={cW} cH={cH}/>
            </div>
        );
    }
    return (
        <div style={{padding: 24, fontFamily: "monospace"}}>
            {Object.entries(SETS).map(([key, set]) => (
                <section key={key}>
                    <h2>{set.name}</h2>
                    <div style={{display: "flex", flexWrap: "wrap", gap: 16}}>
                        {set.slides.map((slide) => {
                            const [{w, h}] = set.sizes;
                            const width = w > h ? 480 : 260;
                            return (
                                <div key={slide.id} style={{width, height: width * h / w, overflow: "hidden"}}>
                                    <div style={{width: w, height: h, transform: `scale(${width / w})`, transformOrigin: "0 0"}}>
                                        <DeviceSlide set={set} slide={slide} cW={w} cH={h}/>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </section>
            ))}
        </div>
    );
}
