import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { calendarVersion, nextBuildNumber } = require("../scripts/bump-build-version.cjs") as {
  calendarVersion(date: Date): string;
  nextBuildNumber(value: string | number | undefined): string;
};

describe("calendar versioning", () => {
  it("uses the Europe/Helsinki calendar date", () => {
    expect(calendarVersion(new Date("2026-12-02T22:30:00.000Z"))).toBe("2026.12.3");
  });

  it("increments the build number monotonically", () => {
    expect(nextBuildNumber(undefined)).toBe("1");
    expect(nextBuildNumber("41")).toBe("42");
  });

  it("rejects invalid build numbers", () => {
    expect(() => nextBuildNumber("not-a-number")).toThrow("Ogiltigt byggnummer");
  });
});
