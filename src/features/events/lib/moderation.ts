import { englishDataset, englishRecommendedTransformers, RegExpMatcher } from "obscenity";

import { stripInvisible } from "./clean-text";

import type { Preset } from "../types";

/**
 * The profanity and slur filter for anything published to the public preset
 * library. The server runs it on every publish and update (authoritative);
 * the publish dialog runs the same function first, so the owner sees the
 * problem before sending anything.
 *
 * Matching is `obscenity`'s English dataset with its recommended
 * transformers (leetspeak, look-alike letters, repeated letters, case).
 * Before matching, the text is folded further: compatibility forms
 * (fullwidth letters) are decomposed and combining marks (strikethrough,
 * accents stacked on letters) dropped, for any character, not only the ones
 * the library's look-alike table knows; invisible characters go the same way
 * as in `cleanText`; and runs of single letters ("f u c k", "f.u.c.k") are
 * joined. Only runs of three or more single characters are joined, so
 * ordinary words next to each other are never merged into a false match.
 * Words masked with one or two asterisks ("sh*t") are checked with every
 * letter in place of each asterisk; masks of three or more are left to
 * reports. A masked word too long to check, or more distinct masked words
 * than the budget allows, is refused rather than passed, with its own
 * message. Each word is checked both as written and with asterisks wrapped
 * around it dropped ("**sh*t**" is also checked as "sh*t"). That fails
 * closed on emphasis: "*AP*" is refused, because it has the same shape as a
 * slur masked at its first and last letter. The owner is told that
 * asterisks read as hidden letters (`blockedFieldMessage`).
 */

/** Tarkov words the English dataset would otherwise flag. */
const ALLOWED_TERMS = [
  // "Analgin painkillers", a stock medical item.
  "analgin",
];

const COMBINING_MARKS = /\p{M}/gu;
/**
 * Three or more single letters or digits, each set apart by separators.
 * Commas, colons and semicolons don't count as separators here: they mark a
 * list ("tiers: A, S, S"), not a word spelled out.
 */
const SPACED_RUN =
  /(?<![\p{L}\p{N}])[\p{L}\p{N}](?:[^\p{L}\p{N},;:]+[\p{L}\p{N}](?![\p{L}\p{N}])){2,}/gu;
const NON_LETTERS = /[^\p{L}]/gu;
const SEPARATORS = /[^\p{L}\p{N}]/gu;
/** A word with letters masked by asterisks ("sh*t"). */
const MASKED_WORD = /[\p{L}\p{N}]*\*[\p{L}\p{N}*]*/gu;
/**
 * A whole word wrapped in one or two asterisks ("*is*", "**AP**",
 * "**sh*t**"), which may be emphasis; group 2 is the word inside, with any
 * masks it has.
 */
const EMPHASIS =
  /(?<![\p{L}\p{N}*])(\*{1,2})([\p{L}\p{N}](?:[\p{L}\p{N}*]*[\p{L}\p{N}])?)\1(?![\p{L}\p{N}*])/gu;
const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");
const MAX_MASKS_PER_WORD = 2;
/**
 * The most distinct masked words unmasked per check, across every field of
 * a preset (a word repeated in many notes counts once). With
 * {@link MAX_MASKED_WORD_LENGTH} this is the cost bound: each word is one
 * match over up to 676 spellings of at most 26 characters each (about
 * 0.7 ms for a short word). Text with more masked words than this is
 * blocked rather than passed, so decoys can't use up the budget ahead of a
 * real slur.
 */
const MAX_MASKED_WORDS = 32;
/**
 * The most letters (asterisks not counted) in a masked word that's
 * unmasked: longer than any word the filter lists. A longer one is blocked
 * rather than checked, since 676 spellings of a 120-character word would
 * cost about 20 times as much, and passing it unchecked would let a slur
 * hide inside a long word.
 */
const MAX_MASKED_WORD_LENGTH = 24;

const dataset = englishDataset.build();
const matcher = new RegExpMatcher({
  ...dataset,
  ...englishRecommendedTransformers,
  whitelistedTerms: [...(dataset.whitelistedTerms ?? []), ...ALLOWED_TERMS],
});

function fold(text: string): string {
  return stripInvisible(text.normalize("NFKD").replace(COMBINING_MARKS, ""));
}

/** Every spelling of `word` with each `*` replaced by a letter. */
function unmaskings(word: string): string[] {
  const at = word.indexOf("*");
  if (at === -1) return [word];
  return LETTERS.flatMap((letter) =>
    unmaskings(`${word.slice(0, at)}${letter}${word.slice(at + 1)}`),
  );
}

/** Why masked text was blocked without being checked. */
type UncheckedMasks = "too-many" | "too-long";

/** What a check may still unmask, shared across a preset's fields. */
interface MaskBudget {
  words: number;
  /** Masked words already found clean, so a word repeated in many fields costs once. */
  clean: Set<string>;
  /** Set when the last refusal was masked text left unchecked, not a match. */
  unchecked?: UncheckedMasks;
}

function freshBudget(): MaskBudget {
  return { words: MAX_MASKED_WORDS, clean: new Set() };
}

