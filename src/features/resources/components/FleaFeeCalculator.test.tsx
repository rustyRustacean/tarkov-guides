import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useProgressTrackerStore } from "@/features/progress-tracker/store";
import { profileModeKey } from "@/features/progress-tracker/types";
import {
  calculateFleaNet,
  calculateFleaTax,
  fleaFeeDiscount,
} from "@/shared/lib/flea-market/flea-tax";
import { formatRoubles } from "@/shared/lib/format-roubles";
import { removeStoredValuesWithPrefix } from "@/shared/lib/persistence/local-storage-value";
import { useTarkovGameData } from "@/shared/lib/tarkov-api/use-tarkov-game-data";

import { hideoutManagementKey } from "../lib/flea-discount-storage";
import { makeNormalizedItem } from "../test-fixtures";

import { FleaFeeCalculator } from "./FleaFeeCalculator";

import type { ProfileMode } from "@/features/progress-tracker/types";

vi.mock("@/shared/lib/tarkov-api/use-tarkov-game-data", () => ({
  useTarkovGameData: vi.fn(),
}));

// `TransitionLink` calls `useRouter()`, which throws outside a real Next.js App Router tree.
const router = { push: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
}));

const GPU = makeNormalizedItem({
  id: "gpu",
  name: "Graphics card",
  shortName: "GPU",
  basePrice: 100_000,
  avg24hPrice: 300_000,
  avg24hPve: 250_000,
  traderSell: 120_000,
  traderSellVendor: "Mechanic",
});
const NOTE = makeNormalizedItem({
  id: "note",
  name: "Secret note",
  shortName: "Note",
  types: ["noFlea"],
});

const initialProgressState = useProgressTrackerStore.getInitialState();

function mockGameData(items: readonly ReturnType<typeof makeNormalizedItem>[] | undefined): void {
  vi.mocked(useTarkovGameData).mockReturnValue({
    data: items ? { items } : undefined,
    isPending: items === undefined,
  } as unknown as ReturnType<typeof useTarkovGameData>);
}

function pickItem(query: string, name: string): void {
  fireEvent.change(screen.getByLabelText("Item"), { target: { value: query } });
  fireEvent.click(
    within(screen.getByRole("list", { name: "Matching items" })).getByRole("button", {
      name: new RegExp(name),
    }),
  );
}

/** Creates an active profile with a bucket for each of `modes`, Intelligence Center 3 built in `builtIn`. */
function createProfile(modes: readonly ProfileMode[], builtIn: readonly ProfileMode[]): void {
  const [first, ...rest] = modes;
  if (!first) throw new Error("need at least one mode");
  const store = useProgressTrackerStore.getState();
  const profileId = store.createProfile({ name: "PMC", mode: first, faction: "BEAR", face: null });
  for (const mode of rest) store.createProfileMode({ profileId, mode, faction: "BEAR" });
  useProgressTrackerStore.setState((state) => {
    const progressByProfile = { ...state.progressByProfile };
    for (const mode of builtIn) {
      const key = profileModeKey(profileId, mode);
      const bucket = progressByProfile[key];
      if (!bucket) throw new Error(`no ${mode} bucket`);
      progressByProfile[key] = {
        ...bucket,
        hideoutBuilt: { ...bucket.hideoutBuilt, "intelligence-center:3": true },
      };
    }
    return { progressByProfile, activeMode: first };
  });
}

function intelCheckbox(): HTMLElement {
  return screen.getByRole("checkbox", { name: "Intelligence Center level 3 built" });
}

function listingFee(): HTMLElement {
  const label = screen.getByText("Listing fee");
  const value = label.nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error("no listing fee value");
  return value;
}

beforeEach(() => {
  useProgressTrackerStore.setState(initialProgressState, true);
  mockGameData([GPU, NOTE]);
  removeStoredValuesWithPrefix("tarkovguides.");
});

