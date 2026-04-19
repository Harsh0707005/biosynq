import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
