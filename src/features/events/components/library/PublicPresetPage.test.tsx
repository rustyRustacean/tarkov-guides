import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithQueryClient } from "@/test/render-with-providers";

import { buildCatalogIndex } from "../../catalog/catalog-index";
import { deleteMyPreset, parseMyPresets } from "../../lib/my-presets-storage";
import {
  forgetPublishedPreset,
  parsePublishedPresets,
  rememberPublishedPreset,
} from "../../lib/my-published-presets-storage";

import { PublicPresetPage } from "./PublicPresetPage";

import type { Preset } from "../../types";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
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

const ID = "abcdefghjk";
const MANAGE_KEY = "M".repeat(43);
const PRESET: Preset = {
  id: ID,
  name: "Bolt-action specialist",
  description: "",
  rules: [{ id: "r1", kind: "ban", target: { type: "category", id: "body-armor" } }],
};
const SUMMARY = { id: ID, name: PRESET.name, uses: 3, rules: 1, publishedAt: 1_700_000_000_000 };

type Reply = [status: number, body: unknown];

const fetchMock = vi.fn<typeof fetch>();

/** The URL a fetch call went to. */
function urlOf(input: RequestInfo | URL | undefined): string {
  if (input === undefined) return "";
  if (typeof input === "string") return input;
  return input instanceof URL ? input.href : input.url;
}

/** A fetch call's JSON body (the library client always sends a string). */
function bodyOf(init: RequestInit | undefined): unknown {
  return typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
}

/** Answers each library call by method: the public GET, the owner's POST, DELETE and reports. */
function serve(replies: { get?: Reply; owner?: Reply; remove?: Reply; report?: Reply }) {
  fetchMock.mockImplementation((input, init) => {
    const method = init?.method ?? "GET";
    let reply: Reply;
    if (urlOf(input).endsWith("/report")) reply = replies.report ?? [200, { reported: true }];
    else if (method === "GET") reply = replies.get ?? [200, { preset: PRESET, summary: SUMMARY }];
    else if (method === "DELETE") reply = replies.remove ?? [200, { deleted: true }];
    else reply = replies.owner ?? [200, { preset: PRESET, summary: SUMMARY, status: "listed" }];
    return Promise.resolve(new Response(JSON.stringify(reply[1]), { status: reply[0] }));
  });
}

function storedKeys() {
  return parsePublishedPresets(
    window.localStorage.getItem("tarkovguides.events.published.v1") ?? "",
  );
}

