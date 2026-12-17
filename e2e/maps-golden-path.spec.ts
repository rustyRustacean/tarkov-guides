import { expect, test } from "@playwright/test";

import { createProfile, mockTarkovApi, profileSwitcher } from "./helpers/progress-tracker";

import type { MapsSnapshot } from "@/features/maps/persistence/types";
import type { Locator, Page } from "@playwright/test";

const MAPS_STORAGE_KEY = "tarkovguides.maps.v1";

/** `ANONYMOUS_PROFILE_ID` in `features/maps/store.ts`: where drawings go with no active profile. */
const LOCAL_BUCKET = "__local__";

/** Console errors plus uncaught page errors, for a final `toEqual([])`. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (error) => {
    errors.push(error.message);
  });
  return errors;
}

/**
 * Every committed annotation on the map. Strokes render as Leaflet vector
 * paths in the overlay pane, which holds nothing else with this fixture:
 * the ruler and exit paths are off by default, and the mock tasks have no
 * map markers.
 */
function drawnStrokes(page: Page): Locator {
  return page.locator(".leaflet-overlay-pane path");
}

/** Draws one pen stroke, clear of the toolbar's top-right panel, once draw mode is on. */
async function drawStroke(page: Page): Promise<void> {
  await expect(page.getByRole("button", { name: "Drawing", exact: true })).toBeVisible();
  const mapCanvas = page.locator(".leaflet-container");
  await expect(mapCanvas).toBeVisible();
  const box = await mapCanvas.boundingBox();
  if (!box) throw new Error("Map canvas has no bounding box");

  const startX = box.x + box.width * 0.6;
  const startY = box.y + box.height * 0.55;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 60, startY + 30);
  await page.mouse.move(startX + 120, startY + 60);
  await page.mouse.up();
}

/**
 * Turns draw mode on and ticks "Save drawings after refresh" (off by
 * default, in the toolbar's "Advanced settings", which only shows while
 * drawing). Without it every drawing is stripped from the saved snapshot.
 */
async function startDrawingWithSaveOn(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Draw", exact: true }).click();
  await page.getByRole("button", { name: "Advanced settings", exact: true }).click();
  await page.getByRole("checkbox", { name: "Save drawings after refresh" }).check();
}

/**
 * Opens the items & tasks panel if it's collapsed, then waits for its
 * Missions tab. The panel collapses itself once per mount when its content
 * check first says "nothing to list". With no profile that's correct. With
 * a saved profile it's a known bug: that check runs before the progress
 * store has hydrated, sees no active profile, and collapses a panel that
 * does have content. So after a reload the panel is collapsed today and
 * should stay open once the bug is fixed; this helper accepts both. No
 * race with that collapse: the tabs only render once game data has loaded,
 * and the collapse fires on the first commit, before that.
 */
async function openItemsTasksPanel(page: Page): Promise<void> {
  const expand = page.getByRole("button", { name: "Expand items & tasks panel" });
  const missionsTab = page.getByRole("tab", { name: "Missions", exact: true });
  await expect(expand.or(missionsTab)).toBeVisible();
  if (await expand.isVisible()) await expand.click();
  await expect(missionsTab).toBeVisible();
}

/** A task's row in the sidebar's Missions pane, never an action toast with the same text. */
function missionsRow(page: Page, taskName: string): Locator {
  return page
    .getByRole("tabpanel", { name: "Missions" })
    .getByRole("listitem")
    .filter({ hasText: taskName });
}

async function readSnapshot(page: Page): Promise<MapsSnapshot> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), MAPS_STORAGE_KEY);
  expect(raw).not.toBeNull();
  return JSON.parse(raw ?? "{}") as MapsSnapshot;
}

/** Pen strokes saved for one profile bucket on one map, across all its variants. */
function savedStrokes(snapshot: MapsSnapshot, profileId: string, map: string) {
  const layers = Object.values(snapshot.profileState[profileId]?.annotations[map] ?? {});
  return layers.flatMap((layer) => layer.strokes);
}