describe("FleaFeeCalculator", () => {
  it("waits for item data before searching", () => {
    mockGameData(undefined);
    render(<FleaFeeCalculator />);

    expect(screen.getByLabelText("Item")).toBeDisabled();
    expect(screen.getByLabelText("Item")).toHaveAttribute("placeholder", "Loading items…");
  });

  it("fills in the active mode's flea price and shows the fee and what's left", () => {
    useProgressTrackerStore.setState({ activeMode: "PVE" });
    render(<FleaFeeCalculator />);

    pickItem("gpu", "Graphics card");

    expect(screen.getByLabelText("List price per item (₽)")).toHaveValue("250000");
    expect(screen.getByText(formatRoubles(calculateFleaTax(100_000, 250_000)))).toBeInTheDocument();
    expect(screen.getByText(formatRoubles(calculateFleaNet(100_000, 250_000)))).toBeInTheDocument();
    expect(screen.getByText(/so the flea comes out ahead/)).toBeInTheDocument();
  });

  it("multiplies by the quantity", () => {
    render(<FleaFeeCalculator />);
    pickItem("gpu", "Graphics card");

    fireEvent.click(screen.getByRole("button", { name: "Increase Quantity" }));

    expect(
      screen.getByText(formatRoubles(calculateFleaNet(100_000, 300_000, 2))),
    ).toBeInTheDocument();
  });

  it("says when the trader beats a low listing", () => {
    render(<FleaFeeCalculator />);
    pickItem("gpu", "Graphics card");

    fireEvent.change(screen.getByLabelText("List price per item (₽)"), {
      target: { value: "121,000" },
    });

    expect(screen.getByText(/Mechanic pays/)).toHaveTextContent("beats this listing");
  });

  it("offers to restore the market price after the price is changed", () => {
    render(<FleaFeeCalculator />);
    pickItem("gpu", "Graphics card");
    const price = screen.getByLabelText("List price per item (₽)");

    fireEvent.change(price, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: /Use the PvP 24h average/ }));

    expect(price).toHaveValue("300000");
  });

  it("asks for a price when there's no market price to suggest", () => {
    render(<FleaFeeCalculator />);
    pickItem("note", "Secret note");

    expect(screen.getByLabelText("List price per item (₽)")).toHaveValue("");
    expect(screen.getByText("Enter a list price to see the fee.")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("not sellable on the flea market");
  });

  it("clears the picked item", () => {
    render(<FleaFeeCalculator />);
    pickItem("gpu", "Graphics card");

    fireEvent.click(screen.getByRole("button", { name: "Clear item" }));

    expect(screen.getByText("Pick an item to get started.")).toBeInTheDocument();
    expect(screen.getByLabelText("List price per item (₽)")).toBeDisabled();
  });
});

