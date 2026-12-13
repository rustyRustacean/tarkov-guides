import { calculateFleaNet, calculateFleaTax } from "@/shared/lib/flea-market/flea-tax";
import { isMoneyItem } from "@/shared/lib/flea-market/item-predicates";
import { searchItems } from "@/shared/lib/item-search";

import type { ProfileMode } from "@/features/progress-tracker/types";
import type { NormalizedItem } from "@/shared/lib/tarkov-api/types";

/** The flea 24h average price in a mode's own market, or `null` when tarkov.dev has none. */
export function fleaPriceForMode(item: NormalizedItem, mode: ProfileMode): number | null {
  if (mode === "PVE") return item.avg24hPve;
  if (mode === "PVP_SEASONAL") return item.avg24hSeason;
  return item.avg24hPrice;
}

/** True when tarkov.dev tags the item as not listable on the flea market. */
export function isFleaBanned(item: NormalizedItem): boolean {
  return item.types.includes("noFlea");
}

/**
 * Items whose name or short name match `query`, prefix matches first, then
 * any other match, each in data order. Skips items with no base price (the
 * fee formula needs one) and currency, which is never listed.
 */
export function searchFeeItems(
  items: readonly NormalizedItem[],
  query: string,
  limit = 8,
): readonly NormalizedItem[] {
  return searchItems(items, query, {
    limit,
    accept: (item) => item.basePrice > 0 && !isMoneyItem(item),
  });
}

/** The numbers one flea sale works out to. */
export interface FleaSaleSummary {
  /** Total listing fee for the whole stack, in roubles. */
  fee: number;
  /** What the seller keeps after the fee, never negative. */
  net: number;
  /** List price times quantity. */
  gross: number;
  /** `fee / gross`, 0 when nothing is being sold. */
  feeShare: number;
  /** How much less the fee is than with no discount, 0 when there's none. */
  feeSaved: number;
}

/**
 * The fee and proceeds for listing `quantity` of an item at `listPrice`
 * each, with the player's `discount` (from `fleaFeeDiscount`) taken off
 * the fee. Uses the shared fee formula.
 */
export function summarizeFleaSale(
  basePrice: number,
  listPrice: number,
  quantity: number,
  discount = 0,
): FleaSaleSummary {
  const count = Math.max(1, Math.floor(quantity));
  const fee = calculateFleaTax(basePrice, listPrice, count, discount);
  const net = calculateFleaNet(basePrice, listPrice, count, discount);
  const gross = listPrice * count;
  const feeSaved = discount > 0 ? calculateFleaTax(basePrice, listPrice, count) - fee : 0;
  return { fee, net, gross, feeShare: gross > 0 ? fee / gross : 0, feeSaved };
}
