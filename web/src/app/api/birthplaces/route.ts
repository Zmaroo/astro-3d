import { MAX_BIRTHPLACE_QUERY_LENGTH, normalizeBirthplaceQuery } from "@/lib/birthplace";
import { searchBirthplaces } from "@/lib/birthplaceCatalog";

const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
    const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
    const name = normalizeBirthplaceQuery(query.split(",")[0]);
    if (query.length > MAX_BIRTHPLACE_QUERY_LENGTH || [...name].length < 2) {
        return Response.json({ message: "Enter a city name with at least two characters." }, { status: 400, headers });
    }
    try {
        return Response.json({ places: await searchBirthplaces(query) }, { headers });
    } catch {
        return Response.json({ message: "City search is unavailable. You can still enter coordinates." }, { status: 503, headers });
    }
}
