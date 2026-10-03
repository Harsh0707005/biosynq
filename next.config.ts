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
    "/*": ["./docs/Uveraa_SKU_Master_List.xlsx", "./docs/Uveraa_Ingredient_Master_List.xlsx"],
  },
  async redirects() {
    return [
      // The thank-you page moved; old links were sent by email and WhatsApp, so they keep working.
      {
        source: "/plan/thank-you",
        destination: "/plan/thank-you-spb",
        permanent: true,
      },
      {
        source: "/thank-you",
        destination: "/plan/thank-you-spb",
        permanent: true,
      },
      {
        source: "/thank-you-spb",
        destination: "/plan/thank-you-spb",
        permanent: true,
      },
      {
        source: "/report/deficiencies",
        destination: "/quiz/complete/funnel-analysis-report-generated",
        permanent: true,
      },
      {
        source: "/funnel/deficiencies",
        destination: "/quiz/complete/funnel-analysis-report-generated",
        permanent: true,
      },
      {
        source: "/funnel/analysis-report",
        destination: "/quiz/complete/funnel-analysis-report-generated",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
