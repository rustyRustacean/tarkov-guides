import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithQueryClient } from "@/test/render-with-providers";

import { PublicLibraryPicker } from "./PublicLibraryPicker";

import type { Preset } from "../../types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const CODE = "bcdefghjkm";
const EDIT_KEY = "E".repeat(43);
const ID = "abcdefghjk";
const PRESET: Preset = {
  id: ID,
  name: "Bolt-action specialist",
  description: "",
  rules: [{ id: "r1", kind: "ban", target: { type: "category", id: "body-armor" } }],
  sourcePublicId: ID,
};
const LIST = [
  { id: ID, name: "Bolt-action specialist", uses: 4, rules: 1, publishedAt: 1 },
  { id: "cdefghjkmn", name: "Pistol only", uses: 0, rules: 2, publishedAt: 1 },
];

const fetchMock = vi.fn<typeof fetch>();

function serve(adopt: [number, unknown]) {
  fetchMock.mockImplementation((input) => {
    const url = typeof input === "string" ? input : "";
    const [status, body] = url.endsWith("/adopt-preset") ? adopt : [200, { presets: LIST }];
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  });
}

async function openAndUse(name: string, onAdopt = vi.fn()) {
  renderWithQueryClient(<PublicLibraryPicker code={CODE} editKey={EDIT_KEY} onAdopt={onAdopt} />);
  fireEvent.click(screen.getByRole("button", { name: "Start from the public library" }));
  const dialog = await screen.findByRole("dialog");
  const row = (await within(dialog).findByText(name)).closest("li");
  if (!row) throw new Error("no row");
  fireEvent.click(within(row).getByRole("button", { name: "Use it" }));
  return { dialog, onAdopt };
}

describe("PublicLibraryPicker", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("adopts a library preset with the event's edit key and hands back its copy", async () => {
    serve([200, { preset: PRESET, counted: true }]);
    const { onAdopt } = await openAndUse("Bolt-action specialist");
    await vi.waitFor(() => {
      expect(onAdopt).toHaveBeenCalledWith(expect.objectContaining({ sourcePublicId: ID }));
    });
    const adopt = fetchMock.mock.calls.find(([url]) => url === `/api/events/${CODE}/adopt-preset`);
    expect(adopt?.[1]?.body).toBe(JSON.stringify({ editKey: EDIT_KEY, presetId: ID }));
    await vi.waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("filters the list by name", async () => {
    serve([200, { preset: PRESET, counted: true }]);
    renderWithQueryClient(<PublicLibraryPicker code={CODE} editKey={EDIT_KEY} onAdopt={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Start from the public library" }));
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByText("Pistol only");
    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search presets" }), {
      target: { value: "pistol" },
    });
    expect(within(dialog).queryByText("Bolt-action specialist")).not.toBeInTheDocument();
  });

  it("shows the reason when adopting fails and keeps the dialog open", async () => {
    serve([404, { error: "not-found", reason: "This preset isn't in the library." }]);
    const { dialog, onAdopt } = await openAndUse("Pistol only");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("isn't in the library");
    expect(onAdopt).not.toHaveBeenCalled();
  });
});
