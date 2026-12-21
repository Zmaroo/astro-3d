import assert from "node:assert/strict";
import { test } from "node:test";

const origin = process.env.ASTRO_3D_TEST_URL ?? "http://127.0.0.1:3000";
const requireExtended = process.env.ASTRO_3D_TEST_REQUIRE_EXTENDED_HISTORICAL === "1";
const requireHistorical = requireExtended || process.env.ASTRO_3D_TEST_REQUIRE_HISTORICAL === "1";
const historicalKernels = {
    "de441-historical": "54a7dfad900c7d198c6a0fb4d6a93e91f14fec5f55b47e8da1fc042a8c0113be",
    "de441-2000-bce": "702e7499c381cef04b092b31e97177636f02daf04b474c5aa78356288a085911",
};
const denver = { latitude: 39.74, longitude: -104.99 };
const instant = "2000-01-15T19:00:00Z";

async function natalRequest(action, input) {
    const response = await fetch(new URL(`/api/natal/${action}`, origin), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
    });
    return { status: response.status, response: await response.json() };
}

function assertTimingChart(alternative, chart, scale) {
    assert.equal(alternative.status, "calculated");
    assert.equal(alternative.scale, scale);
    for (const field of [
        "deltaTModel", "deltaTSeconds", "ascendant", "midheaven", "longitudes", "houseCusps",
        "lunarNodes", "asteroids", "unavailableAsteroids",
    ]) {
        assert.deepEqual(alternative[field], chart[field], field);
    }
}

async function findBirthplaces(query) {
    const url = new URL("/api/birthplaces", origin);
    url.searchParams.set("q", query);
    const response = await fetch(url);
    assert.equal(response.status, 200);
    return (await response.json()).places;
}

test("A qualified city supplies the coordinates and time zone for a natal chart", async () => {
    const [city] = await findBirthplaces("Anaconda MT");
    assert.match(city.label, /^Anaconda, .*Montana, United States$/);
    assert.equal(city.timeZone, "America/Denver");
    assert.ok(city.latitude > 46 && city.latitude < 47);
    assert.ok(city.longitude < -112 && city.longitude > -113);
    const resolved = await natalRequest("resolve-time", {
        localTime: "2000-01-15T12:00",
        timeZone: city.timeZone,
    });
    assert.deepEqual(resolved, { status: 200, response: { instant } });
    const chart = await natalRequest("chart", {
        instant: resolved.response.instant,
        latitude: city.latitude,
        longitude: city.longitude,
        houseSystem: "placidus",
        zodiac: "tropical",
    });
    assert.equal(chart.status, 200, JSON.stringify(chart.response));
    assert.equal(chart.response.engineVersion, "0.29.1");
});

test("City lookup preserves ambiguous choices and accepts regional and alternate spellings", async () => {
    const [springfields, ontario, london, saoPaulo, tokyo, missing] = await Promise.all([
        findBirthplaces("Springfield"),
        findBirthplaces("Toronto, ON"),
        findBirthplaces("London, UK"),
        findBirthplaces("Sao Paulo, Brazil"),
        findBirthplaces("東京"),
        findBirthplaces("NoSuchBirthplaceXyz"),
    ]);
    assert.ok(springfields.some(({ label, timeZone }) => label.includes("Massachusetts") && timeZone === "America/New_York"));
    assert.ok(springfields.some(({ label, timeZone }) => label.includes("Illinois") && timeZone === "America/Chicago"));
    assert.equal(ontario[0].timeZone, "America/Toronto");
    assert.equal(london[0].timeZone, "Europe/London");
    assert.match(saoPaulo[0].label, /^São Paulo,/);
    assert.equal(tokyo[0].timeZone, "Asia/Tokyo");
    assert.deepEqual(missing, []);
});

test("Birthplace time resolves to an explicit UTC instant", async () => {
    const input = { localTime: "2000-01-15T12:00", timeZone: "America/Denver" };
    assert.deepEqual(await natalRequest("resolve-time", input), {
        status: 200,
        response: { instant },
    });
    const newYork = await natalRequest("resolve-time", { ...input, timeZone: "America/New_York" });
    assert.equal(newYork.status, 200);
    assert.equal(newYork.response.instant, "2000-01-15T17:00:00Z");
});

test("A DST fold requires a choice and a DST gap is rejected", async () => {
    const input = { localTime: "2026-11-01T01:30", timeZone: "America/Denver" };
    const fold = await natalRequest("resolve-time", input);
    assert.equal(fold.status, 409);
    assert.equal(fold.response.code, "ambiguous_time");
    assert.deepEqual(fold.response.choices.map(({ occurrence, instant }) => [occurrence, instant]), [
        ["earlier", "2026-11-01T07:30:00Z"],
        ["later", "2026-11-01T08:30:00Z"],
    ]);
    const later = await natalRequest("resolve-time", { ...input, occurrence: "later" });
    assert.equal(later.status, 200);
    assert.equal(later.response.instant, "2026-11-01T08:30:00Z");
    const gap = await natalRequest("resolve-time", { ...input, localTime: "2026-03-08T02:30" });
    assert.equal(gap.status, 422);
    assert.equal(gap.response.code, "nonexistent_time");
});

