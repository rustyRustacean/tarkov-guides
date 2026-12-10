import { NextResponse } from "next/server";

import { fetchTarkovDataUpstreamWithStatus } from "@/shared/lib/tarkov-api/fetch-tarkov-data-upstream";
import { encodeTarkovDataForWire } from "@/shared/lib/tarkov-api/wire-format";

/**
 * Never prerendered or stored in ISR: Vercel's CDN caches the response
 * instead (`SHARED_CACHE_HEADERS`). See the `GET` doc comment for why.
 */
export const dynamic = "force-dynamic";

/** Seconds the CDN serves one complete dataset before refetching it from tarkov.dev. */
const SHARED_MAX_AGE_S = 12 * 60 * 60;
/** Seconds the CDN keeps a partial dataset (some resources failed), so one bad fetch isn't served for 12 hours. */
const PARTIAL_MAX_AGE_S = 5 * 60;
/** Body chunk size for the streamed response. */
const STREAM_CHUNK_BYTES = 256 * 1024;

function sharedCacheHeaders(maxAgeSeconds: number): Record<string, string> {
  return {
    "content-type": "application/json",
    // Browsers always ask again (React Query decides how often); only the
    // CDN reuses the response.
    "cache-control": "public, max-age=0, must-revalidate",
    "cdn-cache-control": `public, max-age=${String(maxAgeSeconds)}, stale-while-revalidate=${String(SHARED_MAX_AGE_S * 2)}`,
  };
}

/** Streams `body` as JSON in chunks, so Vercel's 4.5 MB cap on buffered function responses doesn't apply. */
function jsonStream(body: unknown): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  let offset = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.length) {
        controller.close();
        return;
      }
      controller.enqueue(bytes.subarray(offset, offset + STREAM_CHUNK_BYTES));
      offset += STREAM_CHUNK_BYTES;
    },
  });
}

/**
 * Server-side shared cache in front of tarkov.dev's upstream data API (see
 * `fetch-tarkov-data-upstream.ts`). Every visitor's browser calls this
 * route rather than tarkov.dev, so upstream load stays fixed however many
 * visitors there are. This is the only place in the app that talks to
 * tarkov.dev's game data directly; the client entry point is
 * `fetchTarkovGameData` (`fetch-tarkov-data.ts`).
 *
 * How it is cached, and why (measured on production, 2026-12-10):
 * - It used to be an ISR route (`export const revalidate`). Each ISR read
 *   of the 11 MB body cost about 1,350 of the Hobby plan's 1M monthly ISR
 *   read units, and this route was about 98% of the site's ISR usage. Its
 *   runtime regenerations also never succeeded (0 ISR writes; the copy
 *   served was the build's, 10 days old), most likely because Vercel
 *   rejects a buffered function response over 4.5 MB.
 * - Now `cdn-cache-control` lets Vercel's CDN cache it, which uses no ISR
 *   units. A CDN miss runs this function. The body is streamed
 *   (`jsonStream`), since streamed responses have no 4.5 MB cap, and
 *   encoded compactly (`encodeTarkovDataForWire`), since the CDN only caches
 *   responses up to 20 MB streamed (10 MB buffered).
 * - Annotating the outbound `fetch` with `next: { revalidate }` would not
 *   help: Next's fetch-level Data Cache skips entries over 2 MB.
 *
 * Errors are `no-store`, so the CDN never holds on to one.
 */
export async function GET() {
  try {
    const { data, failedResources } = await fetchTarkovDataUpstreamWithStatus();
    const maxAge = failedResources > 0 ? PARTIAL_MAX_AGE_S : SHARED_MAX_AGE_S;
    return new Response(jsonStream(encodeTarkovDataForWire(data)), {
      status: 200,
      headers: sharedCacheHeaders(maxAge),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown error fetching tarkov.dev data";
    return NextResponse.json(
      { message },
      { status: 502, headers: { "cache-control": "no-store" } },
    );
  }
}
