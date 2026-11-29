import type { NextConfig } from "next";
const nextConfig: NextConfig = { poweredByHeader: false, output: "standalone", images: { remotePatterns: [{ protocol: "https", hostname: "**.telesco.pe" }] } };
export default nextConfig;
