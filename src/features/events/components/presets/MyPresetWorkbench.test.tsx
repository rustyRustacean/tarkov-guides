import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithQueryClient } from "@/test/render-with-providers";

import { buildCatalogIndex } from "../../catalog/catalog-index";
import { deleteMyPreset, saveMyPreset } from "../../lib/my-presets-storage";

import { MyPresetWorkbench } from "./MyPresetWorkbench";

import type { Preset } from "../../types";

const replace = vi.fn();
// One object, like Next's own router, which keeps its identity across renders.
const router = { push: vi.fn(), replace };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  // Next's own search params follow the address bar once replaceAddress has synced it.
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/shared/lib/tarkov-api/use-tarkov-game-data", () => ({
  useTarkovGameData: () => ({ data: { items: [] }, isPending: false }),
}));
const index = buildCatalogIndex({
  version: 1,
  categories: [
    { id: "body-armor", name: "Body armor", slug: "body-armor", parent: null, icon: null },
  ],
  items: {},
});
vi.mock("../../catalog/use-item-catalog", () => ({
  useItemCatalog: () => ({ index, isPending: false, isError: false }),
}));

const SAVED: Preset = {
  id: "local-1",
  name: "Bolt-action specialist",
  description: "",
  rules: [{ id: "r1", kind: "ban", target: { type: "category", id: "body-armor" } }],
};

describe("MyPresetWorkbench publishing", () => {
  beforeEach(() => {
    window.localStorage.clear();
    saveMyPreset(SAVED);
  });
  afterEach(() => {
    deleteMyPreset(SAVED.id);
    replace.mockReset();
    // The workbench reads `?id=` from the address, so no test may leave one behind.
    window.history.replaceState(null, "", "/");
  });

  it("saves a new preset and opens the publish dialog without remounting", async () => {
    window.history.replaceState(null, "", "/resources/events/my-presets/edit");
    renderWithQueryClient(<MyPresetWorkbench id={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Publish to the public library?");
    expect(window.location.search).toMatch(/^\?id=[\w-]+$/);
    expect(
      // The open modal hides the page from the accessibility tree.
      screen.getByRole("heading", { name: "Edit preset", hidden: true }),
    ).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });
  // Back to the page after its first save: Next restores the render it cached
  // for the id-less address, so the id only comes from the address bar.
  it("opens the saved preset when the address has its id but the page passed none", () => {
    window.history.replaceState(null, "", `/resources/events/my-presets/edit?id=${SAVED.id}`);
    renderWithQueryClient(<MyPresetWorkbench id={null} />);
    expect(screen.getByRole("heading", { name: "Edit preset" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue(SAVED.name);
  });

  it("opens the publish dialog straight away for a saved preset", async () => {
    renderWithQueryClient(<MyPresetWorkbench id={SAVED.id} />);
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });
});
