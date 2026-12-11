import { describe, expect, it } from "vitest";

import { summaryBlocks } from "@/lib/format";

describe("summaryBlocks", () => {
  it("turns Markdown bullets into points and keeps other lines as text", () => {
    const summary = "Main points:\n\n* **Albedo:** dark roofs absorb more.\n- Trees cool streets\n2. Measure at night";

    expect(summaryBlocks(summary)).toEqual([
      { kind: "text", text: "Main points:" },
      { kind: "point", text: "Albedo: dark roofs absorb more." },
      { kind: "point", text: "Trees cool streets" },
      { kind: "point", text: "Measure at night" },
    ]);
  });
});
