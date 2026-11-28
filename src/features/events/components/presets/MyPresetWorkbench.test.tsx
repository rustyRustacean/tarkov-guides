import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildCatalogIndex } from "../../catalog/catalog-index";
import { deleteMyPreset, saveMyPreset } from "../../lib/my-presets-storage";

import { MyPresetWorkbench } from "./MyPresetWorkbench";

import type { Preset } from "../../types";

const replace = vi.fn();
// One object, like Next's own router, which keeps its identity across renders.
const router = { push: vi.fn(), replace };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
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
  });

  it("saves a new preset and opens the publish dialog without remounting", async () => {
    window.history.replaceState(null, "", "/resources/events/my-presets/edit");
    render(<MyPresetWorkbench id={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Publish to the public library?");
    expect(window.location.search).toMatch(/^\?id=[\w-]+$/);
    expect(
      // The open modal hides the page from the accessibility tree.
      screen.getByRole("heading", { name: "Edit preset", hidden: true }),
    ).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });
  it("opens the publish dialog straight away for a saved preset", async () => {
    render(<MyPresetWorkbench id={SAVED.id} />);
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });
});