describe("PublicPresetPage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    forgetPublishedPreset(ID);
    window.history.replaceState(null, "", `/resources/events/presets/${ID}`);
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    fetchMock.mockReset();
    push.mockReset();
    vi.unstubAllGlobals();
  });

  it("shows a listed preset with Check a kit, Save to my presets and Report", async () => {
    serve({});
    renderWithQueryClient(<PublicPresetPage id={ID} />);
    expect(await screen.findByRole("heading", { name: PRESET.name })).toBeInTheDocument();
    expect(screen.getByText(/Used by 3 events/)).toBeInTheDocument();
    expect(screen.getByText("Body armor")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check a kit" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save to my presets" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Report" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Unpublish" })).not.toBeInTheDocument();
  });

  it("saves a copy to my presets that points back at the public one", async () => {
    serve({});
    renderWithQueryClient(<PublicPresetPage id={ID} />);
    fireEvent.click(await screen.findByRole("button", { name: "Save to my presets" }));
    const saved = parseMyPresets(
      window.localStorage.getItem("tarkovguides.events.presets.v1") ?? "",
    );
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ name: PRESET.name, sourcePublicId: ID });
    expect(saved[0]?.id).not.toBe(ID);
    if (saved[0]) deleteMyPreset(saved[0].id);
  });

  it("reads a manage key from the fragment, stores it, strips it and shows the owner's tools", async () => {
    serve({});
    window.history.replaceState(null, "", `/resources/events/presets/${ID}#manage=${MANAGE_KEY}`);
    renderWithQueryClient(<PublicPresetPage id={ID} />);
    expect(await screen.findByRole("button", { name: "Unpublish" })).toBeInTheDocument();
    await vi.waitFor(() => {
      expect(window.location.hash).toBe("");
    });
    expect(storedKeys()).toMatchObject([{ id: ID, manageKey: MANAGE_KEY, name: PRESET.name }]);
    expect(screen.getByRole("textbox", { name: "Manage link" })).toHaveValue(
      `${window.location.origin}/resources/events/presets/${ID}#manage=${MANAGE_KEY}`,
    );
    expect(screen.queryByRole("button", { name: "Report" })).not.toBeInTheDocument();
    const ownerCall = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    expect(urlOf(ownerCall?.[0])).not.toContain(MANAGE_KEY);
    expect(bodyOf(ownerCall?.[1])).toEqual({ manageKey: MANAGE_KEY });
  });

  it("checks a manage link opened in a tab already on the preset's page", async () => {
    serve({});
    renderWithQueryClient(<PublicPresetPage id={ID} />);
    expect(await screen.findByRole("button", { name: "Report" })).toBeInTheDocument();
    // Pasting the manage link into this tab's address bar changes only the fragment.
    window.history.replaceState(null, "", `/resources/events/presets/${ID}#manage=${MANAGE_KEY}`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    expect(await screen.findByRole("button", { name: "Unpublish" })).toBeInTheDocument();
    await vi.waitFor(() => {
      expect(window.location.hash).toBe("");
    });
    expect(storedKeys()).toMatchObject([{ id: ID, manageKey: MANAGE_KEY }]);
  });

  it("keeps a working stored key when a manage link carries a different one that fails", async () => {
    const otherKey = "Z".repeat(43);
    rememberPublishedPreset({ id: ID, manageKey: MANAGE_KEY, name: PRESET.name });
    fetchMock.mockImplementation((_input, init) => {
      const wrongKey =
        init?.method === "POST" && bodyOf(init) !== undefined
          ? (bodyOf(init) as { manageKey?: string }).manageKey === otherKey
          : false;
      const [status, body]: Reply = wrongKey
        ? [403, { error: "forbidden", reason: "This manage link isn't valid for this preset." }]
        : [200, { preset: PRESET, summary: SUMMARY, status: "listed" }];
      return Promise.resolve(new Response(JSON.stringify(body), { status }));
    });
    window.history.replaceState(null, "", `/resources/events/presets/${ID}#manage=${otherKey}`);
    renderWithQueryClient(<PublicPresetPage id={ID} />);
    expect(await screen.findByRole("button", { name: "Unpublish" })).toBeInTheDocument();
    await vi.waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([, init]) =>
            (bodyOf(init) as { manageKey?: string } | undefined)?.manageKey === otherKey,
        ),
      ).toBe(true);
    });
    await vi.waitFor(() => {
      expect(window.location.hash).toBe("");
    });
    expect(storedKeys()).toMatchObject([{ id: ID, manageKey: MANAGE_KEY }]);
  });

  it("keeps a manage link in the address bar when its check fails for another reason", async () => {
    serve({ owner: [500, { error: "server-error", reason: "Presets are unavailable." }] });
    window.history.replaceState(null, "", `/resources/events/presets/${ID}#manage=${MANAGE_KEY}`);
    renderWithQueryClient(<PublicPresetPage id={ID} />);
    await vi.waitFor(() => {
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true);
    });
    // Long enough for a deferred hash clear to have run, had one been scheduled.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(window.location.hash).toBe(`#manage=${MANAGE_KEY}`);
    expect(storedKeys()).toEqual([]);
  });

  it("leaves the next page's address alone when the check ends after leaving", async () => {
    let answer: (response: Response) => void = () => undefined;
    fetchMock.mockImplementation((_input, init) =>
      init?.method === "POST"
        ? new Promise<Response>((resolve) => {
            answer = resolve;
          })
        : Promise.resolve(new Response(JSON.stringify({ preset: PRESET, summary: SUMMARY }))),
    );
    window.history.replaceState(null, "", `/resources/events/presets/${ID}#manage=${MANAGE_KEY}`);
    const { unmount } = renderWithQueryClient(<PublicPresetPage id={ID} />);
    await vi.waitFor(() => {
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true);
    });
    unmount();
    window.history.replaceState(null, "", "/resources/events/kit#k=1.abc");
    answer(new Response(JSON.stringify({ preset: PRESET, summary: SUMMARY, status: "listed" })));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(window.location.hash).toBe("#k=1.abc");
    // The key checked out, so it's still kept.
    expect(storedKeys()).toMatchObject([{ id: ID, manageKey: MANAGE_KEY }]);
  });

  it("strips a manage link that the owner view turns down", async () => {
    serve({ owner: [403, { error: "forbidden", reason: "This manage link isn't valid." }] });
    window.history.replaceState(null, "", `/resources/events/presets/${ID}#manage=${MANAGE_KEY}`);
    renderWithQueryClient(<PublicPresetPage id={ID} />);
    await vi.waitFor(() => {
      expect(window.location.hash).toBe("");
    });
    expect(storedKeys()).toEqual([]);
  });

  it("offers to retry when the owner view fails for a reason other than the key", async () => {
    rememberPublishedPreset({ id: ID, manageKey: MANAGE_KEY, name: PRESET.name });
    serve({ owner: [500, { error: "server-error", reason: "Presets are unavailable." }] });
    renderWithQueryClient(<PublicPresetPage id={ID} />);
    expect(await screen.findByText(/couldn't load your owner tools/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Forget it on this browser" })).toBeNull();
    serve({});
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Unpublish" })).toBeInTheDocument();
  });

  it("shows the owner a hidden preset with a pending review notice", async () => {
    rememberPublishedPreset({ id: ID, manageKey: MANAGE_KEY, name: PRESET.name });
    serve({
      get: [404, { error: "not-found", reason: "This preset isn't in the library." }],
      owner: [200, { preset: PRESET, summary: SUMMARY, status: "hidden" }],
    });
    renderWithQueryClient(<PublicPresetPage id={ID} />);
    const notice = await screen.findByText(/hidden from the library/i);
    // A moderator can hide a preset nobody reported, so the notice doesn't claim reports.
    expect(notice).not.toHaveTextContent(/reported/i);
    expect(screen.getByRole("heading", { name: PRESET.name })).toBeInTheDocument();
  });

  it("drops the owner's copy once the key is forgotten, even from another tab", async () => {
    rememberPublishedPreset({ id: ID, manageKey: MANAGE_KEY, name: PRESET.name });
    serve({
      get: [404, { error: "not-found", reason: "This preset isn't in the library." }],
      owner: [200, { preset: PRESET, summary: SUMMARY, status: "hidden" }],
    });
    renderWithQueryClient(<PublicPresetPage id={ID} />);
    expect(await screen.findByRole("button", { name: "Unpublish" })).toBeInTheDocument();
    forgetPublishedPreset(ID);
    // The public read now decides: this preset isn't listed.
    expect(await screen.findByRole("heading", { name: "Preset not found" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: PRESET.name })).not.toBeInTheDocument();
  });

  it("unpublishes after confirming, forgets the key and goes back to the library", async () => {
    rememberPublishedPreset({ id: ID, manageKey: MANAGE_KEY, name: PRESET.name });
    serve({});
    renderWithQueryClient(<PublicPresetPage id={ID} />);
    fireEvent.click(await screen.findByRole("button", { name: "Unpublish" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Unpublish" }));
    await vi.waitFor(() => {
      expect(push).toHaveBeenCalledWith("/resources/events/presets");
    });
    expect(storedKeys()).toEqual([]);
    // No public read after unpublishing: a stale CDN copy would bring the preset back on screen.
    const calls = fetchMock.mock.calls.map(([, init]) => init?.method ?? "GET");
    expect(calls.slice(calls.indexOf("DELETE") + 1)).not.toContain("GET");
    const removal = fetchMock.mock.calls.find(([, init]) => init?.method === "DELETE");
    expect(bodyOf(removal?.[1])).toEqual({ manageKey: MANAGE_KEY });
  });

  it("tells the owner when the preset is gone and offers to forget the key", async () => {
    rememberPublishedPreset({ id: ID, manageKey: MANAGE_KEY, name: PRESET.name });
    const gone: Reply = [404, { error: "not-found", reason: "This preset isn't in the library." }];
    serve({ get: gone, owner: gone });
    renderWithQueryClient(<PublicPresetPage id={ID} />);
    fireEvent.click(await screen.findByRole("button", { name: "Forget it on this browser" }));
    expect(storedKeys()).toEqual([]);
  });

  it("says the preset isn't in the library on a 404 without a key", async () => {
    serve({ get: [404, { error: "not-found", reason: "This preset isn't in the library." }] });
    renderWithQueryClient(<PublicPresetPage id={ID} />);
    expect(await screen.findByRole("heading", { name: "Preset not found" })).toBeInTheDocument();
    expect(fetchMock.mock.calls.every(([, init]) => (init?.method ?? "GET") === "GET")).toBe(true);
  });

  it("reports after confirming and thanks the reporter", async () => {
    serve({});
    renderWithQueryClient(<PublicPresetPage id={ID} />);
    fireEvent.click(await screen.findByRole("button", { name: "Report" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Report" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Reported");
    const report = fetchMock.mock.calls.find(([url]) => urlOf(url).endsWith("/report"));
    expect(report?.[1]).toMatchObject({ method: "POST", body: "{}" });
  });

  it("explains when reporting is switched off", async () => {
    serve({
      report: [503, { error: "unavailable", reason: "Reporting is unavailable right now." }],
    });
    renderWithQueryClient(<PublicPresetPage id={ID} />);
    fireEvent.click(await screen.findByRole("button", { name: "Report" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Report" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("unavailable");
  });
});
