import { pickBestTraderSell } from "./normalize-item";

import type { RawItem, RawTarkovApiResponseData, RawTask } from "./types";

/**
 * A PvE or Seasonal task as sent by `/api/tarkov-data`: the full task when
 * it differs from the regular task with the same id (or has none), or just
 * that id when the two are identical.
 */
export type WireModeTask = RawTask | string;

/**
 * The `/api/tarkov-data` response body. It is `RawTarkovApiResponseData`
 * made smaller in two ways, both undone or harmless on the client:
 * - `tasksPve`/`tasksSeason` reference identical regular tasks by id. On
 *   2026-12-10, 464 of 502 PvE and 461 of 465 Seasonal tasks were byte for
 *   byte the regular task, about 2.5 MB of the 11 MB response.
 * - Each item's `sellFor` keeps only its best non-flea trader offer, the
 *   only entry the app reads (`pickBestTraderSell`). About 1.7 MB.
 *
 * Why size matters: Vercel's CDN only caches function responses up to
 * 10 MB, and the route relies on that cache (see its doc comment).
 */
export interface TarkovDataWire extends Omit<RawTarkovApiResponseData, "tasksPve" | "tasksSeason"> {
  tasksPve: readonly WireModeTask[];
  tasksSeason: readonly WireModeTask[];
}

function encodeModeTasks(
  modeTasks: readonly RawTask[],
  regularJsonById: ReadonlyMap<string, string>,
): WireModeTask[] {
  return modeTasks.map((task) =>
    regularJsonById.get(task.id) === JSON.stringify(task) ? task.id : task,
  );
}

function trimItem(item: RawItem): RawItem {
  const bestSell = pickBestTraderSell(item.sellFor);
  return { ...item, sellFor: bestSell ? [bestSell] : [] };
}

/** Server side: shrinks the joined dataset for the response body. `decodeTarkovDataFromWire` reverses the task references. */
export function encodeTarkovDataForWire(data: RawTarkovApiResponseData): TarkovDataWire {
  const regularJsonById = new Map(data.tasks.map((task) => [task.id, JSON.stringify(task)]));
  return {
    ...data,
    items: data.items.map(trimItem),
    tasksPve: encodeModeTasks(data.tasksPve, regularJsonById),
    tasksSeason: encodeModeTasks(data.tasksSeason, regularJsonById),
  };
}

function decodeModeTasks(
  wireTasks: readonly WireModeTask[],
  regularById: ReadonlyMap<string, RawTask>,
): RawTask[] {
  const tasks: RawTask[] = [];
  for (const entry of wireTasks) {
    if (typeof entry !== "string") {
      tasks.push(entry);
      continue;
    }
    // The encoder only writes ids of tasks it found in `tasks`, so a miss
    // means a malformed body: drop that task rather than fail every mode.
    const regular = regularById.get(entry);
    if (regular) tasks.push(regular);
  }
  return tasks;
}

/** Client side: rebuilds full `tasksPve`/`tasksSeason` lists from a `/api/tarkov-data` body. */
export function decodeTarkovDataFromWire(wire: TarkovDataWire): RawTarkovApiResponseData {
  const regularById = new Map(wire.tasks.map((task) => [task.id, task]));
  return {
    ...wire,
    tasksPve: decodeModeTasks(wire.tasksPve, regularById),
    tasksSeason: decodeModeTasks(wire.tasksSeason, regularById),
  };
}
