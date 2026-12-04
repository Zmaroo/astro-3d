"use client";

import { useId } from "react";

import { getZodiacSign, ZODIAC_SIGNS, type ChartResult } from "@/lib/astrology";
import { degToRad, normalizeDegrees } from "@/lib/time";

import { houseLabelLongitudes, spreadWheelLabels } from "./houseWheelGeometry";

const CENTER = 216;
const ZODIAC_OUTER_RADIUS = 182;
const ZODIAC_INNER_RADIUS = 149;
const HOUSE_INNER_RADIUS = 67;
const PLANET_MARK_RADIUS = 129;
const PLANET_LABEL_RADIUS = 103;
const ZODIAC_GLYPHS = ["♈", "♉", "♊", "♋", "♌", "♍", "♎", "♏", "♐", "♑", "♒", "♓"];
const ZODIAC_FILLS = ["#28233d", "#1a3034", "#252e44", "#222745"];
const PLANET_GLYPHS: Readonly<Record<string, string>> = {
    Sun: "☉", Moon: "☽", Mercury: "☿", Venus: "♀", Mars: "♂", Jupiter: "♃",
    Saturn: "♄", Uranus: "♅", Neptune: "♆", Pluto: "♇",
};
const SYMBOL_FONT = "Apple Symbols, Segoe UI Symbol, Noto Sans Symbols 2, sans-serif";
const AXIS_INNER_RADIUS = 76;
const AXIS_MARK_RADIUS = 188;
const AXIS_LABEL_RADIUS = 203;

function wheelPoint(longitude: number, radius: number, anchor: number) {
    // Zodiac longitude increases counterclockwise from the shared left-side anchor.
    const angle = degToRad(longitude - anchor);
    return { x: CENTER - radius * Math.cos(angle), y: CENTER + radius * Math.sin(angle) };
}

function rayPath(longitude: number, inner: number, outer: number, anchor: number) {
    const start = wheelPoint(longitude, inner, anchor);
    const end = wheelPoint(longitude, outer, anchor);
    return `M ${start.x} ${start.y} L ${end.x} ${end.y}`;
}

function zodiacWedge(longitude: number, anchor: number) {
    const outerStart = wheelPoint(longitude, ZODIAC_OUTER_RADIUS, anchor);
    const outerEnd = wheelPoint(longitude + 30, ZODIAC_OUTER_RADIUS, anchor);
    const innerStart = wheelPoint(longitude, ZODIAC_INNER_RADIUS, anchor);
    const innerEnd = wheelPoint(longitude + 30, ZODIAC_INNER_RADIUS, anchor);
    return `M ${outerStart.x} ${outerStart.y} A ${ZODIAC_OUTER_RADIUS} ${ZODIAC_OUTER_RADIUS} 0 0 0 ${outerEnd.x} ${outerEnd.y}`
        + ` L ${innerEnd.x} ${innerEnd.y} A ${ZODIAC_INNER_RADIUS} ${ZODIAC_INNER_RADIUS} 0 0 1 ${innerStart.x} ${innerStart.y} Z`;
}

function zodiacPosition(longitude: number) {
    const { degree, sign } = getZodiacSign(normalizeDegrees(longitude));
    return `${(Math.floor(degree * 100) / 100).toFixed(2)}° ${sign}`;
}

