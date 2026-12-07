import { describe, expect, it } from "vitest";

import { applyTemplate } from "./template-logic";

const pg = { id: "l1", name: "P&G" };
const t = { title: "[P&G] ", description: "- [ ] draft", labels: [pg] };

describe("applyTemplate", () => {
  it("fills an empty composer with the template", () => {
    expect(applyTemplate(t, { title: "", description: "", labelIds: [] })).toEqual({
      title: "[P&G] ",
      description: "- [ ] draft",
      labelIds: ["l1"],
    });
  });

  it("puts the template's title in front of a typed one, once", () => {
    expect(applyTemplate(t, { title: "email HR", description: "", labelIds: [] }).title).toBe("[P&G] email HR");
    expect(applyTemplate(t, { title: "[P&G] email HR", description: "", labelIds: [] }).title).toBe("[P&G] email HR");
  });

  it("adds the description after typed notes, and joins the labels", () => {
    const got = applyTemplate(t, { title: "x", description: "notes", labelIds: ["l2", "l1"] });
    expect(got.description).toBe("notes\n\n- [ ] draft");
    expect(got.labelIds).toEqual(["l2", "l1"]);
    expect(applyTemplate(t, { title: "x", description: got.description, labelIds: [] }).description).toBe(got.description);
  });
});
