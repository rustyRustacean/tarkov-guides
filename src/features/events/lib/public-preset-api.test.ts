import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { forgetPublishedPreset, parsePublishedPresets } from "./my-published-presets-storage";
import {
  adminListHidden,
  adminViewPreset,
  adoptPublicPreset,
  fetchPublicPreset,
  fetchPublicPresets,
  publishPreset,
  PublicPresetError,
  reportPreset,
  unpublishPreset,
  updatePublishedPreset,
} from "./public-preset-api";

import type { Preset } from "../types";

const ID = "abcdefghjk";
const MANAGE_KEY = "M".repeat(43);

const PRESET: Preset = {
  id: "local-1",
  name: "Bolt only",
  description: "",
  rules: [{ id: "r1", kind: "ban", target: { type: "category", id: "body-armor" } }],
};

const fetchMock = vi.fn<typeof fetch>();

function reply(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
}

function remembered() {
  return parsePublishedPresets(
    window.localStorage.getItem("tarkovguides.events.published.v1") ?? "",
  );
}

/** A request's JSON body (the client always sends a string). */
function bodyOf(init: RequestInit): unknown {
  return typeof init.body === "string" ? JSON.parse(init.body) : undefined;
}

function lastRequest(): { url: string; init: RequestInit } {
  const call = fetchMock.mock.calls.at(-1);
  // The client always calls fetch with a path string.
  return { url: typeof call?.[0] === "string" ? call[0] : "", init: call?.[1] ?? {} };
}

