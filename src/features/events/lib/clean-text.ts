/** Control characters (Unicode category Cc). */
const CONTROL = /\p{Cc}/gu;
const WHITESPACE = /\s/u;
/**
 * Format characters (category Cf): zero-width, bidi overrides and isolates,
 * soft hyphens, the BOM. They can hide text, split a word invisibly or flip
 * its direction on a leaderboard or a preset name. The first alternative
 * keeps the only subdivision flags that exist (England, Scotland, Wales: a
 * black flag, the tag letters gbeng, gbsct or gbwls, then the cancel tag),
 * whose tags are format characters too. Any other tags are invisible, and
 * an open-ended run of them could carry hidden text, so they're dropped.
 */
const FLAG_OR_FORMAT =
  /(\u{1F3F4}\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F})|\p{Cf}/gu;

/** The first half of a character cut off at the end (a lone high surrogate). */
const CUT_SURROGATE = /[\uD800-\uDBFF]$/;

/**
 * Removes invisible characters: control characters that are whitespace
 * (line breaks, tabs) become a space so the words on either side stay
 * apart; every other control or format character is dropped, except in a
 * subdivision flag. Shared by {@link cleanText} and the profanity filter, so
 * both see the same text.
 */
export function stripInvisible(text: string): string {
  return text
    .replace(CONTROL, (char) => (WHITESPACE.test(char) ? " " : ""))
    .replace(FLAG_OR_FORMAT, (_match, flag: string | undefined) => flag ?? "");
}

/** Trims, strips control and invisible formatting characters, and caps the length. */
export function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  // The cap counts UTF-16 units, so it can cut a character in half (dropped)
  // or a kept flag short (stripped again, since its tags are then bare).
  const capped = stripInvisible(value.normalize("NFC")).trim().slice(0, max);
  return stripInvisible(capped.replace(CUT_SURROGATE, "")).trimEnd();
}
