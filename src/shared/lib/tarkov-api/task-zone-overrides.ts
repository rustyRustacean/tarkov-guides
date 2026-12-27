import type { RawTaskZone } from "./types";

/**
 * Hand-curated marker positions for quest objectives that tarkov.dev lists
 * with no `zones` yet, usually because the quest is new and its positions
 * haven't been extracted from the game.
 *
 * Applied in `normalizeTask` (`normalize-task.ts`), on the client, so a
 * cached game-data payload picks them up too. An entry is used only while
 * the upstream objective has no zones: once tarkov.dev ships its own, those
 * win and the entry here is dead weight, so remove it.
 *
 * Keyed by objective id, with the task and objective as a trailing comment
 * (same convention as `task-corrections-overrides.ts`). Positions are game
 * world space (`x`/`z` east/north, `y` up), the same space as tarkov.dev
 * zones; take them from an in-game screenshot's filename while standing at
 * the spot, not from a wiki image.
 */
export const TASK_ZONE_OVERRIDES: Readonly<Record<string, readonly RawTaskZone[]>> = {};
