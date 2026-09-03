import type { NextConfig } from "next";

const nextConfig: NextConfig = {
	// cacheComponents leaks I/O across requests on workerd: opennextjs-cloudflare#1318.
	// useCache keeps the "use cache" directive working without it.
	experimental: { useCache: true },
	images: { unoptimized: true },
	async redirects() {
		return [
			{
				source: "/",
				destination: "/chat",
				permanent: false,
			},
		];
	},
};

export default nextConfig;

import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
initOpenNextCloudflareForDev();