test("Natal charts return engine axes and the requested house system", async () => {
    const input = { instant, ...denver };
    const [wholeSign, placidus] = await Promise.all([
        natalRequest("chart", { ...input, houseSystem: "whole-sign" }),
        natalRequest("chart", { ...input, houseSystem: "placidus" }),
    ]);
    assert.equal(wholeSign.status, 200);
    assert.equal(placidus.status, 200);
    assert.equal(wholeSign.response.engineVersion, "0.29.1");
    assert.equal(wholeSign.response.eclipticFrame, "standard");
    assert.equal(wholeSign.response.positionMode, "apparent");
    assert.equal(wholeSign.response.observer, "geocentric");
    assert.equal(wholeSign.response.elevationM, 0);
    assert.equal(wholeSign.response.kernel.name, "DE440");
    assert.equal(wholeSign.response.deltaTModel, "default");
    assert.equal(Object.hasOwn(wholeSign.response, "lunarNodes"), false);
    assert.equal(Object.hasOwn(wholeSign.response, "asteroids"), false);
    assert.equal(Object.hasOwn(wholeSign.response, "timingSensitivity"), false);
    assert.equal(wholeSign.response.timePolicy, "utc-to-tt");
    assert.equal(wholeSign.response.houseSystem, "whole-sign");
    assert.equal(wholeSign.response.houseCusps[0] % 30, 0);
    assert.notEqual(wholeSign.response.ascendant, wholeSign.response.houseCusps[0]);
    assert.notEqual(wholeSign.response.midheaven, wholeSign.response.houseCusps[9]);
    assert.ok(Math.abs(wholeSign.response.ascendant - placidus.response.ascendant) < 1e-9);
    assert.ok(Math.abs(wholeSign.response.midheaven - placidus.response.midheaven) < 1e-9);
});

test("Natal observer and position settings change lunar longitude and preserve house geometry", async () => {
    const input = { instant, ...denver, houseSystem: "alcabitius" };
    const topocentric = { observer: "topocentric", elevationM: 1609.5 };
    const [geocentric, apparent, geometric] = await Promise.all([
        natalRequest("chart", input),
        natalRequest("chart", { ...input, ...topocentric }),
        natalRequest("chart", { ...input, ...topocentric, positionMode: "geometric" }),
    ]);
    assert.equal(geocentric.status, 200, JSON.stringify(geocentric.response));
    for (const [mode, chart] of [["apparent", apparent], ["geometric", geometric]]) {
        assert.equal(chart.status, 200, JSON.stringify(chart.response));
        assert.equal(chart.response.observer, topocentric.observer);
        assert.equal(chart.response.elevationM, topocentric.elevationM);
        assert.equal(chart.response.positionMode, mode);
        assert.equal(chart.response.ascendant, geocentric.response.ascendant);
        assert.equal(chart.response.midheaven, geocentric.response.midheaven);
        assert.deepEqual(chart.response.houseCusps, geocentric.response.houseCusps);
        assert.equal(chart.response.moonFraction, geocentric.response.moonFraction);
    }
    assert.ok(Math.abs(apparent.response.longitudes.Moon - geocentric.response.longitudes.Moon) > 0.4);
    assert.ok(Math.abs(apparent.response.longitudes.Moon - geometric.response.longitudes.Moon) > 1e-4);
});

test("Natal charts opt into each Lilith variant as a separate geocentric point", async () => {
    const input = { instant, ...denver, houseSystem: "alcabitius" };
    const trueLilith = "true-black-moon-lilith";
    const interpolatedLilith = "interpolated-black-moon-lilith";
    const [plain, trueOnly, both] = await Promise.all([
        natalRequest("chart", input),
        natalRequest("chart", { ...input, derivedPoints: [trueLilith] }),
        natalRequest("chart", {
            ...input, derivedPoints: [trueLilith, interpolatedLilith],
            positionMode: "geometric", observer: "topocentric", elevationM: 1609,
        }),
    ]);
    for (const chart of [plain, trueOnly, both]) {
        assert.equal(chart.status, 200, JSON.stringify(chart.response));
    }
    assert.equal(Object.hasOwn(plain.response, "derivedPointLongitudes"), false);
    assert.deepEqual(Object.keys(trueOnly.response.derivedPointLongitudes), [trueLilith]);
    const longitudes = both.response.derivedPointLongitudes;
    assert.equal(longitudes[trueLilith], trueOnly.response.derivedPointLongitudes[trueLilith]);
    assert.ok(Number.isFinite(longitudes[trueLilith]));
    assert.ok(Number.isFinite(longitudes[interpolatedLilith]));
    assert.notEqual(longitudes[trueLilith], longitudes[interpolatedLilith]);
});

test("An ancient TT chart uses the eccentricity-corrected interpolated Lilith", async () => {
    const requestedPoint = "interpolated-black-moon-lilith";
    const chart = await natalRequest("chart", {
        historical: { dateTime: "-1999-08-31T23:41:37.776487", calendar: "gregorian", scale: "tt" },
        latitude: 32.54,
        longitude: 44.42,
        houseSystem: "alcabitius",
        derivedPoints: [requestedPoint],
    });
    if (!requireExtended && ["date_out_of_range", "historical_kernel_unavailable"].includes(chart.response.code)) {
        assert.equal(chart.status, 422);
        return;
    }
    assert.equal(chart.status, 200, JSON.stringify(chart.response));
    assert.equal(chart.response.kernel.profile, "de441-2000-bce");
    const longitude = chart.response.derivedPointLongitudes[requestedPoint];
    // DE441's physical apogee longitude at this matched TT is 274.3174915°.
    assert.ok(Math.abs(longitude - 274.3174915) < 0.025);
    const [alternative] = chart.response.timingSensitivity.alternatives;
    assert.equal(alternative.status, "calculated");
    assert.equal(alternative.derivedPointLongitudes[requestedPoint], longitude);
});

test("The added house systems calculate distinct cusps for the same natal chart", async () => {
    const input = { instant, ...denver, zodiac: "lahiri" };
    const charts = {};
    for (const houseSystem of ["equal-mc", "vehlow", "porphyry", "sripati", "alcabitius"]) {
        const chart = await natalRequest("chart", { ...input, houseSystem });
        assert.equal(chart.status, 200, JSON.stringify(chart.response));
        assert.equal(chart.response.houseSystem, houseSystem);
        assert.equal(chart.response.zodiac, input.zodiac);
        assert.equal(chart.response.houseCusps.length, 12);
        charts[houseSystem] = chart.response;
    }

    const equalMc = charts["equal-mc"];
    assert.ok(Math.abs(equalMc.houseCusps[9] - equalMc.midheaven) < 1e-9);
    assert.ok(Math.abs((charts.vehlow.ascendant - charts.vehlow.houseCusps[0] + 360) % 360 - 15) < 1e-9);
    assert.notDeepEqual(charts.sripati.houseCusps, charts.porphyry.houseCusps);
    const alcabitius = charts.alcabitius;
    assert.ok(Math.abs(alcabitius.houseCusps[0] - alcabitius.ascendant) < 1e-9);
    assert.ok(Math.abs(alcabitius.houseCusps[9] - alcabitius.midheaven) < 1e-9);
    assert.notDeepEqual(alcabitius.houseCusps, charts.porphyry.houseCusps);
    for (const houseSystem of ["vehlow", "porphyry", "sripati", "alcabitius"]) {
        assert.deepEqual(charts[houseSystem].longitudes, equalMc.longitudes);
    }
});