export function HouseComparisonWheel({ chart, label, changedPlanets, anchorLongitude = chart.ascendant }: {
    chart: ChartResult;
    label: string;
    changedPlanets: ReadonlySet<string>;
    anchorLongitude?: number;
}) {
    const id = useId();
    const houseCenters = houseLabelLongitudes(chart.houses.map(({ degree }) => degree));
    const planetLabels = spreadWheelLabels(chart.planets.map(({ lon }) => lon), 16);
    const axes = [
        { label: "ASC", name: "Ascendant", longitude: chart.ascendant, color: "#c4b5fd" },
        { label: "MC", name: "Midheaven", longitude: chart.midheaven, color: "#67e8f9" },
    ];
    const axisLabels = spreadWheelLabels(axes.map(({ longitude }) => longitude), 10);

    return (
        <svg
            viewBox={`0 0 ${CENTER * 2} ${CENTER * 2}`}
            role="img"
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-details`}
            className="mx-auto block h-auto w-full max-w-[29rem]"
        >
            <title id={`${id}-title`}>{label} natal chart wheel</title>
            <desc id={`${id}-details`}>
                {axes.map(({ name, longitude }) => `${name} ${zodiacPosition(longitude)}.`).join(" ")}{" "}
                {chart.planets.map(({ name, lon, house }) => (
                    `${name} ${zodiacPosition(lon)}, house ${house}${changedPlanets.has(name) ? ", changes house" : ""}.`
                )).join(" ")}
            </desc>
            <circle cx={CENTER} cy={CENTER} r={ZODIAC_OUTER_RADIUS} fill="#101626" />
            {ZODIAC_SIGNS.map((sign, index) => {
                const longitude = index * 30;
                const position = wheelPoint(longitude + 15, 165.5, anchorLongitude);
                return (
                    <g key={sign}>
                        <title>{sign}</title>
                        <path d={zodiacWedge(longitude, anchorLongitude)} fill={ZODIAC_FILLS[index % 4]} stroke="#404963" />
                        <text {...position} textAnchor="middle" dominantBaseline="central" fontSize={24} fontFamily={SYMBOL_FONT} fill="#e0e7ff">
                            {ZODIAC_GLYPHS[index]}&#xFE0E;
                        </text>
                    </g>
                );
            })}
            {Array.from({ length: 36 }, (_, index) => (
                <path
                    key={index}
                    d={rayPath(index * 10, ZODIAC_OUTER_RADIUS, ZODIAC_OUTER_RADIUS + (index % 3 === 0 ? 4 : 2), anchorLongitude)}
                    stroke={index % 3 === 0 ? "#68758d" : "#48516b"}
                />
            ))}
            <circle cx={CENTER} cy={CENTER} r={HOUSE_INNER_RADIUS} fill="#111c30" stroke="#3b4863" />
            <circle cx={CENTER} cy={CENTER} r={PLANET_MARK_RADIUS} fill="none" stroke="#27334a" />
            {chart.houses.map(({ number, degree }, index) => {
                const longitude = houseCenters[index];
                const position = wheelPoint(longitude, 140, anchorLongitude);
                const halfWidth = Math.abs(normalizeDegrees(longitude - degree + 180) - 180);
                return (
                    <g key={number}>
                        <title>House {number} cusp at {zodiacPosition(degree)}</title>
                        <path d={rayPath(degree, HOUSE_INNER_RADIUS, ZODIAC_INNER_RADIUS, anchorLongitude)} stroke="#535d79" />
                        <text {...position} textAnchor="middle" dominantBaseline="central" fill="#c7d2ee" fontSize={Math.min(13, Math.max(7, halfWidth * 3))} fontWeight={600}>
                            {number}
                        </text>
                    </g>
                );
            })}
            {axes.map(({ label: axisLabel, name, longitude, color }, index) => {
                const marker = wheelPoint(longitude, AXIS_MARK_RADIUS, anchorLongitude);
                const text = wheelPoint(axisLabels[index], AXIS_LABEL_RADIUS, anchorLongitude);
                return (
                    <g key={axisLabel}>
                        <title>{name} {zodiacPosition(longitude)}</title>
                        <path d={rayPath(longitude, AXIS_INNER_RADIUS, AXIS_MARK_RADIUS, anchorLongitude)} stroke={color} strokeOpacity={0.64} strokeDasharray="3 3" />
                        <circle cx={marker.x} cy={marker.y} r={2.5} fill={color} />
                        <text {...text} textAnchor="middle" dominantBaseline="central" fontSize={10} fontWeight={700} fill={color}>{axisLabel}</text>
                    </g>
                );
            })}
            {chart.planets.map(({ name, lon, house }, index) => {
                const moved = changedPlanets.has(name);
                const accent = moved ? "#facc66" : "#8392b2";
                const marker = wheelPoint(lon, PLANET_MARK_RADIUS, anchorLongitude);
                const text = wheelPoint(planetLabels[index], PLANET_LABEL_RADIUS, anchorLongitude);
                return (
                    <g key={name} data-planet={name} data-house-change={moved}>
                        <title>{name} {zodiacPosition(lon)}, house {house}{moved ? " (changes house)" : ""}</title>
                        <path d={`M ${marker.x} ${marker.y} L ${text.x} ${text.y}`} stroke={accent} strokeOpacity={0.65} />
                        <circle cx={marker.x} cy={marker.y} r={moved ? 3 : 2} fill={accent} />
                        <circle cx={text.x} cy={text.y} r={12} fill={moved ? "#3a2b16" : "#19253a"} stroke={accent} strokeWidth={moved ? 2 : 1} />
                        <text {...text} textAnchor="middle" dominantBaseline="central" fill={moved ? "#fde68a" : "#e2e8f0"} fontSize={16} fontFamily={SYMBOL_FONT}>
                            {PLANET_GLYPHS[name] ?? name.slice(0, 1)}&#xFE0E;
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}
