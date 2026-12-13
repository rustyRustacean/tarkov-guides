import { expect } from "@playwright/test";

import { TARKOV_DATA_PROXY_PATH } from "@/shared/lib/tarkov-api/fetch-tarkov-data";

import { MOCK_TARKOV_DATA } from "../fixtures/mock-tarkov-data";

import type { Locator, Page } from "@playwright/test";

/**
 * Intercepts the app's one live network dependency (the same-origin
 * `/api/tarkov-data` proxy; the browser hasn't called tarkov.dev's GraphQL
 * endpoint directly since the 2026-07-16 caching-proxy change) and fulfills
 * it with `MOCK_TARKOV_DATA` instead. Must be called before `page.goto()`
 * so the very first request is caught. Keeps these e2e specs deterministic
 * and independent of tarkov.dev's real, ever-changing data (unlike this
 * project's manual verification passes during development, which
 * deliberately hit the real live API). The fulfilled body is the unwrapped
 * `RawTarkovApiResponseData` itself (no GraphQL `{ data: ... }` envelope):
 * that's the proxy route's own response shape, not tarkov.dev's raw one.
 */
export async function mockTarkovApi(page: Page): Promise<void> {
  await page.route(`**${TARKOV_DATA_PROXY_PATH}`, async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(MOCK_TARKOV_DATA),
    });
  });
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * The header's profile switcher button, on every page. Its accessible name
 * is `Active profile: <name>` ("No Profile" before one exists), not the
 * visible name, which is `aria-hidden` so the label stays the same at
 * every width. With `name`, matches only while that profile is active.
 */
export function profileSwitcher(page: Page, name?: string): Locator {
  return page.getByRole(
    "button",
    name === undefined
      ? { name: /^Active profile: / }
      : { name: `Active profile: ${name}`, exact: true },
  );
}

/**
 * Creates a profile through the header's switcher and `ProfileManagerDialog`,
 * then waits until it's the active one (`createProfile` in `store.ts`
 * activates it, and the dialog closes itself on success). The menu item
 * reads "Create Profile" while no profile exists and "Manage Profiles"
 * after, and both open the same dialog. No trailing `Escape`: once the
 * dialog has closed it would land on whatever layer is topmost instead,
 * such as an action toast, and dismiss it.
 */
export async function createProfile(page: Page, name: string): Promise<void> {
  await profileSwitcher(page).click();
  await page.getByRole("menuitem", { name: /^(Create Profile|Manage Profiles)$/ }).click();
  const dialog = page.getByRole("dialog", { name: "Manage Profiles" });
  await dialog.getByLabel("Name", { exact: true }).fill(name);
  await dialog.getByRole("button", { name: "Create Profile", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(profileSwitcher(page, name)).toBeVisible();
}

/** Switches the active profile through the header's switcher, by profile name. */
export async function switchToProfile(page: Page, name: string): Promise<void> {
  await profileSwitcher(page).click();
  // The item's name also carries its mode summary ("PvP · PvE"), so match
  // the name's own span exactly instead of a name prefix.
  await page
    .getByRole("menuitemradio")
    .filter({ has: page.getByText(name, { exact: true }) })
    .click();
  await expect(profileSwitcher(page, name)).toBeVisible();
}

/**
 * A task's row in the Command Deck's sidebar (the Quests tab's default
 * view). The row is a button whose name is the task name followed by its
 * status badge (Available, In Progress, Done, ...), so assert status with
 * `row.getByText("In Progress", { exact: true })`. Clicking it shows the
 * task in the detail pane beside it, where "Start task", "Complete" and
 * "Undo" live. Not `getByRole("listitem")`: action toasts are list items
 * too, and "Started <task name>" would match the same text. Matches by
 * name prefix, so a task whose name starts with another task's full name
 * would match both; the fixture's names don't.
 */
export function deckTaskRow(page: Page, taskName: string): Locator {
  return page.getByRole("button", { name: new RegExp(`^${escapeRegExp(taskName)}`) });
}
