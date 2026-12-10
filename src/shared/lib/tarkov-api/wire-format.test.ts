import { describe, expect, it } from "vitest";

import { decodeTarkovDataFromWire, encodeTarkovDataForWire } from "./wire-format";

import type { RawItem, RawSellForEntry, RawTarkovApiResponseData, RawTask } from "./types";
import type { TarkovDataWire } from "./wire-format";

function makeRawItem(overrides: Partial<RawItem> = {}): RawItem {
  return {
    id: "item-1",
    name: "LEDX",
    shortName: "LEDX",
    iconLink: null,
    wikiLink: null,
    basePrice: 100_000,
    avg24hPrice: 350_000,
    lastLowPrice: 340_000,
    changeLast48hPercent: 1,
    width: 1,
    height: 1,
    types: ["barter"],
    sellFor: [],
    buyFor: [],
    ...overrides,
  };
}

function makeRawTask(overrides: Partial<RawTask> = {}): RawTask {
  return {
    id: "task-1",
    name: "Bad Habit",
    kappaRequired: true,
    hasHiddenRequirement: false,
    minPlayerLevel: 10,
    experience: 5000,
    wikiLink: null,
    factionName: null,
    taskImageLink: null,
    availableDelaySecondsMin: 0,
    availableDelaySecondsMax: 0,
    restartable: false,
    lightkeeperRequired: false,
    requiredPrestige: null,
    trader: { id: "trader-1", name: "Trader", imageLink: null },
    map: null,
    taskRequirements: [],
    traderRequirements: [],
    objectives: [],
    failConditions: [],
    finishRewards: null,
    startRewards: null,
    failureOutcome: null,
    ...overrides,
  };
}

function makeRawData(overrides: Partial<RawTarkovApiResponseData> = {}): RawTarkovApiResponseData {
  return {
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
    ...overrides,
  };
}

function sell(vendor: string, priceRUB: number): RawSellForEntry {
  return { priceRUB, vendor: { name: vendor, normalizedName: vendor.toLowerCase() } };
}

/** What the browser receives: the encoded body after a JSON round trip. */
function throughJson(wire: TarkovDataWire): TarkovDataWire {
  return JSON.parse(JSON.stringify(wire)) as TarkovDataWire;
}

describe("encodeTarkovDataForWire", () => {
  it("sends an identical mode task as its id and a changed or mode-only task in full", () => {
    const shared = makeRawTask({ id: "shared" });
    const regularVersion = makeRawTask({ id: "changed", experience: 100 });
    const pveVersion = makeRawTask({ id: "changed", experience: 200 });
    const pveOnly = makeRawTask({ id: "pve-only" });
    const wire = encodeTarkovDataForWire(
      makeRawData({
        tasks: [shared, regularVersion],
        tasksPve: [pveOnly, shared, pveVersion],
        tasksSeason: [shared],
      }),
    );

    expect(wire.tasks).toEqual([shared, regularVersion]);
    expect(wire.tasksPve).toEqual([pveOnly, "shared", pveVersion]);
    expect(wire.tasksSeason).toEqual(["shared"]);
  });

  it("keeps only each item's best non-flea trader sell offer", () => {
    const wire = encodeTarkovDataForWire(
      makeRawData({
        items: [
          makeRawItem({
            id: "a",
            sellFor: [sell("Prapor", 300), sell("Flea-Market", 9000), sell("Therapist", 450)],
          }),
          makeRawItem({ id: "b", sellFor: [sell("Flea-Market", 9000)] }),
        ],
      }),
    );

    expect(wire.items[0]?.sellFor).toEqual([sell("Therapist", 450)]);
    expect(wire.items[1]?.sellFor).toEqual([]);
  });
});

describe("decodeTarkovDataFromWire", () => {
  it("round-trips the mode task lists in their original order", () => {
    const shared = makeRawTask({ id: "shared" });
    const other = makeRawTask({ id: "other", name: "Other" });
    const pveVersion = makeRawTask({ id: "other", name: "Other (PvE)" });
    const pveOnly = makeRawTask({ id: "pve-only" });
    const data = makeRawData({
      tasks: [shared, other],
      tasksPve: [pveOnly, pveVersion, shared],
      tasksSeason: [other, shared],
    });

    const decoded = decodeTarkovDataFromWire(throughJson(encodeTarkovDataForWire(data)));

    expect(decoded).toEqual(data);
  });

  it("drops a task reference that matches no regular task", () => {
    const shared = makeRawTask({ id: "shared" });
    const wire: TarkovDataWire = {
      ...makeRawData({ tasks: [shared] }),
      tasksPve: ["missing", "shared"],
    };

    expect(decodeTarkovDataFromWire(wire).tasksPve).toEqual([shared]);
  });

  it("passes a body with full task objects through unchanged", () => {
    const data = makeRawData({ tasks: [makeRawTask()], tasksPve: [makeRawTask()] });

    expect(decodeTarkovDataFromWire(data)).toEqual(data);
  });
});