test.describe("Maps golden path", () => {
  test("drawing without a profile: gone after a reload by default, kept once saving is on", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await mockTarkovApi(page);
    await page.goto("/maps");

    // No profile, and Draw still works (since 2026-07-24): strokes go to a
    // local bucket instead of a profile's.
    await expect(profileSwitcher(page, "No Profile")).toBeVisible();
    await page.getByRole("button", { name: "Draw", exact: true }).click();
    await drawStroke(page);
    await expect(drawnStrokes(page)).toHaveCount(1);

    // By default drawings last only until the page reloads. Waiting for Draw
    // is what makes the zero-stroke check below meaningful: Draw lives in
    // the lazily loaded map, which mounts after `MapsPage` has hydrated the
    // store, and it renders together with any strokes that hydrated.
    await page.reload();
    await expect(page.getByRole("button", { name: "Draw", exact: true })).toBeVisible();
    const wiped = await readSnapshot(page);
    expect(wiped.persistDrawingsAcrossReload).toBe(false);
    expect(savedStrokes(wiped, LOCAL_BUCKET, "reserve")).toEqual([]);
    await expect(drawnStrokes(page)).toHaveCount(0);

    // With the opt-in on, the next drawing survives the reload.
    await startDrawingWithSaveOn(page);
    await drawStroke(page);
    await expect(drawnStrokes(page)).toHaveCount(1);

    await page.reload();
    const kept = await readSnapshot(page);
    expect(kept.persistDrawingsAcrossReload).toBe(true);
    expect(Object.keys(kept.profileState)).toEqual([LOCAL_BUCKET]);
    expect(savedStrokes(kept, LOCAL_BUCKET, "reserve")).toHaveLength(1);
    await expect(drawnStrokes(page)).toHaveCount(1);

    // Map image requests can fail without being a bug; see the golden path below.
    expect(errors.filter((message) => !message.includes("Failed to load resource"))).toEqual([]);
  });

  test("switch maps, start+hide a task, draw an annotation, reload, and confirm it all persisted", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await mockTarkovApi(page);
    await page.goto("/maps");

    // Annotations and task display overrides are per profile. The header's
    // profile switcher is on every page, Maps included.
    await createProfile(page, "MapsProfile");
    await expect(page.getByRole("tab", { name: "Reserve", exact: true })).toHaveAttribute(
      "data-state",
      "active",
    );

    // Switch maps via the picker.
    await page.getByRole("tab", { name: "Woods", exact: true }).click();
    await expect(page.getByRole("tab", { name: "Woods", exact: true })).toHaveAttribute(
      "data-state",
      "active",
    );

    // The panel collapsed itself on load, when there was no profile yet.
    // The sidebar never switches panes by itself (MapSidebar's doc comment:
    // "the query targets the visible pane"), so pick Missions by hand.
    await openItemsTasksPanel(page);
    await page.getByRole("tab", { name: "Missions", exact: true }).click();
    await page.getByRole("searchbox", { name: "Search tasks" }).fill("Alpha Widget");
    await expect(page.getByRole("tab", { name: "Missions", exact: true })).toHaveAttribute(
      "data-state",
      "active",
    );

    // Start a task and toggle its "display on map" override off. Rows are
    // found inside the Missions pane: the "Started <task>" toast that Start
    // raises is a list item with the same text.
    const taskRow = missionsRow(page, "Secure the Alpha Widget");
    await expect(taskRow).toBeVisible();
    await taskRow.getByRole("button", { name: "Start", exact: true }).click();
    await expect(taskRow.getByRole("checkbox")).toBeChecked();
    await taskRow.getByRole("checkbox").click();
    await expect(taskRow.getByRole("checkbox")).not.toBeChecked();

    await startDrawingWithSaveOn(page);
    await drawStroke(page);
    await expect(drawnStrokes(page)).toHaveCount(1);

    // Reload and confirm every piece of state above survived, both in the
    // saved snapshot and in the UI itself.
    await page.reload();

    const snapshot = await readSnapshot(page);
    expect(snapshot.currentMap).toBe("woods");
    expect(snapshot.persistDrawingsAcrossReload).toBe(true);
    const profileIds = Object.keys(snapshot.profileState);
    expect(profileIds).toHaveLength(1);
    const profileId = profileIds[0] ?? "";
    expect(profileId).not.toBe(LOCAL_BUCKET);
    expect(snapshot.profileState[profileId]?.taskDisplayOverrides["task-alpha"]).toBe(false);

    const strokes = savedStrokes(snapshot, profileId, "woods");
    expect(strokes).toHaveLength(1);
    const firstStroke = strokes[0];
    expect(firstStroke?.type).toBe("pen");
    expect(firstStroke?.type === "pen" ? firstStroke.points.length : 0).toBeGreaterThanOrEqual(2);

    await expect(profileSwitcher(page, "MapsProfile")).toBeVisible();
    await expect(page.getByRole("tab", { name: "Woods", exact: true })).toHaveAttribute(
      "data-state",
      "active",
    );
    await expect(drawnStrokes(page)).toHaveCount(1);

    // Neither the panel's open state nor its pane is in the saved snapshot,
    // so it comes back on its default pane (collapsed today, by the bug in
    // `openItemsTasksPanel`'s comment): open it and pick Missions again.
    await openItemsTasksPanel(page);
    await page.getByRole("tab", { name: "Missions", exact: true }).click();
    await page.getByRole("searchbox", { name: "Search tasks" }).fill("Alpha Widget");
    await expect(
      missionsRow(page, "Secure the Alpha Widget").getByRole("checkbox"),
    ).not.toBeChecked();

    // All 38 map image files are bundled under `public/maps/{svg,webp}/` (see
    // `public/maps/SOURCES.md`), so a real image-load 404 here would be a
    // genuine bug. Still filtered rather than asserted as a blanket empty
    // array, defensively, in case a live `assets.tarkov.dev` tile request
    // (Reserve's default "Interactable" variant isn't mocked) hiccups in a
    // real browser. This spec should still catch any OTHER, genuinely
    // unexpected console error.
    expect(errors.filter((message) => !message.includes("Failed to load resource"))).toEqual([]);
  });

  test("header nav and homepage card both link to the real route", async ({ page }) => {
    // /maps calls useTarkovGameData() (via MapSidebar), so mock it for
    // determinism, unlike PvP Guide's equivalent test, which has no live
    // data dependency at all.
    await mockTarkovApi(page);

    await page.goto("/");
    await page.getByRole("link", { name: "Open Maps →" }).click();
    await expect(page).toHaveURL(/\/maps$/);

    await page.goto("/");
    await page.getByRole("link", { name: "Maps", exact: true }).click();
    await expect(page).toHaveURL(/\/maps$/);
  });
});
