import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {},
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = { ...config.resolve.fallback, fs: false, path: false };
    }
    return config;
  },
  outputFileTracingIncludes: {
    "/*": ["./docs/Uveraa_SKU_Master_List.xlsx"],
  },
  async redirects() {
    return [
      {
        source: "/report/deficiencies",
        destination: "/funnel/analysis-report",
        permanent: true,
      },
      {
        source: "/funnel/deficiencies",
        destination: "/funnel/analysis-report",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
