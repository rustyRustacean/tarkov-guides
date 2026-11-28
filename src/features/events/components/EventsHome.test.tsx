import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithQueryClient } from "@/test/render-with-providers";

import {
  forgetPublishedPreset,
  parsePublishedPresets,
  rememberPublishedPreset,
} from "../lib/my-published-presets-storage";

import { EventsHome } from "./EventsHome";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const ID = "abcdefghjk";
const MANAGE_KEY = "M".repeat(43);
const fetchMock = vi.fn<typeof fetch>();

function libraryOf(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `abcdefghj${"kmnpqrstuv"[i] ?? "w"}`,
    name: `Preset ${String(i + 1)}`,
    uses: count - i,
    rules: 1,
    publishedAt: 1,
  }));
}

describe("EventsHome", () => {
  beforeEach(() => {
    window.localStorage.clear();
    forgetPublishedPreset(ID);
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ presets: libraryOf(8) })));
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("shows the five most used library presets and a link to the whole library", async () => {
    renderWithQueryClient(<EventsHome />);
    const section = screen.getByRole("region", { name: "Preset library" });
    expect(await within(section).findByText("Preset 1")).toBeInTheDocument();
    expect(within(section).getByText("Preset 5")).toBeInTheDocument();
    expect(within(section).queryByText("Preset 6")).not.toBeInTheDocument();
    expect(within(section).getByRole("link", { name: /Browse the library/ })).toHaveAttribute(
      "href",
      "/resources/events/presets",
    );
  });

  it("lists this browser's published presets, and Forget removes the manage key", () => {
    rememberPublishedPreset({ id: ID, manageKey: MANAGE_KEY, name: "Bolt only" });
    renderWithQueryClient(<EventsHome />);
    const section = screen.getByRole("region", { name: "Your published presets" });
    expect(within(section).getByRole("link", { name: "Bolt only" })).toHaveAttribute(
      "href",
      `/resources/events/presets/${ID}`,
    );
    fireEvent.click(within(section).getByRole("button", { name: "Forget" }));
    expect(
      parsePublishedPresets(window.localStorage.getItem("tarkovguides.events.published.v1") ?? ""),
    ).toEqual([]);
    expect(
      screen.queryByRole("region", { name: "Your published presets" }),
    ).not.toBeInTheDocument();
  });
});
