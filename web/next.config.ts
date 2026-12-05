import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/birthplaces": ["./data/geonames-cities.json.gz"],
  },
};

export default nextConfig;
