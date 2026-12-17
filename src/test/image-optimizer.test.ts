import { describe, expect, it } from "vitest";

import nextConfig from "../../next.config";

describe("next.config images", () => {
  it("never uses Vercel's metered image optimizer", () => {
    expect(nextConfig.images?.unoptimized).toBe(true);
  });
});
