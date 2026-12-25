import type { NextConfig } from "next";
const config: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  devIndicators: false,
  async redirects() { return [{ source: "/", destination: "/sg", permanent: false }]; },
};
export default config;
