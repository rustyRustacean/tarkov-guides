import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestQueryClient } from "@/test/render-with-providers";

import { buildCatalogIndex } from "../../catalog/catalog-index";
import {
  forgetPublishedPreset,
  parsePublishedPresets,
  rememberPublishedPreset,
} from "../../lib/my-published-presets-storage";

import { PublishPresetDialog } from "./PublishPresetDialog";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import type { Preset } from "../../types";

const ID = "abcdefghjk";
const MANAGE_KEY = "M".repeat(43);

const index = buildCatalogIndex({
  version: 1,
  categories: [
    { id: "body-armor", name: "Body armor", slug: "body-armor", parent: null, icon: null },
  ],
  items: {},
});
const NAMES = { item: (id: string) => id, icon: () => null };

const PRESET: Preset = {
  id: "local-1",
  name: "Bolt-action specialist",
  description: "No armor, bolt rifles only",
  rules: [
    {
      id: "r1",
      kind: "ban",
      target: { type: "category", id: "body-armor" },
      note: "Rigs are fine",
    },
  ],
};

const fetchMock = vi.fn<typeof fetch>();

function reply(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
}

function renderDialog(
  preset: Preset,
  extra: Partial<Parameters<typeof PublishPresetDialog>[0]> = {},
) {
  const onClose = vi.fn();
  const queryClient = createTestQueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <PublishPresetDialog
        preset={preset}
        sourceId={preset.id}
        index={index}
        names={NAMES}
        onClose={onClose}
        {...extra}
      />
    </QueryClientProvider>,
  );
  return { onClose, queryClient };
}

/** The send button, once the dialog's check has loaded and passed. */
async function readyButton(name: string): Promise<HTMLElement> {
  const button = await screen.findByRole("button", { name });
  await vi.waitFor(() => {
    expect(button).toBeEnabled();
  });
  return button;
}

function stored() {
  return parsePublishedPresets(
    window.localStorage.getItem("tarkovguides.events.published.v1") ?? "",
  );
}

describe("PublishPresetDialog", () => {
  beforeEach(() => {
    window.localStorage.clear();
    forgetPublishedPreset(ID);
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("previews the name, description and every rule that goes public", async () => {
    renderDialog(PRESET);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Bolt-action specialist")).toBeInTheDocument();
    expect(within(dialog).getByText("No armor, bolt rifles only")).toBeInTheDocument();
    expect(within(dialog).getByText("Body armor")).toBeInTheDocument();
    expect(within(dialog).getByText(/Rigs are fine/)).toBeInTheDocument();
    expect(await readyButton("Publish")).toBeEnabled();
  });

  it("blocks publishing when the filter flags a field, without calling the server", async () => {
    renderDialog({ ...PRESET, name: "sh1t rifles" });
    expect(await screen.findByRole("alert")).toHaveTextContent("The preset's name has language");
    expect(screen.getByRole("button", { name: "Publish" })).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("blocks a preset with no rules", async () => {
    renderDialog({ ...PRESET, rules: [] });
    expect(await screen.findByRole("alert")).toHaveTextContent("Add at least one rule");
  });

  it("shows the manage link once after publishing and stores the key", async () => {
    reply(200, { id: ID, manageKey: MANAGE_KEY });
    renderDialog(PRESET);
    fireEvent.click(await readyButton("Publish"));
    const link = await screen.findByRole("textbox", { name: "Manage link" });
    expect(link).toHaveValue(
      `${window.location.origin}/resources/events/presets/${ID}#manage=${MANAGE_KEY}`,
    );
    expect(screen.getByText(/anyone with it can edit or unpublish/i)).toBeInTheDocument();
    expect(stored()).toMatchObject([{ id: ID, manageKey: MANAGE_KEY, sourceId: "local-1" }]);
  });

  it("shows the server's reason when publishing fails", async () => {
    reply(429, {
      error: "rate-limited",
      reason: "Too many presets published from here. Try later.",
    });
    renderDialog(PRESET);
    fireEvent.click(await readyButton("Publish"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many presets published");
    expect(stored()).toEqual([]);
  });

  it("offers to update the copy this browser already published from the same preset", async () => {
    rememberPublishedPreset({
      id: ID,
      manageKey: MANAGE_KEY,
      name: "Bolt only",
      sourceId: "local-1",
    });
    reply(200, { preset: { ...PRESET, id: ID } });
    const { onClose } = renderDialog(PRESET);
    expect(await screen.findByText(/You published this preset before/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Publish as a separate preset" }),
    ).toBeInTheDocument();
    fireEvent.click(await readyButton("Update published copy"));
    await vi.waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`/api/event-presets/${ID}`);
    expect(init?.method).toBe("PUT");
  });

  it("updates the preset page's cached copies when updating from outside that page", async () => {
    rememberPublishedPreset({
      id: ID,
      manageKey: MANAGE_KEY,
      name: "Bolt only",
      sourceId: "local-1",
    });
    const renamed = { ...PRESET, id: ID, name: "Bolt rifles, renamed" };
    reply(200, { preset: renamed });
    const { onClose, queryClient } = renderDialog({ ...PRESET, name: renamed.name });
    // What the preset's page cached when the owner looked at it earlier.
    const summary = { id: ID, name: "Bolt only", uses: 2, rules: 1, publishedAt: 1 };
    queryClient.setQueryData(["public-preset-owner", ID], {
      preset: { ...PRESET, id: ID, name: "Bolt only" },
      summary,
      status: "listed",
    });
    queryClient.setQueryData(["public-preset", ID], {
      preset: { ...PRESET, id: ID, name: "Bolt only" },
      summary,
    });
    fireEvent.click(await readyButton("Update published copy"));
    await vi.waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    expect(queryClient.getQueryData(["public-preset-owner", ID])).toMatchObject({
      preset: { name: renamed.name },
      summary: { name: renamed.name, uses: 2 },
    });
    expect(queryClient.getQueryData(["public-preset", ID])).toBeUndefined();
  });

  it("forgets a published copy that's gone, and offers to publish it again", async () => {
    rememberPublishedPreset({
      id: ID,
      manageKey: MANAGE_KEY,
      name: "Bolt only",
      sourceId: "local-1",
    });
    reply(404, { error: "not-found", reason: "This preset isn't in the library." });
    renderDialog(PRESET);
    fireEvent.click(await readyButton("Update published copy"));
    expect(await screen.findByRole("alert")).toHaveTextContent("no longer in the library");
    expect(stored()).toEqual([]);
    expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled();
  });
});
