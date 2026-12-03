import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithQueryClient } from "@/test/render-with-providers";

import { PublicPresetLibrary } from "./PublicPresetLibrary";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const fetchMock = vi.fn<typeof fetch>();

function reply(status: number, body: unknown) {
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

const PRESETS = [
  { id: "abcdefghjk", name: "DMR specialist", uses: 5, rules: 4, publishedAt: 1 },
  { id: "bcdefghjkm", name: "Bolt-action specialist", uses: 2, rules: 3, publishedAt: 1 },
  { id: "cdefghjkmn", name: "Pistol only", uses: 0, rules: 1, publishedAt: 1 },
];

function shownNames(): string[] {
  return within(screen.getByRole("list"))
    .getAllByRole("link")
    .map((link) => link.textContent);
}

describe("PublicPresetLibrary", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("lists presets in the server's ranked order, with their use counts", async () => {
    reply(200, { presets: PRESETS });
    renderWithQueryClient(<PublicPresetLibrary />);
    expect(await screen.findByText("DMR specialist")).toBeInTheDocument();
    expect(shownNames()).toEqual(["DMR specialist", "Bolt-action specialist", "Pistol only"]);
    expect(screen.getByText(/Used by 5 events/)).toBeInTheDocument();
    expect(screen.getByText(/Not used in an event yet/)).toBeInTheDocument();
    expect(within(screen.getByRole("list")).getAllByRole("link")[0]).toHaveAttribute(
      "href",
      "/resources/events/presets/abcdefghjk",
    );
  });

  it("filters by name as you type, ignoring case", async () => {
    reply(200, { presets: PRESETS });
    renderWithQueryClient(<PublicPresetLibrary />);
    const search = await screen.findByRole("searchbox", { name: "Search presets" });
    fireEvent.change(search, { target: { value: "SPECIALIST" } });
    expect(shownNames()).toEqual(["DMR specialist", "Bolt-action specialist"]);
    fireEvent.change(search, { target: { value: "shotgun" } });
    expect(screen.getByText("No presets match that search.")).toBeInTheDocument();
  });

  it("says so when nothing is published yet", async () => {
    reply(200, { presets: [] });
    renderWithQueryClient(<PublicPresetLibrary />);
    expect(await screen.findByText(/No presets are published yet/)).toBeInTheDocument();
  });

  it("says so when the library doesn't load", async () => {
    reply(500, { error: "server-error", reason: "The preset library is unavailable right now." });
    renderWithQueryClient(<PublicPresetLibrary />);
    expect(await screen.findByText(/didn't load/)).toBeInTheDocument();
  });
});
