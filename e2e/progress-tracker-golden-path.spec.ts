import { expect, test } from "@playwright/test";

import {
  createProfile,
  deckTaskRow,
  mockTarkovApi,
  profileSwitcher,
} from "./helpers/progress-tracker";

const ALPHA = "Secure the Alpha Widget";

test.describe("Progress Tracker golden path", () => {
  test("create profile, complete a task, mark a custom item's stash count, reload, and confirm it all persisted", async ({
    page,
  }) => {
    // TODO: the Items tab is only temporarily WIP-disabled (see ProgressTrackerPage.tsx).
    // Remove this skip once that flag comes off. The quest steps were moved to the Command
    // Deck on 2026-11-28 (same pattern as the live profile-isolation spec); the Items steps
    // haven't run since the tab was disabled, so expect to update them too.
    test.skip(true, "Items tab is WIP-disabled");

    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (error) => {
      consoleErrors.push(error.message);
    });

    await mockTarkovApi(page);
    await page.goto("/progress-tracker");

    await createProfile(page, "GoldenProfile");

    // Complete a task from the Command Deck (the Quests tab's default view).
    const alphaRow = deckTaskRow(page, ALPHA);
    await alphaRow.click();
    await page.getByRole("button", { name: "Start task", exact: true }).click();
    await expect(alphaRow.getByText("In Progress", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Complete", exact: true }).click();
    await expect(alphaRow.getByText("Done", { exact: true })).toBeVisible();

    // Mark an item's stash count via a custom item (a completed task's own
    // item requirements stop being tracked once it's no longer `inprog`,
    // see `getTrackedItems`, so this exercises the general stash-editing
    // path rather than depending on the just-completed task's item).
    await page.getByRole("tab", { name: "Items" }).click();
    await page.getByRole("button", { name: "Add Custom Item" }).click();
    await page.getByLabel("Search items").fill("Alpha Widget");
    await page
      .getByRole("button", { name: /Alpha Widget/ })
      .first()
      .click();
    await page.getByRole("button", { name: "Add Item" }).click();

    await expect(page.getByText("Custom Items (1)")).toBeVisible();
    const itemRow = page.getByRole("listitem").filter({ hasText: "Alpha Widget" });
    await expect(itemRow.getByText(/Remaining 1/)).toBeVisible();

    // Not `getByLabel("Have")`: that substring-matches 3 elements in this
    // row (the stash input's "Have {name}" label, plus the pending
    // decrease/increase buttons' "Decrease/Increase Have {name}" labels),
    // a Playwright strict-mode violation. Scoping to the spinbutton role
    // isolates the `<input type="number">` uniquely, since the buttons have
    // role "button".
    await itemRow.getByRole("spinbutton", { name: "Have" }).fill("1");
    await expect(itemRow.getByText(/Remaining 0/)).toBeVisible();

    // Reload and confirm every piece of state above survived.
    await page.reload();

    await expect(profileSwitcher(page, "GoldenProfile")).toBeVisible();
    // The Quests tab opens on the Command Deck again after a reload.
    await expect(deckTaskRow(page, ALPHA).getByText("Done", { exact: true })).toBeVisible();

    await page.getByRole("tab", { name: "Items" }).click();
    const itemRowAfterReload = page.getByRole("listitem").filter({ hasText: "Alpha Widget" });
    await expect(itemRowAfterReload.getByRole("spinbutton", { name: "Have" })).toHaveValue("1");
    await expect(itemRowAfterReload.getByText(/Remaining 0/)).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });
});
