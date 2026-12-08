import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SherpaNote } from "./SherpaNote";

describe("SherpaNote", () => {
  it("sets the tip apart as a labelled aside with its children inside", () => {
    render(
      <SherpaNote>
        <p>Ask before you explain.</p>
      </SherpaNote>,
    );

    const note = screen.getByRole("complementary", { name: "Sherpa note" });
    expect(note).toHaveTextContent("Sherpa note");
    expect(note).toContainElement(screen.getByText("Ask before you explain."));
  });
});
