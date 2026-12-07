/** Base ("order") tax rate. BSG's `Ti` constant. */
export const BASE_PRICE_TAX_RATE = 0.05;
/** List ("request/registration") tax rate. BSG's `Tr` constant. */
export const LIST_PRICE_TAX_RATE = 0.05;
/** Exponent applied to whichever price-ratio log is positive. */
export const PRICE_RATIO_EXPONENT = 1.08;
/** Base of the exponential amplification term. */
export const PRICE_RATIO_BASE = 4;

/** Fee cut from Intelligence Center level 3 (its `RagfairCommission` bonus in tarkov.dev's hideout data). */
export const INTEL_CENTER_FEE_DISCOUNT = 0.3;
/** Highest Hideout Management skill level (elite). */
export const HIDEOUT_MANAGEMENT_MAX_LEVEL = 51;
/** How much each Hideout Management level adds to a hideout bonus, as a share of that bonus. */
export const HIDEOUT_MANAGEMENT_BONUS_PER_LEVEL = 0.01;

/** What a player has that lowers their flea listing fee. */
export interface FleaFeeDiscountSources {
  /** Intelligence Center level 3 is built. The only hideout level with a fee bonus. */
  intelCenter3: boolean;
  /** Hideout Management skill level, 0 to {@link HIDEOUT_MANAGEMENT_MAX_LEVEL}. */
  hideoutManagementLevel: number;
}

/**
 * The share of the listing fee a player doesn't pay, from 0 to about 0.45.
 * Intelligence Center level 3 takes 30% off, and each Hideout Management
 * level raises that bonus by 1% of itself, so level 51 gives 45.3%. The
 * skill does nothing on its own. Same rule as tarkov.dev's
 * `flea-market-fee.mjs` (`1 - (0.01 * hideoutManagement + 1) * 0.3`).
 */
export function fleaFeeDiscount({
  intelCenter3,
  hideoutManagementLevel,
}: FleaFeeDiscountSources): number {
  if (!intelCenter3) return 0;
  const level = Number.isFinite(hideoutManagementLevel)
    ? Math.min(HIDEOUT_MANAGEMENT_MAX_LEVEL, Math.max(0, Math.floor(hideoutManagementLevel)))
    : 0;
  return INTEL_CENTER_FEE_DISCOUNT * (1 + HIDEOUT_MANAGEMENT_BONUS_PER_LEVEL * level);
}

/**
 * Escape from Tarkov's flea market listing tax, ported from BSG's in-game
 * formula (leaked C#, verified against tarkov.dev's open source
 * implementation in `old/TarkovTrackerWB-main/src/lib/flea.js`).
 *
 * With no `discount` (the default) this is the raw tax a player without
 * Intelligence Center level 3 pays, which is what every caller showed
 * before discounts existed. Pass {@link fleaFeeDiscount}'s result to apply
 * a player's own discount; it comes off the whole fee before rounding.
 *
 * @param basePrice - The item's base price (tarkov.dev's `basePrice` field).
 * @param listPrice - The price it's being listed at on the flea market.
 * @param count - Stack quantity. Defaults to 1; values below 1 are floored to 1.
 * @param discount - Share of the fee taken off, clamped to 0..1. Defaults to 0.
 * @returns The tax in roubles, rounded to the nearest whole rouble. `0` if
 *   either price is zero/falsy.
 */
export function calculateFleaTax(
  basePrice: number,
  listPrice: number,
  count = 1,
  discount = 0,
): number {
  if (!basePrice || !listPrice) return 0;
  const quantity = Math.max(1, count || 1);

  // Conditional exponentiation only applies to the positive log value:
  // whichever side is above zero gets amplified. The other side stays
  // negative, and 4^negative is just a fraction. This avoids
  // Math.pow(negative, 1.08) producing NaN.
  let priceOffset = Math.log10(basePrice / listPrice);
  let priceRequirement = Math.log10(listPrice / basePrice);
  if (listPrice >= basePrice) {
    priceRequirement = Math.pow(priceRequirement, PRICE_RATIO_EXPONENT);
  } else {
    priceOffset = Math.pow(priceOffset, PRICE_RATIO_EXPONENT);
  }

  const tax =
    basePrice * BASE_PRICE_TAX_RATE * Math.pow(PRICE_RATIO_BASE, priceOffset) * quantity +
    listPrice * LIST_PRICE_TAX_RATE * Math.pow(PRICE_RATIO_BASE, priceRequirement) * quantity;
  const share = Number.isFinite(discount) ? Math.min(1, Math.max(0, discount)) : 0;
  return Math.round(tax * (1 - share));
}

/**
 * Net proceeds from a flea market sale: list price minus tax, clamped to
 * non-negative. Ported from `flea.js`'s `fleaNet`, with one correctness fix:
 * legacy floored `count` to 1 inside `fleaTax` but not in its own
 * gross-proceeds multiplication (`listPrice * (count||1)`), so a negative
 * `count` produced an inconsistent result (tax computed as count=1, gross
 * computed as negative and clamped to 0). This port applies the same
 * `Math.max(1, ...)` floor in both places.
 *
 * @param basePrice - The item's base price.
 * @param listPrice - The price it's being listed at on the flea market.
 * @param count - Stack quantity. Defaults to 1; values below 1 are floored to 1.
 * @param discount - Passed to {@link calculateFleaTax}. Defaults to 0.
 * @returns The net roubles received, never negative.
 */
export function calculateFleaNet(
  basePrice: number,
  listPrice: number,
  count = 1,
  discount = 0,
): number {
  const quantity = Math.max(1, count || 1);
  const tax = calculateFleaTax(basePrice, listPrice, quantity, discount);
  return Math.max(0, listPrice * quantity - tax);
}