test("Natal charts forward each zodiac and return Pluto and lunar illumination", async () => {
    const input = { instant, ...denver, houseSystem: "whole-sign" };
    const modes = ["tropical", "lahiri", "fagan-bradley"];
    const [legacy, ...charts] = await Promise.all([
        natalRequest("chart", input),
        ...modes.map((zodiac) => natalRequest("chart", { ...input, zodiac })),
    ]);
    assert.deepEqual(legacy, charts[0]);
    for (const [index, chart] of charts.entries()) {
        assert.equal(chart.status, 200);
        assert.equal(chart.response.zodiac, modes[index]);
        assert.equal(chart.response.houseCusps[0] % 30, 0);
        assert.ok(chart.response.longitudes.Pluto >= 0 && chart.response.longitudes.Pluto < 360);
        assert.ok(chart.response.moonFraction > 0 && chart.response.moonFraction < 1);
        assert.equal(chart.response.moonFraction, legacy.response.moonFraction);
    }
    assert.equal(new Set(charts.map(({ response }) => response.longitudes.Pluto)).size, 3);

    const invalid = await natalRequest("chart", { ...input, zodiac: "sidereal" });
    assert.equal(invalid.status, 422);
    assert.equal(invalid.response.code, "invalid_zodiac");
});

test("The natal endpoint returns only the selected lunar node pair", async () => {
    const input = { instant, ...denver, houseSystem: "placidus" };
    const [off, mean, truth] = await Promise.all([
        natalRequest("chart", input),
        natalRequest("chart", { ...input, lunarNodes: "mean" }),
        natalRequest("chart", { ...input, lunarNodes: "true" }),
    ]);
    assert.equal(off.status, 200);
    assert.equal(Object.hasOwn(off.response, "lunarNodes"), false);

    for (const [model, chart] of [["mean", mean], ["true", truth]]) {
        assert.equal(chart.status, 200);
        const { lunarNodes, ...otherChartFields } = chart.response;
        assert.deepEqual(otherChartFields, off.response);
        assert.equal(lunarNodes.model, model);
        assert.ok(lunarNodes.north >= 0 && lunarNodes.north < 360);
        assert.ok(lunarNodes.south >= 0 && lunarNodes.south < 360);
        assert.ok(Math.abs(lunarNodes.south - (lunarNodes.north + 180) % 360) < 1e-9);
    }
    assert.notEqual(mean.response.lunarNodes.north, truth.response.lunarNodes.north);

    const invalid = await natalRequest("chart", { ...input, lunarNodes: "both" });
    assert.equal(invalid.status, 422);
    assert.equal(invalid.response.code, "invalid_lunar_nodes");
});

test("Asteroid batches and optional natal points agree on configured bodies", async () => {
    const names = ["Ceres", "Pallas", "Juno", "Vesta"];
    const batchInput = { start: instant, stepHours: 6, count: 3 };
    const batch = await natalRequest("asteroid-positions", batchInput);
    assert.equal(batch.status, 200);
    const { positions, ...times } = batch.response;
    assert.deepEqual(times, batchInput);
    const configured = Object.keys(positions);
    for (const name of configured) {
        assert.ok(names.includes(name));
        assert.equal(positions[name].length, batchInput.count);
        for (const sample of positions[name]) {
            assert.equal(sample.length, 3);
            assert.ok(sample.every(Number.isFinite));
        }
        assert.notDeepEqual(positions[name][0], positions[name][1]);
    }

    const input = { instant, ...denver, houseSystem: "placidus" };
    const selected = ["Ceres", "Vesta"];
    const [off, on] = await Promise.all([
        natalRequest("chart", input),
        natalRequest("chart", { ...input, asteroids: selected }),
    ]);
    assert.equal(off.status, 200);
    assert.equal(on.status, 200);
    const { asteroids, unavailableAsteroids, ...otherChartFields } = on.response;
    assert.deepEqual(otherChartFields, off.response);
    assert.deepEqual(Object.keys(asteroids), selected.filter((name) => configured.includes(name)));
    assert.deepEqual(unavailableAsteroids, selected.filter((name) => !configured.includes(name)));
    for (const { longitude, speed } of Object.values(asteroids)) {
        assert.ok(longitude >= 0 && longitude < 360);
        assert.ok(Number.isFinite(speed));
    }
    const earlier = await natalRequest("chart", { ...input, instant: "1800-07-12T12:00:00Z", asteroids: selected });
    assert.equal(earlier.status, 200);
    assert.deepEqual(earlier.response.asteroids, {});
    assert.deepEqual(earlier.response.unavailableAsteroids, selected);
    assert.equal(Object.keys(earlier.response.longitudes).length, 10);
});

