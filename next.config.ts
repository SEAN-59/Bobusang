import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingExcludes: { "/*": ["./private/**/*", "./temp/**/*", "./.env*"] },
  serverExternalPackages: ["pg"],
};

export default nextConfig;
