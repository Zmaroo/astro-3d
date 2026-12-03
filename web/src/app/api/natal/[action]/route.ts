const noStore = { "Cache-Control": "no-store" };

function fail(status: number, code: string, message: string) {
    return Response.json({ code, message }, { status, headers: noStore });
}

export async function POST(request: Request, context: { params: Promise<{ action: string }> }) {
    const { action } = await context.params;
    if (action !== "resolve-time" && action !== "chart" && action !== "asteroid-positions"
        && action !== "scene-positions" && action !== "orbit-trails") {
        return fail(404, "unknown_action", "Unknown natal chart operation.");
    }

    let data: unknown;
    try {
        data = await request.json();
    } catch {
        return fail(400, "invalid_request", "The natal chart request must contain JSON.");
    }

    try {
        const service = process.env.CHART_EPHEMERIS_URL ?? "http://127.0.0.1:8765";
        const upstream = await fetch(new URL(`/${action}`, service), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
            cache: "no-store",
            signal: AbortSignal.timeout(10000),
        });
        return Response.json(await upstream.json(), { status: upstream.status, headers: noStore });
    } catch {
        return fail(503, "engine_unavailable", "The natal chart engine is temporarily unavailable. Please try again.");
    }
}
