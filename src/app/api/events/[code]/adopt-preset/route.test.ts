import { LiveblocksError } from "@liveblocks/node";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { mergeRoomMetadata } from "@/test/liveblocks-metadata";

import { hashSecretKey } from "../../../lib/secrets";
import { getLiveblocksServerClient } from "../../../maps-session/lib/liveblocks-server";

import { POST } from "./route";

vi.mock("../../../maps-session/lib/liveblocks-server", () => ({
  getLiveblocksServerClient: vi.fn(),
}));

const CODE = "eventcadez";
const EDIT_KEY = "E".repeat(43);
const PRESET_ID = "abcdefghjk";
let ipCounter = 0;

const PRESET = {
  id: PRESET_ID,
  name: "Bolt-action specialist",
  description: "",
  rules: [{ id: "r1", kind: "ban", target: { type: "category", id: "body-armor" } }],
};

type Metadata = Record<string, string | string[]>;

function adopt(body: Record<string, unknown> = {}, ip = `10.7.0.${String(++ipCounter)}`) {
  return new Request(`https://example.com/api/events/${CODE}/adopt-preset`, {
    method: "POST",
    headers: { "x-forwarded-for": ip, "content-type": "application/json" },
    body: JSON.stringify({ editKey: EDIT_KEY, presetId: PRESET_ID, ...body }),
  });
}

function ctx(code = CODE) {
  return { params: Promise.resolve({ code }) };
}

/** Fake event and preset rooms whose metadata `updateRoom` really changes. */
function mockLiveblocks(
  options: {
    /** A status, or "missing" for no preset room. */
    presetStatus?: string;
    eventExtra?: Metadata;
  } = {},
) {
  const rooms: Record<string, Metadata> = {
    [`events:${CODE}`]: {
      kind: "event",
      editKeyHash: hashSecretKey(EDIT_KEY),
      createdAt: "2026-11-28T00:00:00.000Z",
      ...options.eventExtra,
    },
  };
  if (options.presetStatus !== "missing") {
    rooms[`preset:${PRESET_ID}`] = {
      kind: "preset",
      status: options.presetStatus ?? "listed",
      name: PRESET.name,
      uses: "4",
      rules: "1",
      publishedAt: "2026-11-27T00:00:00.000Z",
      manageKeyHash: "f".repeat(64),
    };
  }
  const notFound = () => LiveblocksError.from(new Response("Not Found", { status: 404 }));
  const mock = {
    getRoom: vi.fn(async (id: string) => {
      const metadata = rooms[id];
      if (!metadata) throw await notFound();
      return { id, metadata: { ...metadata } };
    }),
    getStorageDocument: vi.fn(async (id: string) => {
      if (!rooms[id]) throw await notFound();
      return { version: 1, preset: PRESET };
    }),
    // Applies Liveblocks' metadata rules ("adopted:x" is refused as a key).
    updateRoom: vi.fn((id: string, update: { metadata: Metadata }) =>
      mergeRoomMetadata(rooms[id] ?? {}, update.metadata),
    ),
  };
  vi.mocked(getLiveblocksServerClient).mockReturnValue(mock as never);
  return { mock, rooms };
}

beforeEach(() => {
  vi.mocked(getLiveblocksServerClient).mockReset();
});

describe("POST /api/events/[code]/adopt-preset", () => {
  it("returns a copy of the preset, marked with where it came from", async () => {
    mockLiveblocks();
    const response = await POST(adopt(), ctx());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      preset: { ...PRESET, sourcePublicId: PRESET_ID },
      counted: true,
    });
  });

  it("counts the use once per event, however often the event adopts it", async () => {
    const { rooms } = mockLiveblocks();
    await POST(adopt(), ctx());
    const again = await POST(adopt(), ctx());
    expect(await again.json()).toMatchObject({ counted: false });
    expect(rooms[`preset:${PRESET_ID}`]?.uses).toBe("5");
    expect(rooms[`events:${CODE}`]?.[`adopted_${PRESET_ID}`]).toEqual(expect.any(String));
  });

  it("never loses the use when the flag write fails: a retry counts it", async () => {
    const { mock, rooms } = mockLiveblocks();
    const original = mock.updateRoom.getMockImplementation();
    mock.updateRoom.mockImplementation((id: string, update: { metadata: Metadata }) => {
      if (id.startsWith("events:")) return Promise.reject(new Error("flag write failed"));
      return original ? original(id, update) : Promise.resolve();
    });
    expect((await POST(adopt(), ctx())).status).toBe(500);
    expect(rooms[`preset:${PRESET_ID}`]?.uses).toBe("5");

    mock.updateRoom.mockImplementation(original ?? (() => Promise.resolve()));
    expect(await (await POST(adopt(), ctx())).json()).toMatchObject({ counted: true });
  });

  it("checks the edit key before reading the preset", async () => {
    const { mock } = mockLiveblocks();
    await POST(adopt({ editKey: "W".repeat(43) }), ctx());
    expect(mock.getStorageDocument).not.toHaveBeenCalled();
  });

  it("403s a wrong edit key and counts nothing", async () => {
    const { mock } = mockLiveblocks();
    const response = await POST(adopt({ editKey: "W".repeat(43) }), ctx());
    expect(response.status).toBe(403);
    expect(mock.updateRoom).not.toHaveBeenCalled();
  });

  it("404s a hidden or missing preset, and a missing event", async () => {
    mockLiveblocks({ presetStatus: "hidden" });
    expect((await POST(adopt(), ctx())).status).toBe(404);
    mockLiveblocks({ presetStatus: "missing" });
    expect((await POST(adopt(), ctx())).status).toBe(404);
    mockLiveblocks();
    expect((await POST(adopt(), ctx("athercadez"))).status).toBe(404);
  });

  it("400s malformed fields without looking anything up", async () => {
    const { mock } = mockLiveblocks();
    expect((await POST(adopt({ presetId: "NOPE" }), ctx())).status).toBe(400);
    expect((await POST(adopt({ editKey: "short" }), ctx())).status).toBe(400);
    expect((await POST(adopt(), ctx("BAD"))).status).toBe(400);
    expect(mock.getRoom).not.toHaveBeenCalled();
  });

  function adoptionFlags(count: number): Metadata {
    return Object.fromEntries(
      Array.from({ length: count }, (_, i) => [`adopted_${String(i).padStart(10, "k")}`, "x"]),
    );
  }

  it("still fits Liveblocks' 50 metadata keys with the last flag it writes", async () => {
    const { rooms } = mockLiveblocks({ eventExtra: adoptionFlags(39) });
    const response = await POST(adopt(), ctx());
    expect(await response.json()).toMatchObject({ counted: true });
    expect(rooms[`events:${CODE}`]).toHaveProperty(`adopted_${PRESET_ID}`);
  });

  it("still adopts, without counting, once the event's metadata is full of flags", async () => {
    const { rooms } = mockLiveblocks({ eventExtra: adoptionFlags(40) });
    const response = await POST(adopt(), ctx());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ counted: false });
    expect(rooms[`preset:${PRESET_ID}`]?.uses).toBe("4");
  });

  it("rate limits adopting per IP", async () => {
    mockLiveblocks();
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++)
      statuses.push((await POST(adopt({}, "198.51.100.60"), ctx())).status);
    expect(statuses[19]).toBe(200);
    expect(statuses[20]).toBe(429);
  });
});
