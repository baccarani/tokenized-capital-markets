import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // This app lives in a subdirectory of the Hardhat project; pin the
  // Turbopack root so it does not infer the parent repo as the workspace.
  turbopack: {
    root: import.meta.dirname,
  },
};

export default nextConfig;
