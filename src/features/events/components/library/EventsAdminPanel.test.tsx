import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithQueryClient } from "@/test/render-with-providers";

import { buildCatalogIndex } from "../../catalog/catalog-index";

import { EventsAdminPanel } from "./EventsAdminPanel";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/shared/lib/tarkov-api/use-tarkov-game-data", () => ({
  useTarkovGameData: () => ({ data: { items: [] }, isPending: false }),
}));
const index = buildCatalogIndex({
  version: 1,
  categories: [
    { id: "body-armor", name: "Body armor", slug: "body-armor", parent: null, icon: null },
  ],
  items: {},
});
vi.mock("../../catalog/use-item-catalog", () => ({
  useItemCatalog: () => ({ index, isPending: false, isError: false }),
}));

const ADMIN_KEY = "admin-key-".repeat(4);
const ID = "abcdefghjk";
const ENTRY = { id: ID, name: "Rude preset", uses: 2, rules: 1, publishedAt: 1, reports: 3 };
const PRESET = {
  id: ID,
  name: "Rude preset",
  description: "",
  rules: [{ id: "r1", kind: "ban", target: { type: "category", id: "body-armor" } }],
};

const fetchMock = vi.fn<typeof fetch>();

function bodyOf(init: RequestInit | undefined): {
  adminKey?: string;
  action?: string;
  id?: string;
} {
  return typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, string>) : {};
}

/** Answers admin calls by action; a wrong key gets 403. */
function serve() {
  fetchMock.mockImplementation((_input, init) => {
    const { adminKey, action } = bodyOf(init);
    let reply: [number, unknown];
    if (adminKey !== ADMIN_KEY)
      reply = [403, { error: "forbidden", reason: "That admin key isn't right." }];
    else if (action === "list") reply = [200, { hidden: [ENTRY] }];
    else if (action === "view") reply = [200, { ...ENTRY, status: "hidden", preset: PRESET }];
    else if (action === "restore") reply = [200, { status: "listed" }];
    else if (action === "hide") reply = [200, { status: "hidden" }];
    else reply = [200, { deleted: true }];
    return Promise.resolve(new Response(JSON.stringify(reply[1]), { status: reply[0] }));
  });
}

function signIn(key = ADMIN_KEY) {
  renderWithQueryClient(<EventsAdminPanel />);
  fireEvent.change(screen.getByLabelText("Admin key"), { target: { value: key } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

/** Every key and value in a storage area, as one string. */
function everythingIn(storage: Storage): string {
  const parts: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i) ?? "";
    parts.push(key, storage.getItem(key) ?? "");
  }
  return parts.join("\n");
}

function actionsSent(): string[] {
  return fetchMock.mock.calls.map(([, init]) => bodyOf(init).action ?? "");
}

describe("EventsAdminPanel", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/resources/events/admin");
    vi.stubGlobal("fetch", fetchMock);
    serve();
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("lists hidden presets with their report counts after signing in", async () => {
    signIn();
    const row = (await screen.findByText("Rude preset")).closest("li");
    expect(row).not.toBeNull();
    expect(row).toHaveTextContent("3 reports");
    expect(bodyOf(fetchMock.mock.calls[0]?.[1])).toEqual({ adminKey: ADMIN_KEY, action: "list" });
  });

  it("keeps the admin key only in memory: never in storage, the URL or a request URL", async () => {
    signIn();
    await screen.findByText("Rude preset");
    expect(everythingIn(window.localStorage)).not.toContain(ADMIN_KEY);
    expect(everythingIn(window.sessionStorage)).not.toContain(ADMIN_KEY);
    expect(window.location.href).not.toContain(ADMIN_KEY);
    // The client always calls fetch with a path string.
    for (const [input] of fetchMock.mock.calls) {
      expect(typeof input === "string" ? input : "").not.toContain(ADMIN_KEY);
    }
    expect(screen.queryByDisplayValue(ADMIN_KEY)).not.toBeInTheDocument();
  });

  it("says so when the key is wrong, and stays signed out", async () => {
    signIn("wrong-key".repeat(4));
    expect(await screen.findByRole("alert")).toHaveTextContent("isn't right");
    expect(screen.getByLabelText("Admin key")).toBeInTheDocument();
  });

  it("reviews a preset and restores it", async () => {
    signIn();
    fireEvent.click(await screen.findByRole("button", { name: "Review" }));
    expect(await screen.findByText("Body armor")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    await vi.waitFor(() => {
      expect(actionsSent()).toContain("restore");
    });
  });

  it("deletes a preset only after confirming", async () => {
    signIn();
    fireEvent.click(await screen.findByRole("button", { name: "Review" }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    expect(actionsSent()).not.toContain("delete");
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete for good" }));
    await vi.waitFor(() => {
      expect(actionsSent()).toContain("delete");
    });
  });

  it("looks up any preset by its link", async () => {
    signIn();
    await screen.findByText("Rude preset");
    fireEvent.change(screen.getByLabelText("Preset link or id"), {
      target: { value: `https://example.com/resources/events/presets/${ID}` },
    });
    fireEvent.click(screen.getByRole("button", { name: "Look up" }));
    await vi.waitFor(() => {
      expect(fetchMock.mock.calls.some(([, init]) => bodyOf(init).id === ID)).toBe(true);
    });
  });

  it("forgets the key on sign out", async () => {
    signIn();
    await screen.findByText("Rude preset");
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(screen.getByLabelText("Admin key")).toHaveValue("");
  });
});
