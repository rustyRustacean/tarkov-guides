import { afterEach, describe, expect, it, vi } from "vitest";

import { assetPath } from "./asset-cdn";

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

  it("adds an encoded version to the CDN URL", () => {
    vi.stubEnv("NEXT_PUBLIC_ASSET_CDN_URL", "https://cdn.example.com");
    expect(assetPath("/images/community/tarkov-dev.jpg", "2026-11-20 b")).toBe(
      "https://cdn.example.com/images/community/tarkov-dev.jpg?v=2026-11-20%20b",
    );
  });
});
