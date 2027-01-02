const isProd = process.env.NODE_ENV === "production";
const assetPrefix = isProd ? "/forms" : "";

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@geiger/ui", "@geiger/notify"],
  assetPrefix,
  // Tailscale Serve hostnames (machine.tailnet.ts.net) need `**` to span both labels
  allowedDevOrigins: ["127.0.0.1", "**.ts.net"],
  env: {
    NEXT_PUBLIC_ASSET_PREFIX: assetPrefix,
  },
  async rewrites() {
    return [
      {
        source: "/forms/_next/:path*",
        destination: "/_next/:path*",
      },
      {
        source: "/forms/:file(logo1\\.svg)",
        destination: "/:file",
      },
    ];
  },
};

export default nextConfig;