test("Scene endpoint returns geometric samples and their sky frame", async () => {
    const input = { start: instant, stepMinutes: 30, count: 241 };
    const batch = await natalRequest("scene-positions", input);
    assert.equal(batch.status, 200);
    const { positions, icrsToEcliptic, ...window } = batch.response;
    assert.deepEqual(window, input);
    assert.equal(icrsToEcliptic.length, 2);
    for (const matrix of icrsToEcliptic) {
        assert.equal(matrix.length, 3);
        for (const row of matrix) {
            assert.equal(row.length, 3);
            assert.ok(row.every(Number.isFinite));
        }
    }
    assert.notDeepEqual(icrsToEcliptic[0], icrsToEcliptic[1]);
    assert.deepEqual(Object.keys(positions).sort(), [
        "Jupiter", "Mars", "Mercury", "Moon", "Neptune", "Saturn", "Sun", "Uranus", "Venus",
    ]);
    for (const samples of Object.values(positions)) {
        assert.equal(samples.length, input.count);
        for (const sample of samples) {
            assert.equal(sample.length, 3);
            assert.ok(sample.every(Number.isFinite));
        }
        assert.notDeepEqual(samples[0], samples[1]);
    }

    const unsupported = await natalRequest("scene-positions", {
        ...input, start: "1000-01-01T00:00:00Z",
    });
    assert.equal(unsupported.status, 422);
    assert.equal(unsupported.response.code, "date_out_of_range");
});

test("Chiron is an optional natal point", async () => {
    const input = { instant, ...denver, houseSystem: "placidus" };
    const base = await natalRequest("chart", input);
    const withChiron = await natalRequest("chart", { ...input, asteroids: ["Chiron"] });
    assert.equal(base.status, 200);
    assert.equal(withChiron.status, 200);
    const { asteroids, unavailableAsteroids, ...chart } = withChiron.response;
    assert.deepEqual(chart, base.response);
    if (Object.hasOwn(asteroids, "Chiron")) {
        assert.deepEqual(Object.keys(asteroids), ["Chiron"]);
        const { longitude, speed } = asteroids.Chiron;
        assert.ok(longitude >= 0 && longitude < 360);
        assert.ok(Number.isFinite(speed));
        assert.deepEqual(unavailableAsteroids, []);
    } else {
        assert.deepEqual(asteroids, {});
        assert.deepEqual(unavailableAsteroids, ["Chiron"]);
    }

    const earlier = await natalRequest("chart", { ...input, instant: "1800-07-12T12:00:00Z", asteroids: ["Chiron"] });
    assert.equal(earlier.status, 200);
    assert.deepEqual(earlier.response.asteroids, {});
    assert.deepEqual(earlier.response.unavailableAsteroids, ["Chiron"]);
});

test("The natal endpoint preserves the archived clockwise polar cusps", async () => {
    // The three tropical reversed fixtures per system from the v0.12 Astro-3D replay.
    // UTC instants are the original UT1 instants converted with the v0.12 time model.
    const cases = [
        { latitude: 80, instant: "2055-05-11T04:00:07.807941Z", regiomontanus: 5 },
        { latitude: 89, instant: "2055-05-11T04:00:07.807941Z", regiomontanus: 4 },
        { latitude: 89, instant: "2055-05-11T08:00:07.808076Z", regiomontanus: 4 },
    ];
    const circle = (angle) => (angle % 360 + 360) % 360;
    for (const houseSystem of ["regiomontanus", "campanus"]) {
        for (const { latitude, instant, regiomontanus } of cases) {
            const chart = await natalRequest("chart", { latitude, longitude: 0, instant, houseSystem });
            assert.equal(chart.status, 200);
            const { ascendant, midheaven, houseCusps, longitudes } = chart.response;
            assert.equal(ascendant, houseCusps[0]);
            assert.equal(midheaven, houseCusps[9]);
            const widths = houseCusps.map((cusp, i) => circle(cusp - houseCusps[(i + 1) % 12]));
            assert.ok(Math.abs(widths.reduce((sum, value) => sum + value, 0) - 360) < 1e-8);
            const moonHouse = houseCusps.findIndex((cusp, i) => circle(cusp - longitudes.Moon) < widths[i]) + 1;
            assert.equal(moonHouse, houseSystem === "campanus" ? 6 : regiomontanus);
        }
    }
});

test("An unavailable polar house system returns an explicit error", async () => {
    const chart = await natalRequest("chart", { instant, latitude: 80, longitude: 0, houseSystem: "koch" });
    assert.equal(chart.status, 422);
    assert.equal(chart.response.code, "house_unavailable");
});

test("Alcabitius calculates at high latitude and reports unavailable at the geographic poles", async () => {
    const input = { instant: "2055-05-11T04:00:07.807941Z", longitude: 0, houseSystem: "alcabitius" };
    const chart = await natalRequest("chart", { ...input, latitude: 80 });
    assert.equal(chart.status, 200, JSON.stringify(chart.response));
    const { houseSystem, ascendant, midheaven, houseCusps } = chart.response;
    assert.equal(houseSystem, "alcabitius");
    assert.equal(houseCusps.length, 12);
    assert.equal(houseCusps[0], ascendant);
    assert.equal(houseCusps[9], midheaven);
    for (const latitude of [-90, 90]) {
        const pole = await natalRequest("chart", { ...input, latitude });
        assert.equal(pole.status, 422);
        assert.equal(pole.response.code, "house_unavailable");
    }
});

