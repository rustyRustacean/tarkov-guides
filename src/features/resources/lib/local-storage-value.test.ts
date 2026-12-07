import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { readStoredValue, useStoredValue, writeStoredValue } from "./local-storage-value";

const KEY = "test.local-storage-value";
const OTHER = "test.local-storage-value.other";

beforeEach(() => {
  writeStoredValue(KEY, "");
  writeStoredValue(OTHER, "");
  window.localStorage.clear();
});

/** What the browser fires in this tab after another tab changes storage. */
function storageEventFromAnotherTab(key: string | null): void {
  window.dispatchEvent(new StorageEvent("storage", { key }));
}

describe("useStoredValue", () => {
  it("is empty until saved, then follows saves", () => {
    const { result } = renderHook(() => useStoredValue(KEY));
    expect(result.current).toBe("");

    act(() => {
      writeStoredValue(KEY, "42");
    });

    expect(result.current).toBe("42");
    expect(window.localStorage.getItem(KEY)).toBe("42");
  });

  it("reads another tab's save of its key", () => {
    writeStoredValue(KEY, "1");
    const { result } = renderHook(() => useStoredValue(KEY));

    act(() => {
      window.localStorage.setItem(KEY, "2");
      storageEventFromAnotherTab(KEY);
    });

    expect(result.current).toBe("2");
  });

  it("drops every cached value when another tab clears storage", () => {
    writeStoredValue(KEY, "1");
    writeStoredValue(OTHER, "2");
    const { result } = renderHook(() => useStoredValue(KEY));
    expect(result.current).toBe("1");

    act(() => {
      window.localStorage.clear();
      storageEventFromAnotherTab(null);
    });

    expect(result.current).toBe("");
    expect(readStoredValue(OTHER)).toBe("");
  });
});
