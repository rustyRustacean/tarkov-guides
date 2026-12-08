import { beforeEach, describe, expect, it } from "vitest";

import { readStoredValue, writeStoredValue } from "@/shared/lib/persistence/local-storage-value";

import { useProgressTrackerStore } from "../store";

import { clearProfileStorage, profileStorageKey } from "./profile-storage";
import { restoreSnapshot } from "./restore-snapshot";

import type { ProgressTrackerSnapshot } from "./types";

const initialState = useProgressTrackerStore.getInitialState();

function snapshotWith(ids: readonly string[]): ProgressTrackerSnapshot {
  return {
    schemaVersion: 1,
    exportedAt: "2026-01-01T00:00:00.000Z",
    profiles: ids.map((id) => ({ id, name: id, face: null })),
    activeProfileId: ids[0] ?? null,
    activeMode: "PVP",
    progressByProfile: {},
    autoStartNext: true,
  };
}

beforeEach(() => {
  useProgressTrackerStore.setState(initialState, true);
  clearProfileStorage();
  window.localStorage.clear();
});

describe("restoreSnapshot", () => {
  it("loads the snapshot's profiles", () => {
    restoreSnapshot(snapshotWith(["a", "b"]));
    expect(useProgressTrackerStore.getState().profiles.map((p) => p.id)).toEqual(["a", "b"]);
  });

  it("removes browser data of profiles the snapshot drops, and keeps the rest", () => {
    restoreSnapshot(snapshotWith(["kept", "gone"]));
    writeStoredValue(profileStorageKey("kept", "PVP", "thing"), "1");
    writeStoredValue(profileStorageKey("gone", "PVE", "thing"), "1");

    restoreSnapshot(snapshotWith(["kept", "new"]));

    expect(readStoredValue(profileStorageKey("kept", "PVP", "thing"))).toBe("1");
    expect(readStoredValue(profileStorageKey("gone", "PVE", "thing"))).toBe("");
  });
});
