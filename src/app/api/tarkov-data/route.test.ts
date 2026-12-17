import { describe, expect, it, vi } from "vitest";

import { fetchTarkovDataUpstreamWithStatus } from "@/shared/lib/tarkov-api/fetch-tarkov-data-upstream";

import { dynamic, GET } from "./route";

import type { RawTarkovApiResponseData } from "@/shared/lib/tarkov-api/types";

vi.mock("@/shared/lib/tarkov-api/fetch-tarkov-data-upstream", () => ({
  fetchTarkovDataUpstreamWithStatus: vi.fn(),
}));

const minimalRawData: RawTarkovApiResponseData = {
  tasks: [],
  tasksPve: [],
  tasksSeason: [],
  hideoutStations: [],
  items: [],
  itemsPve: [],
  itemsSeason: [],
  maps: [],
  traders: [],
  barters: [],
  crafts: [],
  mobs: [],
};

describe("GET /api/tarkov-data", () => {
  it("streams the encoded data as JSON on success", async () => {
    vi.mocked(fetchTarkovDataUpstreamWithStatus).mockResolvedValue({
      data: minimalRawData,
      failedResources: 0,
    });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.body).toBeInstanceOf(ReadableStream);
    expect(response.headers.get("content-type")).toBe("application/json");
    await expect(response.json()).resolves.toEqual(minimalRawData);
  });

  it("lets only the CDN cache a complete dataset, for 12 hours", async () => {
    vi.mocked(fetchTarkovDataUpstreamWithStatus).mockResolvedValue({
      data: minimalRawData,
      failedResources: 0,
    });
    const response = await GET();
    expect(response.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
    expect(response.headers.get("cdn-cache-control")).toBe(
      "public, max-age=43200, stale-while-revalidate=86400",
    );
  });

  it("caches a partial dataset for 5 minutes only", async () => {
    vi.mocked(fetchTarkovDataUpstreamWithStatus).mockResolvedValue({
      data: minimalRawData,
      failedResources: 2,
    });
    const response = await GET();
    expect(response.headers.get("cdn-cache-control")).toBe(
      "public, max-age=300, stale-while-revalidate=86400",
    );
  });

  it("returns an uncached 502 with the real error message when the upstream fetch fails", async () => {
    vi.mocked(fetchTarkovDataUpstreamWithStatus).mockRejectedValue(
      new Error("tarkov.dev API responded with HTTP 503"),
    );
    const response = await GET();
    expect(response.status).toBe(502);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("cdn-cache-control")).toBeNull();
    await expect(response.json()).resolves.toEqual({
      message: "tarkov.dev API responded with HTTP 503",
    });
  });

  it("returns a generic message for a non-Error rejection", async () => {
    vi.mocked(fetchTarkovDataUpstreamWithStatus).mockRejectedValue("boom");
    const response = await GET();
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      message: "Unknown error fetching tarkov.dev data",
    });
  });

  it("is never prerendered into ISR (the CDN caches it instead, see route.ts)", () => {
    expect(dynamic).toBe("force-dynamic");
  });
});