/** How a check reads asterisks wrapped around a whole word. */
type EmphasisReading = "masks-too" | "emphasis-only";

function hasBlockedMaskedWord(
  text: string,
  budget: MaskBudget,
  emphasis: EmphasisReading,
): boolean {
  const unwrapped = text.replace(EMPHASIS, "$2").match(MASKED_WORD) ?? [];
  const asWritten = emphasis === "masks-too" ? (text.match(MASKED_WORD) ?? []) : [];
  const words = new Set(
    // Only masks beside two or more letters can hide a word; `2*3` and `5*` can't.
    [...asWritten, ...unwrapped].filter((word) => {
      const stars = word.length - word.replaceAll("*", "").length;
      return stars <= MAX_MASKS_PER_WORD && word.replace(NON_LETTERS, "").length >= 2;
    }),
  );
  for (const word of words) {
    if (budget.clean.has(word)) continue;
    // Fail closed: a word too long to check, or one past the budget, counts as blocked.
    if (word.replaceAll("*", "").length > MAX_MASKED_WORD_LENGTH) {
      budget.unchecked = "too-long";
      return true;
    }
    if (budget.words <= 0) {
      budget.unchecked = "too-many";
      return true;
    }
    budget.words -= 1;
    // One match over every spelling, space-separated, instead of one per spelling.
    if (matcher.hasMatch(unmaskings(word).join(" "))) return true;
    budget.clean.add(word);
  }
  return false;
}

function isBlocked(
  text: string,
  budget: MaskBudget,
  emphasis: EmphasisReading = "masks-too",
): boolean {
  const folded = fold(text);
  if (!folded.trim()) return false;
  if (matcher.hasMatch(folded)) return true;
  const joined = folded.replace(SPACED_RUN, (run) => run.replace(SEPARATORS, ""));
  if (joined !== folded && matcher.hasMatch(joined)) return true;
  return hasBlockedMaskedWord(folded, budget, emphasis);
}

/**
 * True when `text` contains profanity or a slur, including disguised
 * spellings. Words split into chunks of two or more letters ("sh it") are
 * deliberately not joined: short words sit next to each other all the time
 * ("go at it"), so joining them would block honest text. Reports catch what
 * the filter misses.
 */
export function containsBlockedText(text: string): boolean {
  return isBlocked(text, freshBudget());
}

/** Where a preset's blocked text is. */
export type BlockedPresetField =
  { field: "name" } | { field: "description" } | { field: "note"; ruleId: string };

/** A preset's blocked field, and whether it was refused for masked text the filter couldn't check. */
export type BlockedPresetText = BlockedPresetField & { unchecked?: UncheckedMasks };

function blockedAt(where: BlockedPresetField, budget: MaskBudget): BlockedPresetText {
  return budget.unchecked ? { ...where, unchecked: budget.unchecked } : where;
}

/** The first field of `preset` that fails the filter, or `null` when it's all clean. */
export function findBlockedPresetText(preset: Preset): BlockedPresetText | null {
  const budget = freshBudget();
  if (isBlocked(preset.name, budget)) return blockedAt({ field: "name" }, budget);
  if (isBlocked(preset.description, budget)) return blockedAt({ field: "description" }, budget);
  for (const rule of preset.rules) {
    if (rule.note && isBlocked(rule.note, budget)) {
      return blockedAt({ field: "note", ruleId: rule.id }, budget);
    }
  }
  return null;
}

const FIELD_LABELS: Readonly<Record<BlockedPresetField["field"], string>> = {
  name: "The preset's name",
  description: "The description",
  note: "A rule's note",
};

function fieldText(preset: Preset, issue: BlockedPresetField): string {
  if (issue.field !== "note") return preset[issue.field];
  return preset.rules.find((rule) => rule.id === issue.ruleId)?.note ?? "";
}

/** True when asterisk-wrapped words are the whole reason `text` is refused. */
function refusedOnlyForEmphasis(text: string): boolean {
  if (fold(text).search(EMPHASIS) === -1) return false;
  return isBlocked(text, freshBudget()) && !isBlocked(text, freshBudget(), "emphasis-only");
}

/**
 * A sentence telling the owner what to change. When masked text the filter
 * couldn't check, or asterisk-wrapped words, are the whole reason, it says
 * so, since nothing else would tell them why "*AP*" was refused.
 */
export function blockedFieldMessage(issue: BlockedPresetText, preset: Preset): string {
  if (issue.unchecked === "too-many") {
    return "The preset has more words with asterisks than the library can check. Remove some asterisks and try again.";
  }
  if (issue.unchecked === "too-long") {
    return `${FIELD_LABELS[issue.field]} has a word with asterisks too long to check. Remove the asterisks and try again.`;
  }
  const message = `${FIELD_LABELS[issue.field]} has language the public library doesn't allow.`;
  if (refusedOnlyForEmphasis(fieldText(preset, issue))) {
    return `${message} Asterisks around a word are read as hidden letters: remove them and try again.`;
  }
  return `${message} Change it and try again.`;
}
