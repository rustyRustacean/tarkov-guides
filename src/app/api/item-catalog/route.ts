import { NextResponse } from "next/server";

import {
  buildItemCatalog,
  type CatalogSourceData,
} from "@/features/events/catalog/build-item-catalog";
import { fetchTranslatedJsonResource } from "@/shared/lib/tarkov-api/fetch-json-resource";

/**
 * Cached for 12 hours by Vercel's CDN (`cdn-cache-control`), like
 * `/api/tarkov-data`, and not in ISR, which bills every read. Upstream load
 * stays fixed however many people use the preset builder. Item categories
 * don't change between game modes, so this reads the regular-mode items
 * only.
 */
export const dynamic = "force-dynamic";

const SHARED_MAX_AGE_S = 12 * 60 * 60;

const SHARED_CACHE_HEADERS = {
  "cache-control": "public, max-age=0, must-revalidate",
  "cdn-cache-control": `public, max-age=${String(SHARED_MAX_AGE_S)}, stale-while-revalidate=${String(SHARED_MAX_AGE_S * 2)}`,
};

/**
 * The item catalog for event presets and the kit checker: the handbook
 * category tree with icons, and each item's category and limitable stats
 * (`buildItemCatalog`). Its own route rather than part of the main game
 * dataset, which every page loads, because only the events pages use it.
 */
export async function GET() {
  try {
    const data = await fetchTranslatedJsonResource<CatalogSourceData>("items", "regular");
    return NextResponse.json(buildItemCatalog(data), { headers: SHARED_CACHE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: "unavailable", reason: "The item catalog is unavailable right now." },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