describe("FleaFeeCalculator fee discounts", () => {
  it("applies no discount without a profile, says so, and points to the Progress Tracker", () => {
    render(<FleaFeeCalculator />);
    pickItem("gpu", "Graphics card");

    expect(intelCheckbox()).not.toBeChecked();
    expect(listingFee()).toHaveTextContent(formatRoubles(calculateFleaTax(100_000, 300_000)));
    expect(screen.queryByText("Discount")).not.toBeInTheDocument();
    expect(screen.getByText(/No discount applied/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Progress Tracker" })).toHaveAttribute(
      "href",
      "/progress-tracker",
    );
    expect(screen.getByLabelText("Hideout Management level")).toBeDisabled();
    expect(screen.getByText("Only counts with Intelligence Center level 3.")).toBeInTheDocument();
  });

  it("ticks Intelligence Center 3 from the active profile and takes 30% off the fee", () => {
    createProfile(["PVP"], ["PVP"]);
    render(<FleaFeeCalculator />);
    pickItem("gpu", "Graphics card");

    const full = calculateFleaTax(100_000, 300_000);
    const discounted = calculateFleaTax(100_000, 300_000, 1, 0.3);
    expect(intelCheckbox()).toBeChecked();
    expect(intelCheckbox()).toHaveAccessibleDescription("Built in your PvP profile's hideout.");
    expect(listingFee()).toHaveTextContent(formatRoubles(discounted));
    expect(
      screen.getByText(formatRoubles(calculateFleaNet(100_000, 300_000, 1, 0.3))),
    ).toBeInTheDocument();
    expect(screen.getByText("Discount").nextElementSibling).toHaveTextContent(
      `30% off(saves ${formatRoubles(full - discounted)})`,
    );
    expect(
      screen.getByText("Includes your 30% discount (Intelligence Center level 3)."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Hideout Management level")).toBeEnabled();
  });

  it("follows the profile for the header's mode", () => {
    createProfile(["PVP", "PVE"], ["PVE"]);
    render(<FleaFeeCalculator />);

    expect(intelCheckbox()).not.toBeChecked();
    expect(intelCheckbox()).toHaveAccessibleDescription(
      "Not built in your PvP profile's hideout yet.",
    );

    act(() => {
      useProgressTrackerStore.getState().switchMode("PVE");
    });

    expect(intelCheckbox()).toBeChecked();
  });

  it("lets the reader override the profile either way", () => {
    createProfile(["PVP"], ["PVP"]);
    render(<FleaFeeCalculator />);
    pickItem("gpu", "Graphics card");

    fireEvent.click(intelCheckbox());
    expect(intelCheckbox()).not.toBeChecked();
    expect(intelCheckbox()).toHaveAccessibleDescription(
      "Built in your PvP profile's hideout, changed here for this visit.",
    );
    expect(listingFee()).toHaveTextContent(formatRoubles(calculateFleaTax(100_000, 300_000)));

    fireEvent.click(intelCheckbox());
    expect(intelCheckbox()).toBeChecked();
    expect(intelCheckbox()).toHaveAccessibleDescription("Built in your PvP profile's hideout.");
  });

  it("follows the profile again once the box is put back in line with it", () => {
    createProfile(["PVP"], ["PVP"]);
    render(<FleaFeeCalculator />);
    fireEvent.click(intelCheckbox());
    fireEvent.click(intelCheckbox());

    act(() => {
      useProgressTrackerStore.setState((state) => ({
        progressByProfile: Object.fromEntries(
          Object.entries(state.progressByProfile).map(([key, bucket]) => [
            key,
            { ...bucket, hideoutBuilt: {} },
          ]),
        ),
      }));
    });

    expect(intelCheckbox()).not.toBeChecked();
  });

  it("asks a profile with no character in the header's mode to set one up", () => {
    createProfile(["PVP"], ["PVP"]);
    act(() => {
      useProgressTrackerStore.getState().switchMode("PVE");
    });
    render(<FleaFeeCalculator />);

    expect(intelCheckbox()).not.toBeChecked();
    expect(intelCheckbox()).toHaveAccessibleDescription(
      "Set up a PvE character in the Progress Tracker to fill this in for you.",
    );
  });

  it("starts a new profile at level 0, not the level set without one", () => {
    render(<FleaFeeCalculator />);
    fireEvent.click(intelCheckbox());
    fireEvent.change(screen.getByLabelText("Hideout Management level"), {
      target: { value: "40" },
    });

    act(() => {
      createProfile(["PVP"], ["PVP"]);
    });

    expect(screen.getByLabelText("Hideout Management level")).toHaveValue(0);
  });

  it("keeps an override to the profile it was made for", () => {
    createProfile(["PVP"], ["PVP"]);
    const mainId = useProgressTrackerStore.getState().activeProfileId;
    createProfile(["PVP"], []);
    render(<FleaFeeCalculator />);

    fireEvent.click(intelCheckbox());
    expect(intelCheckbox()).toBeChecked();

    act(() => {
      if (mainId) useProgressTrackerStore.getState().switchProfile(mainId);
    });
    expect(intelCheckbox()).toBeChecked();
    fireEvent.click(intelCheckbox());
    expect(intelCheckbox()).not.toBeChecked();

    act(() => {
      const alt = useProgressTrackerStore.getState().profiles.find((p) => p.id !== mainId);
      if (alt) useProgressTrackerStore.getState().switchProfile(alt.id);
    });
    expect(intelCheckbox()).toBeChecked();
  });

  it("hides what the discount saved when rounding leaves nothing", () => {
    mockGameData([
      makeNormalizedItem({ id: "bolt", name: "Bolts", shortName: "Bolts", basePrice: 12 }),
    ]);
    render(<FleaFeeCalculator />);
    pickItem("bolt", "Bolts");
    fireEvent.change(screen.getByLabelText("List price per item (₽)"), { target: { value: "12" } });

    fireEvent.click(intelCheckbox());

    // A raw fee of 1.2 rounds to 1 with or without 30% off (0.84).
    expect(calculateFleaTax(12, 12)).toBe(1);
    expect(calculateFleaTax(12, 12, 1, 0.3)).toBe(1);
    expect(screen.getByText("Discount").nextElementSibling).toHaveTextContent(/^30% off$/);
  });

  it("lets the reader tick it without a profile", () => {
    render(<FleaFeeCalculator />);
    pickItem("gpu", "Graphics card");

    fireEvent.click(intelCheckbox());

    expect(intelCheckbox()).toBeChecked();
    expect(listingFee()).toHaveTextContent(
      formatRoubles(calculateFleaTax(100_000, 300_000, 1, 0.3)),
    );
  });

  it("adds Hideout Management to the discount and saves the level per mode with no profile", () => {
    const { unmount } = render(<FleaFeeCalculator />);
    pickItem("gpu", "Graphics card");
    fireEvent.click(intelCheckbox());

    fireEvent.change(screen.getByLabelText("Hideout Management level"), {
      target: { value: "51" },
    });

    const discount = fleaFeeDiscount({ intelCenter3: true, hideoutManagementLevel: 51 });
    expect(listingFee()).toHaveTextContent(
      formatRoubles(calculateFleaTax(100_000, 300_000, 1, discount)),
    );
    expect(screen.getByText("Discount").nextElementSibling).toHaveTextContent("45.3% off");
    expect(
      screen.getByText(
        "Includes your 45.3% discount (Intelligence Center level 3, Hideout Management level 51).",
      ),
    ).toBeInTheDocument();
    expect(window.localStorage.getItem(hideoutManagementKey(null, "PVP"))).toBe("51");

    unmount();
    render(<FleaFeeCalculator />);
    expect(screen.getByLabelText("Hideout Management level")).toHaveValue(51);

    act(() => {
      useProgressTrackerStore.getState().switchMode("PVE");
    });
    expect(screen.getByLabelText("Hideout Management level")).toHaveValue(0);
  });

  it("saves the Hideout Management level per profile", () => {
    createProfile(["PVP"], ["PVP"]);
    const mainId = useProgressTrackerStore.getState().activeProfileId;
    render(<FleaFeeCalculator />);
    fireEvent.change(screen.getByLabelText("Hideout Management level"), {
      target: { value: "51" },
    });

    act(() => {
      createProfile(["PVP"], ["PVP"]);
    });
    expect(screen.getByLabelText("Hideout Management level")).toHaveValue(0);
    fireEvent.change(screen.getByLabelText("Hideout Management level"), {
      target: { value: "5" },
    });

    act(() => {
      if (mainId) useProgressTrackerStore.getState().switchProfile(mainId);
    });
    expect(screen.getByLabelText("Hideout Management level")).toHaveValue(51);
    expect(window.localStorage.getItem(hideoutManagementKey(mainId, "PVP"))).toBe("51");
  });

  it("compares the trader offer with the discounted proceeds", () => {
    render(<FleaFeeCalculator />);
    pickItem("gpu", "Graphics card");
    fireEvent.change(screen.getByLabelText("List price per item (₽)"), {
      target: { value: "130000" },
    });
    expect(screen.getByText(/Mechanic pays/)).toHaveTextContent("beats this listing");

    fireEvent.click(intelCheckbox());

    expect(screen.getByText(/Mechanic pays/)).toHaveTextContent("so the flea comes out ahead");
  });
});
