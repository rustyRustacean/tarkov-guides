import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SEASONAL_MODIFIERS } from "../data/seasonal-modifiers";

import { ModifierCard } from "./ModifierCard";

describe("ModifierCard", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("loads its icon from the site itself even with the asset CDN on, so the PNG export can reuse it", () => {
    vi.stubEnv("NEXT_PUBLIC_ASSET_CDN_URL", "https://cdn.example.com");
    const modifier = SEASONAL_MODIFIERS[0];
    if (!modifier) throw new Error("No modifiers");

    const { container } = render(<ModifierCard modifier={modifier} />);

    const src = container.querySelector("img")?.getAttribute("src") ?? "";
    expect(decodeURIComponent(src)).toContain(modifier.icon);
    expect(decodeURIComponent(src)).not.toContain("cdn.example.com");
  });
});
