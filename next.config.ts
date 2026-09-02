import type { NextConfig } from "next";

const nextConfig: NextConfig = {
	cacheComponents: true,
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