test("Historical calendars route BCE and pre-1550 charts through the pinned DE441 profile", async () => {
    const input = {
        latitude: 39,
        longitude: 35,
        houseSystem: "equal",
        zodiac: "lahiri",
        lunarNodes: "true",
        asteroids: ["Chiron"],
    };
    const historical = { dateTime: "-0584-05-28T12:00", calendar: "julian", scale: "tt" };
    const chart = await natalRequest("chart", { ...input, historical });
    if (!requireHistorical && chart.response.code === "historical_kernel_unavailable") {
        assert.equal(chart.status, 422);
        return;
    }

    assert.equal(chart.status, 200);
    const { response } = chart;
    assert.equal(response.kernel.name, "DE441");
    assert.ok(Object.hasOwn(historicalKernels, response.kernel.profile));
    assert.equal(response.kernel.sha256, historicalKernels[response.kernel.profile]);
    assert.equal(response.deltaTModel, "de441-adjusted");
    assert.equal(response.timePolicy, "historical-tt");
    assert.ok(Math.abs(response.historical.julianDate + response.historical.fraction - 1507900) < 1e-9);
    assert.equal(response.historical.calendar, "julian");
    assert.equal(response.historical.scale, "tt");
    assert.equal(Object.hasOwn(response, "instant"), false);
    assert.ok(response.longitudes.Pluto >= 0 && response.longitudes.Pluto < 360);
    assert.equal(response.lunarNodes.model, "true");
    assert.equal(response.houseCusps.length, 12);
    assert.deepEqual(response.unavailableAsteroids, ["Chiron"]);

    const ut1 = await natalRequest("chart", { ...input, historical: { ...historical, scale: "ut1" } });
    assert.equal(ut1.status, 200);
    assert.equal(ut1.response.timePolicy, "historical-ut1");
    assert.notEqual(ut1.response.longitudes.Moon, response.longitudes.Moon);

    const julian = await natalRequest("chart", {
        ...input,
        historical: { dateTime: "1500-07-01T12:34:56.123456", calendar: "julian", scale: "tt" },
    });
    const gregorian = await natalRequest("chart", {
        ...input,
        historical: { dateTime: "1500-07-11T12:34:56.123456", calendar: "gregorian", scale: "tt" },
    });
    assert.equal(julian.status, 200);
    assert.equal(gregorian.status, 200);
    assert.equal(julian.response.historical.julianDate, gregorian.response.historical.julianDate);
    assert.equal(julian.response.historical.fraction, gregorian.response.historical.fraction);
    assert.deepEqual(julian.response.longitudes, gregorian.response.longitudes);

    const early = await natalRequest("chart", {
        ...input,
        historical: { dateTime: "-2000-12-31T12:00", calendar: "gregorian", scale: "tt" },
    });
    assert.equal(early.status, 422);
    assert.equal(early.response.code, "date_out_of_range");
});

test("Historical charts opt into the Vondrák frame and preserve the recorded instant and clock", async () => {
    const input = {
        latitude: 39,
        longitude: 35,
        houseSystem: "placidus",
        historical: { dateTime: "-0584-05-28T12:00", calendar: "julian", scale: "tt" },
    };
    const invalid = await natalRequest("chart", { ...input, eclipticFrame: "unknown" });
    assert.equal(invalid.status, 422);
    assert.equal(invalid.response.code, "invalid_ecliptic_frame");

    const [legacy, standard, vondrak] = await Promise.all([
        natalRequest("chart", input),
        natalRequest("chart", { ...input, eclipticFrame: "standard" }),
        natalRequest("chart", { ...input, eclipticFrame: "vondrak" }),
    ]);
    assert.deepEqual(legacy, standard);
    if (!requireHistorical && standard.response.code === "historical_kernel_unavailable") {
        assert.deepEqual(vondrak, standard);
        return;
    }
    assert.equal(standard.status, 200);
    assert.equal(vondrak.status, 200);
    assert.equal(standard.response.eclipticFrame, "standard");
    assert.equal(vondrak.response.eclipticFrame, "vondrak");
    for (const field of ["historical", "kernel", "deltaTModel", "deltaTSeconds", "moonFraction"]) {
        assert.deepEqual(vondrak.response[field], standard.response[field]);
    }
    const moonShift = Math.abs(vondrak.response.longitudes.Moon - standard.response.longitudes.Moon) * 3600;
    assert.ok(moonShift > 0.1 && moonShift < 10, `Moon shifted ${moonShift} arcseconds`);
    assert.notDeepEqual(vondrak.response.houseCusps, standard.response.houseCusps);
});

test("Historical local mean solar time applies signed longitude across the calendar boundary", async () => {
    const historical = { dateTime: "1600-02-29T00:15:00.123456", calendar: "julian", scale: "local-mean" };
    for (const [longitude, greenwichTime] of [
        [30.125, "1600-02-28T22:14:30.123456"],
        [-30.125, "1600-02-29T02:15:30.123456"],
    ]) {
        const input = { latitude: 39, longitude, houseSystem: "placidus", historical };
        const [local, reference] = await Promise.all([
            natalRequest("chart", input),
            natalRequest("chart", { ...input, historical: { ...historical, dateTime: greenwichTime, scale: "ut1" } }),
        ]);
        assert.equal(local.status, 200);
        assert.equal(reference.status, 200);
        assert.equal(local.response.timePolicy, "historical-local-mean");
        assert.equal(local.response.historical.dateTime, historical.dateTime);
        assert.equal(local.response.historical.calendar, historical.calendar);
        assert.equal(local.response.historical.scale, historical.scale);
        assert.equal(local.response.kernel.name, "DE440");
        for (const field of ["ascendant", "midheaven"]) {
            assert.ok(Math.abs(local.response[field] - reference.response[field]) < 1e-8, field);
        }
        assert.ok(Math.abs(local.response.longitudes.Moon - reference.response.longitudes.Moon) < 1e-8);
    }
});

test("Historical solar-clock sensitivity replays the other interpretation at the same site", async () => {
    const historical = { dateTime: "2000-02-11T12:00", calendar: "gregorian", scale: "local-mean" };
    const input = { latitude: 39, longitude: 30, houseSystem: "placidus", lunarNodes: "true", asteroids: ["Ceres"], historical };
    const [mean, apparent] = await Promise.all([
        natalRequest("chart", input),
        natalRequest("chart", { ...input, historical: { ...historical, scale: "local-apparent" } }),
    ]);
    assert.equal(mean.status, 200);
    assert.equal(apparent.status, 200);
    assert.equal(apparent.response.timePolicy, "historical-local-apparent");
    assert.equal(apparent.response.historical.scale, "local-apparent");
    assert.equal(apparent.response.historical.dateTime, historical.dateTime);
    assert.equal(mean.response.timingSensitivity.alternatives.length, 1);
    assert.equal(apparent.response.timingSensitivity.alternatives.length, 1);
    const [apparentAlternative] = mean.response.timingSensitivity.alternatives;
    const [meanAlternative] = apparent.response.timingSensitivity.alternatives;
    assertTimingChart(apparentAlternative, apparent.response, "local-apparent");
    assertTimingChart(meanAlternative, mean.response, "local-mean");
    // In mid-February the apparent Sun runs about fourteen minutes behind the mean Sun.
    assert.ok(apparentAlternative.ut1OffsetSeconds > 800 && apparentAlternative.ut1OffsetSeconds < 900);
    assert.ok(Math.abs(apparentAlternative.ut1OffsetSeconds + meanAlternative.ut1OffsetSeconds) < 1e-6);
});

