import { afterEach, describe, expect, it, vi } from "vitest";

import { assetPath, assetVersionSearch } from "./asset-cdn";

describe("assetPath", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns the local path when no CDN is configured, without a version", () => {
    vi.stubEnv("NEXT_PUBLIC_ASSET_CDN_URL", "");
    expect(assetPath("/images/community/tarkov-dev.jpg", "2026-11-20")).toBe(
      "/images/community/tarkov-dev.jpg",
    );
  });

  it("prefixes the CDN origin", () => {
    vi.stubEnv("NEXT_PUBLIC_ASSET_CDN_URL", "https://cdn.example.com");
    expect(assetPath("/maps/svg/Reserve.svg")).toBe("https://cdn.example.com/maps/svg/Reserve.svg");
  });

  it("adds the version to the CDN URL", () => {
    vi.stubEnv("NEXT_PUBLIC_ASSET_CDN_URL", "https://cdn.example.com");
    expect(assetPath("/images/community/tarkov-dev.jpg", "e2c126509ba1")).toBe(
      "https://cdn.example.com/images/community/tarkov-dev.jpg?v=e2c126509ba1",
    );
  });

  it.each(["e2c126509ba1", "2026-11-20 b", "it's", "a&b=c", "%41"])(
    "encodes version %j exactly as a parsed URL reports its query, which the image pattern is matched against",
    (version) => {
      const search = assetVersionSearch(version);
      expect(new URL(`https://cdn.example.com/x.jpg${search}`).search).toBe(search);
      expect(new URLSearchParams(search).get("v")).toBe(version);
    },
  );
});