describe("public-preset-api", () => {
  beforeEach(() => {
    window.localStorage.clear();
    forgetPublishedPreset(ID);
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("publishes a preset and remembers its manage key with the local source", async () => {
    reply(200, { id: ID, manageKey: MANAGE_KEY });
    await expect(publishPreset(PRESET, "local-1")).resolves.toEqual({
      id: ID,
      manageKey: MANAGE_KEY,
    });
    const { url, init } = lastRequest();
    expect(url).toBe("/api/event-presets");
    expect(init.method).toBe("POST");
    expect(bodyOf(init)).toEqual({ preset: PRESET });
    expect(remembered()).toMatchObject([
      { id: ID, manageKey: MANAGE_KEY, name: "Bolt only", sourceId: "local-1" },
    ]);
  });

  it("rejects with the server's reason and status", async () => {
    reply(422, {
      error: "blocked-text",
      reason: "The description has language...",
      field: "description",
    });
    const failure = await publishPreset(PRESET, "local-1").catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(PublicPresetError);
    expect(failure).toMatchObject({
      message: "The description has language...",
      status: 422,
    });
    expect(remembered()).toEqual([]);
  });

  it("gives a readable message when the server can't be reached", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(fetchPublicPresets()).rejects.toThrow("Couldn't reach the server");
  });

  it("updates through PUT with the manage key and renames the remembered entry", async () => {
    reply(200, { id: ID, manageKey: MANAGE_KEY });
    await publishPreset(PRESET, "local-1");
    reply(200, { preset: { ...PRESET, id: ID, name: "Bolt only v2" } });
    const updated = await updatePublishedPreset(ID, MANAGE_KEY, {
      ...PRESET,
      name: "Bolt only v2",
    });
    expect(updated.name).toBe("Bolt only v2");
    const { url, init } = lastRequest();
    expect(url).toBe(`/api/event-presets/${ID}`);
    expect(init.method).toBe("PUT");
    expect(bodyOf(init)).toMatchObject({ manageKey: MANAGE_KEY });
    expect(remembered()[0]?.name).toBe("Bolt only v2");
  });

  it("unpublishes and forgets the manage key", async () => {
    reply(200, { id: ID, manageKey: MANAGE_KEY });
    await publishPreset(PRESET, "local-1");
    reply(200, { deleted: true });
    await unpublishPreset(ID, MANAGE_KEY);
    expect(lastRequest().init.method).toBe("DELETE");
    expect(remembered()).toEqual([]);
  });

  it("keeps the manage key when unpublishing is refused", async () => {
    reply(200, { id: ID, manageKey: MANAGE_KEY });
    await publishPreset(PRESET, "local-1");
    reply(403, { error: "forbidden", reason: "This manage link isn't valid for this preset." });
    await expect(unpublishPreset(ID, MANAGE_KEY)).rejects.toThrow("isn't valid");
    expect(remembered()).toHaveLength(1);
  });

  it("sends a report as a JSON POST with an empty body", async () => {
    reply(200, { reported: true });
    await reportPreset(ID);
    const { url, init } = lastRequest();
    expect(url).toBe(`/api/event-presets/${ID}/report`);
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "content-type": "application/json" });
    expect(init.body).toBe("{}");
  });

  it("drops malformed library entries", async () => {
    reply(200, {
      presets: [
        { id: ID, name: "Bolt only", uses: 3, rules: 2, publishedAt: 1 },
        { id: "bad", name: "x", uses: 1, rules: 1, publishedAt: 1 },
        { id: "bcdefghjkm", name: "", uses: 1, rules: 1, publishedAt: 1 },
        "junk",
      ],
    });
    await expect(fetchPublicPresets()).resolves.toEqual([
      { id: ID, name: "Bolt only", uses: 3, rules: 2, publishedAt: 1 },
    ]);
  });

  it("re-validates a fetched preset, and reports a missing one as not found", async () => {
    reply(200, {
      preset: { ...PRESET, id: ID, rules: [...PRESET.rules, { kind: "nonsense" }] },
      summary: { id: ID, name: "Bolt only", uses: 0, rules: 1, publishedAt: 1 },
    });
    const { preset } = await fetchPublicPreset(ID);
    expect(preset.rules).toHaveLength(1);
    expect(preset.id).toBe(ID);

    reply(404, { error: "not-found", reason: "This preset isn't in the library." });
    const failure = await fetchPublicPreset(ID).catch((error: unknown) => error);
    expect(failure).toMatchObject({ notFound: true });
  });

  it("adopts a preset with the edit key in the body, keeping where it came from", async () => {
    const editKey = "E".repeat(43);
    reply(200, { preset: { ...PRESET, id: ID, sourcePublicId: ID }, counted: true });
    const { preset, counted } = await adoptPublicPreset("bcdefghjkm", editKey, ID);
    expect(counted).toBe(true);
    expect(preset.sourcePublicId).toBe(ID);
    const { url, init } = lastRequest();
    expect(url).toBe("/api/events/bcdefghjkm/adopt-preset");
    expect(url).not.toContain(editKey);
    expect(bodyOf(init)).toEqual({ editKey, presetId: ID });
  });

  it("sends admin actions with the key in the body, never the URL", async () => {
    const adminKey = "A".repeat(40);
    reply(200, {
      hidden: [
        { id: ID, name: "Bolt only", uses: 1, rules: 1, publishedAt: 1, reports: 3 },
        { id: "bad", name: "x", uses: 1, rules: 1, publishedAt: 1, reports: 1 },
        // Broken metadata still shows up for review, under a placeholder name.
        { id: "bcdefghjkm", name: "", uses: 0, rules: 0, publishedAt: 0, reports: 3 },
      ],
    });
    await expect(adminListHidden(adminKey)).resolves.toEqual([
      { id: ID, name: "Bolt only", uses: 1, rules: 1, publishedAt: 1, reports: 3 },
      { id: "bcdefghjkm", name: "(no name)", uses: 0, rules: 0, publishedAt: 0, reports: 3 },
    ]);
    const { url, init } = lastRequest();
    expect(url).toBe("/api/event-presets/admin");
    expect(bodyOf(init)).toEqual({ adminKey, action: "list" });
  });

  it("reviews a preset whose metadata lost its name", async () => {
    reply(200, {
      id: ID,
      name: "",
      uses: 0,
      rules: 1,
      publishedAt: 0,
      reports: 3,
      status: "hidden",
      preset: { ...PRESET, id: ID },
    });
    const review = await adminViewPreset("A".repeat(40), ID);
    expect(review.entry.name).toBe("(no name)");
    expect(review.status).toBe("hidden");
    expect(review.preset?.rules).toHaveLength(1);
  });
});
