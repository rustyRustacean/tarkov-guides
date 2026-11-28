import { describe, expect, it } from "vitest";

import { preparePresetForPublishing } from "./publish-check";

const ID = "abcdefghjk";

describe("preparePresetForPublishing", () => {
  const valid = {
    id: "local-1",
    name: "  DMR specialist ",
    description: "Marksman rifles only",
    rules: [{ id: "r1", kind: "ban", target: { type: "category", id: "body-armor" } }],
  };

  it("cleans the preset and gives it the public id", () => {
    const result = preparePresetForPublishing(valid, ID);
    expect(result).toEqual({ ok: true, preset: { ...valid, id: ID, name: "DMR specialist" } });
  });

  it("accepts a preset whose local id parsePreset wouldn't, since the public id replaces it", () => {
    const result = preparePresetForPublishing({ ...valid, id: "not a valid id!".repeat(5) }, ID);
    expect(result).toMatchObject({ ok: true, preset: { id: ID } });
  });

  it("drops sourcePublicId, so a republished copy doesn't point at its original", () => {
    const result = preparePresetForPublishing({ ...valid, sourcePublicId: "kkkkkkkkkk" }, ID);
    expect(result.ok && result.preset).not.toHaveProperty("sourcePublicId");
  });

  it("rejects a preset with no name, and one with no rules", () => {
    expect(preparePresetForPublishing({ ...valid, name: " " }, ID)).toMatchObject({
      ok: false,
      rejection: { status: 400, error: "invalid-preset" },
    });
    expect(preparePresetForPublishing({ ...valid, rules: [] }, ID)).toMatchObject({
      ok: false,
      rejection: { status: 400, error: "no-rules" },
    });
  });

  it("rejects filtered text with 422, naming the field", () => {
    expect(preparePresetForPublishing({ ...valid, description: "sh1t rifles" }, ID)).toMatchObject({
      ok: false,
      rejection: { status: 422, error: "blocked-text", field: "description" },
    });
  });

  it("names the rule whose note is filtered", () => {
    const rules = [{ ...valid.rules[0], note: "no f u c k i n g stims" }];
    expect(preparePresetForPublishing({ ...valid, rules }, ID)).toMatchObject({
      ok: false,
      rejection: { field: "note", ruleId: "r1" },
    });
  });
});
