import { beforeEach, describe, expect, it } from "vitest";

import { writeStoredValue } from "@/shared/lib/persistence/local-storage-value";

import { clearProfileStorage, profileStorageKey } from "./profile-storage";

const MAIN_PVP = profileStorageKey("main", "PVP", "thing");
const MAIN_PVE = profileStorageKey("main", "PVE", "thing");
const ALT_PVP = profileStorageKey("alt", "PVP", "thing");
const OTHER = "tarkovguides.theme.v1";

beforeEach(() => {
  clearProfileStorage();
  window.localStorage.clear();
  for (const key of [MAIN_PVP, MAIN_PVE, ALT_PVP, OTHER]) writeStoredValue(key, "1");
});

function stored(key: string): string | null {
  return window.localStorage.getItem(key);
}

describe("profileStorageKey", () => {
  it("puts the profile and mode under the tracker's prefix", () => {
    expect(profileStorageKey("abc", "PVE", "flea")).toBe("tarkovguides.profile.abc.PVE.flea");
  });
});

describe("clearProfileStorage", () => {
  it("removes one character's data", () => {
    clearProfileStorage("main", "PVP");
    expect(stored(MAIN_PVP)).toBeNull();
    expect(stored(MAIN_PVE)).toBe("1");
    expect(stored(ALT_PVP)).toBe("1");
  });

  it("removes one profile's data in every mode", () => {
    clearProfileStorage("main");
    expect(stored(MAIN_PVP)).toBeNull();
    expect(stored(MAIN_PVE)).toBeNull();
    expect(stored(ALT_PVP)).toBe("1");
  });

  it("removes every profile's data and nothing else", () => {
    clearProfileStorage();
    expect(stored(MAIN_PVP)).toBeNull();
    expect(stored(ALT_PVP)).toBeNull();
    expect(stored(OTHER)).toBe("1");
  });

  it("doesn't touch a profile whose id starts with another's", () => {
    const longer = profileStorageKey("main2", "PVP", "thing");
    const dotted = profileStorageKey("main.PVP", "PVE", "thing");
    writeStoredValue(longer, "1");
    writeStoredValue(dotted, "1");
    clearProfileStorage("main");
    clearProfileStorage("main", "PVP");
    expect(stored(longer)).toBe("1");
    expect(stored(dotted)).toBe("1");
  });
});
