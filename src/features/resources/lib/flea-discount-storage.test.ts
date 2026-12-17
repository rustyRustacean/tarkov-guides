import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearProfileStorage,
  profileStorageKey,
} from "@/features/progress-tracker/persistence/profile-storage";
import { removeStoredValuesWithPrefix } from "@/shared/lib/persistence/local-storage-value";

import {
  hideoutManagementKey,
  parseHideoutManagementLevel,
  saveHideoutManagementLevel,
  useHideoutManagementLevel,
} from "./flea-discount-storage";

beforeEach(() => {
  removeStoredValuesWithPrefix("tarkovguides.");
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("hideoutManagementKey", () => {
  it("is per-character tracker data with a profile, and one key per mode without", () => {
    expect(hideoutManagementKey("main", "PVP")).toBe(
      profileStorageKey("main", "PVP", "flea-fee-hideout-management"),
    );
    expect(hideoutManagementKey(null, "PVE")).toBe("tarkovguides.flea-fee-hideout-management.PVE");
  });
});

describe("a profile's level", () => {
  it("goes when the tracker clears that character or profile, and the no-profile level stays", () => {
    saveHideoutManagementLevel("main", "PVP", 51);
    saveHideoutManagementLevel("main", "PVE", 30);
    saveHideoutManagementLevel(null, "PVP", 10);
    const { result } = renderHook(() => useHideoutManagementLevel("main", "PVE"));
    expect(result.current).toBe(30);

    act(() => {
      clearProfileStorage("main", "PVE");
    });

    expect(result.current).toBe(0);
    expect(window.localStorage.getItem(hideoutManagementKey("main", "PVP"))).toBe("51");

    clearProfileStorage();

    expect(window.localStorage.getItem(hideoutManagementKey("main", "PVP"))).toBeNull();
    expect(window.localStorage.getItem(hideoutManagementKey(null, "PVP"))).toBe("10");
  });
});

describe("parseHideoutManagementLevel", () => {
  it("reads a whole level", () => {
    expect(parseHideoutManagementLevel("0")).toBe(0);
    expect(parseHideoutManagementLevel("27")).toBe(27);
    expect(parseHideoutManagementLevel("51")).toBe(51);
  });

  it("caps a level above the max", () => {
    expect(parseHideoutManagementLevel("99")).toBe(51);
  });

  it("treats empty, negative, fractional or junk values as 0", () => {
    expect(parseHideoutManagementLevel("")).toBe(0);
    expect(parseHideoutManagementLevel("-5")).toBe(0);
    expect(parseHideoutManagementLevel("10.5")).toBe(0);
    expect(parseHideoutManagementLevel("abc")).toBe(0);
    expect(parseHideoutManagementLevel(" 7")).toBe(0);
  });
});

describe("saveHideoutManagementLevel", () => {
  it("clamps and floors before saving", () => {
    const key = hideoutManagementKey(null, "PVP");
    saveHideoutManagementLevel(null, "PVP", 60);
    expect(window.localStorage.getItem(key)).toBe("51");
    saveHideoutManagementLevel(null, "PVP", -3);
    expect(window.localStorage.getItem(key)).toBe("0");
    saveHideoutManagementLevel(null, "PVP", 12.8);
    expect(window.localStorage.getItem(key)).toBe("12");
    saveHideoutManagementLevel(null, "PVP", Number.NaN);
    expect(window.localStorage.getItem(key)).toBe("0");
  });
});

describe("useHideoutManagementLevel", () => {
  it("is 0 until saved, then follows saves for its own mode only", () => {
    const pvp = renderHook(() => useHideoutManagementLevel(null, "PVP"));
    const pve = renderHook(() => useHideoutManagementLevel(null, "PVE"));
    expect(pvp.result.current).toBe(0);

    act(() => {
      saveHideoutManagementLevel(null, "PVP", 33);
    });

    expect(pvp.result.current).toBe(33);
    expect(pve.result.current).toBe(0);
  });

  it("keeps each profile's level apart, and apart from the no-profile level", () => {
    const main = renderHook(() => useHideoutManagementLevel("main", "PVP"));
    const alt = renderHook(() => useHideoutManagementLevel("alt", "PVP"));
    const none = renderHook(() => useHideoutManagementLevel(null, "PVP"));

    act(() => {
      saveHideoutManagementLevel("main", "PVP", 51);
      saveHideoutManagementLevel("alt", "PVP", 5);
    });

    expect(main.result.current).toBe(51);
    expect(alt.result.current).toBe(5);
    expect(none.result.current).toBe(0);
  });

  it("never borrows the no-profile level for a profile", () => {
    saveHideoutManagementLevel(null, "PVP", 40);
    const { result } = renderHook(() => useHideoutManagementLevel("main", "PVP"));
    expect(result.current).toBe(0);
  });

  it("keeps working this visit when storage throws", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { result } = renderHook(() => useHideoutManagementLevel(null, "PVE"));

    act(() => {
      saveHideoutManagementLevel(null, "PVE", 20);
    });

    expect(result.current).toBe(20);
  });
});
