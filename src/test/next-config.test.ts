import { afterEach, describe, expect, it, vi } from "vitest";

import nextConfig from "../../next.config";
import communityPreviews from "../features/resources/data/community-previews.json";

describe("next.config", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("keeps optimized images for 31 days", () => {
    expect(nextConfig.images?.minimumCacheTTL).toBe(2678400);
  });

  it("gives the asset folders' cache header only to files inside them, never to a page at the folder's path", async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    const assetSources = rules
      .map((rule) => rule.source)
      .filter((source) => /^\/(maps|videos|images)\//.test(source));

    expect(assetSources.sort()).toEqual(["/images/:path+", "/maps/:path+", "/videos/:path+"]);
  });

  it.each(["production", "preview"])(
    "fails a Vercel %s build that has no asset CDN origin",
    async (vercelEnv) => {
      vi.stubEnv("VERCEL", "1");
      vi.stubEnv("VERCEL_ENV", vercelEnv);
      vi.stubEnv("NEXT_PUBLIC_ASSET_CDN_URL", "");
      await expect(import("../../next.config")).rejects.toThrow(/NEXT_PUBLIC_ASSET_CDN_URL/);
    },
  );

  it("lets a local `vercel dev` (VERCEL set, development env) run without the CDN", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_ASSET_CDN_URL", "");
    const { default: config } = await import("../../next.config");
    expect(config.images?.remotePatterns).toEqual([]);
  });

  it("lets the optimizer fetch only CDN images under /images/, unversioned or at a community screenshot's current version", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_ASSET_CDN_URL", "https://cdn.example.com");
    const { default: config } = await import("../../next.config");
    const patterns = config.images?.remotePatterns ?? [];

    expect(patterns[0]).toEqual({
      protocol: "https",
      hostname: "cdn.example.com",
      pathname: "/images/**",
      search: "",
    });
    const previews = Object.values(communityPreviews);
    expect(patterns).toHaveLength(1 + previews.length);
    for (const preview of previews) {
      expect(patterns).toContainEqual({
        protocol: "https",
        hostname: "cdn.example.com",
        pathname: preview.src,
        search: `?v=${preview.version}`,
      });
    }
  });

  it.each(["https://cdn.example.com/", "https://cdn.example.com/assets", "http://cdn.example.com"])(
    "refuses an asset CDN origin that isn't a bare https origin: %s",
    async (origin) => {
      vi.stubEnv("NEXT_PUBLIC_ASSET_CDN_URL", origin);
      await expect(import("../../next.config")).rejects.toThrow(/bare https origin/);
    },
  );
});