test("Historical recorded readings can be compared through the natal route", async () => {
    const lilith = "interpolated-black-moon-lilith";
    // Walther's egress, Schöner's 1544 folio O2v (PDF p. 113).
    const historical = { dateTime: "1485-03-16T17:28", calendar: "julian", scale: "local-apparent" };
    const input = {
        historical, latitude: 49.45, longitude: 11 + 5 / 60,
        houseSystem: "placidus", derivedPoints: [lilith],
    };
    const historicalComparison = { dateTime: "1485-03-16T17:28:00", scale: "local-mean" };
    const sameInstant = { dateTime: "1485-03-16T17:34:05.393959", scale: "local-mean" };
    const [primary, explicitMean, equalTime] = await Promise.all([
        natalRequest("chart", { ...input, historicalComparison }),
        natalRequest("chart", { ...input, historical: { ...historical, ...historicalComparison } }),
        natalRequest("chart", { ...input, historicalComparison: sameInstant }),
    ]);
    if (!requireHistorical && primary.response.code === "historical_kernel_unavailable") {
        assert.equal(primary.status, 422);
        return;
    }
    for (const result of [primary, explicitMean, equalTime]) {
        assert.equal(result.status, 200, JSON.stringify(result.response));
    }
    const chart = primary.response;
    const { recordedTime, alternatives } = chart.timingSensitivity;
    const [builtInMean] = alternatives;
    assertTimingChart(recordedTime, explicitMean.response, "local-mean");
    assertTimingChart(builtInMean, explicitMean.response, "local-mean");
    assert.equal(chart.historical.dateTime, historical.dateTime);
    assert.equal(recordedTime.dateTime, historicalComparison.dateTime);
    assert.ok(Math.abs(recordedTime.ut1OffsetSeconds + 365.393959) < 0.001);
    assert.deepEqual(recordedTime.derivedPointLongitudes, explicitMean.response.derivedPointLongitudes);
    assert.ok(chart.derivedPointLongitudes[lilith] < chart.houseCusps[1]);
    assert.ok(recordedTime.derivedPointLongitudes[lilith] > recordedTime.houseCusps[1]);

    const equivalent = equalTime.response.timingSensitivity.recordedTime;
    assert.equal(equivalent.status, "calculated");
    assert.equal(equivalent.dateTime, sameInstant.dateTime);
    assert.equal(equivalent.scale, sameInstant.scale);
    assert.ok(Math.abs(equivalent.ut1OffsetSeconds) < 1e-6);
    assert.ok(Math.abs(equivalent.ascendant - chart.ascendant) < 1e-8);
});

test("The natal route rejects recorded comparisons for civil or invalid historical readings", async () => {
    const historicalComparison = { dateTime: "1600-02-29T12:30", scale: "ut1" };
    const input = { ...denver, houseSystem: "placidus", historicalComparison };
    const cases = [
        { ...input, instant },
        {
            ...input,
            historical: { dateTime: "1600-02-28T12:00", calendar: "gregorian", scale: "ut1" },
            historicalComparison: { ...historicalComparison, dateTime: "1600-02-30T12:30" },
        },
    ];
    for (const payload of cases) {
        const invalid = await natalRequest("chart", payload);
        assert.equal(invalid.status, 422);
        assert.equal(invalid.response.code, "invalid_historical_comparison");
    }
});

test("A historical time window samples both sides of Halley's recorded contact", async () => {
    const historical = { dateTime: "1715-04-22T09:09:03", calendar: "julian", scale: "local-apparent" };
    const input = {
        historical, latitude: 51.51438383581459, longitude: -0.1092168657445023,
        houseSystem: "placidus", derivedPoints: ["interpolated-black-moon-lilith"],
    };
    const historicalTimeWindow = { earlierMinutes: 1, laterMinutes: 4 };
    const [sampled, latest, invalidCivil] = await Promise.all([
        natalRequest("chart", { ...input, historicalTimeWindow }),
        natalRequest("chart", { ...input, historical: { ...historical, dateTime: "1715-04-22T09:13:03" } }),
        natalRequest("chart", { ...denver, instant, houseSystem: "placidus", historicalTimeWindow }),
    ]);
    assert.equal(sampled.status, 200, JSON.stringify(sampled.response));
    assert.equal(latest.status, 200, JSON.stringify(latest.response));
    assert.equal(invalidCivil.status, 422);
    assert.equal(invalidCivil.response.code, "invalid_historical_time_window");
    const window = sampled.response.timingSensitivity.timeWindow;
    assert.equal(window.maxSampleSpacingSeconds, 60);
    assert.deepEqual(window.samples.map(({ offsetSeconds }) => offsetSeconds), [-60, 0, 60, 120, 180, 240]);
    const primary = window.samples[1];
    const end = window.samples.at(-1);
    assertTimingChart(primary, sampled.response, "local-apparent");
    assert.equal(end.status, "calculated");
    assert.ok(Math.abs(end.ascendant - latest.response.ascendant) < 1e-7);
    assert.ok(Math.abs(end.longitudes.Moon - latest.response.longitudes.Moon) < 1e-7);
    assert.ok(Math.abs(end.ascendant - primary.ascendant) > 0.7);
});

