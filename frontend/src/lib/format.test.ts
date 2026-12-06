import { describe, expect, it } from "vitest";

import { formatLength } from "@/lib/format";

describe("formatLength", () => {
  it("carries rounded minutes into the hour", () => {
    expect(formatLength(7170)).toBe("2 h 0 min");
    expect(formatLength(3725)).toBe("1 h 2 min");
  });

  it("uses seconds under a minute and minutes below an hour", () => {
    expect(formatLength(40)).toBe("40 s");
    expect(formatLength(1312)).toBe("22 min");
    expect(formatLength(null)).toBeNull();
  });
});
