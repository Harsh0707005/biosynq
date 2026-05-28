import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/*": ["./docs/Uveraa_SKU_Master_List.xlsx"],
  },
  async redirects() {
    return [
      {
        source: "/report/deficiencies",
        destination: "/funnel/deficiencies",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