test("Refining matching historical window endpoints can reveal intermediate chart changes", async () => {
    // Constructed DE440 case near polar solar culmination with about nine seconds of daylight.
    const input = {
        historical: { dateTime: "2000-01-22T12:00:00", calendar: "gregorian", scale: "ut1" },
        latitude: 70.23162324664182, longitude: 2.874241695179908,
        houseSystem: "equal", derivedPoints: ["part-of-fortune"],
        historicalTimeWindow: { earlierMinutes: 0, laterMinutes: 1 },
    };
    const baseline = await natalRequest("chart", input);
    const refinement = await natalRequest("chart", {
        ...input, historicalTimeWindowRefinement: { startOffsetSeconds: 0, endOffsetSeconds: 60 },
    });
    assert.equal(baseline.status, 200, JSON.stringify(baseline.response));
    assert.equal(refinement.status, 200, JSON.stringify(refinement.response));
    const coarse = baseline.response.timingSensitivity.timeWindow.samples;
    assert.deepEqual(coarse.map(({ offsetSeconds }) => offsetSeconds), [0, 60]);
    assert.ok(coarse.every(({ partOfFortuneSect }) => partOfFortuneSect === "night"));
    const { samples, maxSampleSpacingSeconds } = refinement.response.timingSensitivity.timeWindow;
    assert.equal(samples.length, 22);
    assert.ok(maxSampleSpacingSeconds < 3);
    assert.deepEqual([samples[0].offsetSeconds, samples.at(-1).offsetSeconds], [0, 60]);
    const daytime = samples.filter(({ partOfFortuneSect }) => partOfFortuneSect === "day");
    assert.equal(daytime.length, 3);
    assert.ok(daytime.every(({ offsetSeconds }) => offsetSeconds > 18 && offsetSeconds < 28));
    assert.deepEqual(refinement.response.longitudes, baseline.response.longitudes);
});

test("Charts at 2000 BCE preserve independent frame and Earth rotation choices", async () => {
    const historical = { dateTime: "-1999-01-01T12:00", calendar: "gregorian", scale: "tt" };
    const input = { latitude: 19.826, longitude: -155.47, houseSystem: "placidus", historical, lunarNodes: "true" };
    for (const payload of [
        { ...input, deltaTModel: "default" },
        { ...denver, instant, houseSystem: "placidus", deltaTModel: "ancient-compatibility" },
    ]) {
        const invalid = await natalRequest("chart", payload);
        assert.equal(invalid.status, 422);
        assert.equal(invalid.response.code, "invalid_delta_t_model");
    }

    const baseline = await natalRequest("chart", input);
    if (!requireExtended && ["date_out_of_range", "historical_kernel_unavailable"].includes(baseline.response.code)) {
        assert.equal(baseline.status, 422);
        return;
    }
    assert.equal(baseline.status, 200);
    assert.equal(baseline.response.deltaTModel, "de441-adjusted");
    const alcabitius = await natalRequest("chart", {
        ...input,
        houseSystem: "alcabitius",
        eclipticFrame: "vondrak",
        deltaTModel: "ancient-compatibility",
    });
    assert.equal(alcabitius.status, 200, JSON.stringify(alcabitius.response));
    assert.equal(alcabitius.response.houseSystem, "alcabitius");
    assert.equal(alcabitius.response.kernel.profile, "de441-2000-bce");
    assert.equal(alcabitius.response.eclipticFrame, "vondrak");
    assert.equal(alcabitius.response.deltaTModel, "ancient-compatibility");
    assert.equal(alcabitius.response.houseCusps.length, 12);
    for (const eclipticFrame of ["standard", "vondrak"]) {
        const [adjusted, compatible] = await Promise.all([
            natalRequest("chart", { ...input, eclipticFrame, deltaTModel: "de441-adjusted" }),
            natalRequest("chart", { ...input, eclipticFrame, deltaTModel: "ancient-compatibility" }),
        ]);
        for (const [model, chart] of [["de441-adjusted", adjusted], ["ancient-compatibility", compatible]]) {
            assert.equal(chart.status, 200);
            assert.equal(chart.response.deltaTModel, model);
            assert.equal(chart.response.eclipticFrame, eclipticFrame);
            assert.equal(chart.response.kernel.profile, "de441-2000-bce");
            assert.equal(chart.response.kernel.sha256, historicalKernels["de441-2000-bce"]);
        }
        assert.deepEqual(adjusted.response.historical, compatible.response.historical);
        assert.deepEqual(adjusted.response.longitudes, compatible.response.longitudes);
        assert.ok(adjusted.response.deltaTSeconds - compatible.response.deltaTSeconds > 1290);
        assert.ok(compatible.response.ascendant - adjusted.response.ascendant > 6);
        assert.equal(adjusted.response.timingSensitivity.alternatives.length, 1);
        const [compatibleAlternative] = adjusted.response.timingSensitivity.alternatives;
        assertTimingChart(compatibleAlternative, compatible.response, "tt");
        const clockDifference = adjusted.response.deltaTSeconds - compatible.response.deltaTSeconds;
        assert.ok(Math.abs(compatibleAlternative.ut1OffsetSeconds - clockDifference) < 1e-6);
        if (eclipticFrame === "standard") {
            assert.deepEqual(baseline, adjusted);
        } else {
            assert.notEqual(baseline.response.longitudes.Moon, adjusted.response.longitudes.Moon);
        }
    }
    const ut1Input = { ...input, historical: { ...historical, scale: "ut1" } };
    const [ut1, ut1AlternativeChart] = await Promise.all([
        natalRequest("chart", ut1Input),
        natalRequest("chart", { ...ut1Input, deltaTModel: "ancient-compatibility" }),
    ]);
    assert.equal(ut1.status, 200);
    assert.equal(ut1AlternativeChart.status, 200);
    assert.equal(ut1.response.timePolicy, "historical-ut1");
    assert.equal(ut1.response.timingSensitivity.alternatives.length, 1);
    const [ut1Alternative] = ut1.response.timingSensitivity.alternatives;
    assertTimingChart(ut1Alternative, ut1AlternativeChart.response, "ut1");
    assert.ok(Math.abs(ut1Alternative.ut1OffsetSeconds) < 1e-6);
    assert.ok(Math.abs(ut1.response.longitudes.Moon - ut1Alternative.longitudes.Moon) > 0.1);

    const station = { positionMode: "geometric", observer: "topocentric", elevationM: 4205 };
    const [stationAdjusted, stationCompatible] = await Promise.all([
        natalRequest("chart", { ...input, ...station }),
        natalRequest("chart", { ...input, ...station, deltaTModel: "ancient-compatibility" }),
    ]);
    for (const chart of [stationAdjusted, stationCompatible]) {
        assert.equal(chart.status, 200, JSON.stringify(chart.response));
        assert.equal(chart.response.positionMode, station.positionMode);
        assert.equal(chart.response.observer, station.observer);
        assert.equal(chart.response.elevationM, station.elevationM);
    }
    const [stationAlternative] = stationAdjusted.response.timingSensitivity.alternatives;
    assertTimingChart(stationAlternative, stationCompatible.response, "tt");
    // A fixed TT still lets the topocentric Moon move as the UT1 station rotates.
    assert.notEqual(stationAdjusted.response.longitudes.Moon, stationCompatible.response.longitudes.Moon);
    assert.notEqual(stationAdjusted.response.longitudes.Moon, baseline.response.longitudes.Moon);
});

test("A clock sensitivity alternative outside kernel coverage keeps the original historical chart", async () => {
    const input = {
        latitude: 19.826,
        longitude: -155.47,
        houseSystem: "placidus",
        // With this UT1 input, the adjusted clock puts TT after the profile start,
        // and the compatibility clock puts TT before it.
        historical: { dateTime: "-2000-12-31T11:00", calendar: "gregorian", scale: "ut1" },
    };
    const primary = await natalRequest("chart", input);
    if (!requireExtended && ["date_out_of_range", "historical_kernel_unavailable"].includes(primary.response.code)) {
        assert.equal(primary.status, 422);
        return;
    }
    assert.equal(primary.status, 200);
    assert.equal(primary.response.kernel.profile, "de441-2000-bce");
    assert.equal(primary.response.houseCusps.length, 12);
    const [alternative] = primary.response.timingSensitivity.alternatives;
    assert.equal(alternative.scale, "ut1");
    assert.equal(alternative.deltaTModel, "ancient-compatibility");
    assert.equal(alternative.status, "unavailable");
    assert.equal(alternative.code, "date_out_of_range");
    assert.ok(alternative.message.length > 0);
});

test("Local apparent solar time can resolve inside coverage when the local mean time falls outside", async () => {
    const input = {
        latitude: 39,
        longitude: 0,
        houseSystem: "placidus",
        // The mean interpretation is outside DE441 by about 5½ minutes. The
        // apparent Sun was about 13½ minutes behind mean solar time here.
        historical: { dateTime: "-2000-12-31T10:45", calendar: "gregorian", scale: "local-apparent" },
    };
    const apparent = await natalRequest("chart", input);
    if (!requireExtended && ["date_out_of_range", "historical_kernel_unavailable"].includes(apparent.response.code)) {
        assert.equal(apparent.status, 422);
        return;
    }
    assert.equal(apparent.status, 200, JSON.stringify(apparent.response));
    assert.equal(apparent.response.kernel.profile, "de441-2000-bce");
    const mean = apparent.response.timingSensitivity.alternatives.find(({ scale }) => scale === "local-mean");
    assert.equal(mean.deltaTModel, "de441-adjusted");
    assert.equal(mean.status, "unavailable");
    assert.equal(mean.code, "date_out_of_range");
});

test("The DE441 to DE440 handoff uses one clock and preserves subsecond precision", async () => {
    const input = { ...denver, houseSystem: "placidus" };
    for (const [scale, beforeDate, afterDate] of [
        ["tt", "1549-12-31T23:59:59.999999", "1550-01-01T00:00:00"],
        ["ut1", "1549-12-31T23:56:41.978508", "1549-12-31T23:56:41.978509"],
    ]) {
        for (const [frame, deltaTModel] of [
            [undefined, undefined], ["vondrak", undefined],
            ["standard", "ancient-compatibility"], ["vondrak", "ancient-compatibility"],
        ]) {
            const chartAt = (dateTime) => natalRequest("chart", {
                ...input,
                eclipticFrame: frame,
                deltaTModel,
                historical: { dateTime, calendar: "gregorian", scale },
            });
            const [before, after] = await Promise.all([chartAt(beforeDate), chartAt(afterDate)]);
            assert.equal(after.status, 200);
            assert.equal(after.response.kernel.name, "DE440");
            assert.equal(after.response.deltaTModel, deltaTModel ?? "de441-adjusted");
            assert.equal(after.response.eclipticFrame, frame ?? "standard");
            if (!requireHistorical && before.response.code === "historical_kernel_unavailable") {
                assert.equal(before.status, 422);
                continue;
            }
            assert.equal(before.status, 200);
            assert.equal(before.response.kernel.name, "DE441");
            assert.equal(before.response.deltaTModel, after.response.deltaTModel);
            assert.equal(before.response.eclipticFrame, after.response.eclipticFrame);
            assert.ok(Math.abs(before.response.deltaTSeconds - after.response.deltaTSeconds) < 1e-7);
            assert.ok(Math.abs(before.response.longitudes.Moon - after.response.longitudes.Moon) < 0.001);
            for (const [index, cusp] of before.response.houseCusps.entries()) {
                const difference = (after.response.houseCusps[index] - cusp + 540) % 360 - 180;
                assert.ok(Math.abs(difference) * 3600 < 0.001, `${scale} ${after.response.eclipticFrame} cusp ${index + 1}`);
            }
        }
    }
    const invalid = await natalRequest("chart", {
        ...input,
        historical: { dateTime: "1500-02-29T12:00", calendar: "gregorian", scale: "tt" },
    });
    assert.equal(invalid.status, 422);
    assert.equal(invalid.response.code, "invalid_historical_time");
});
