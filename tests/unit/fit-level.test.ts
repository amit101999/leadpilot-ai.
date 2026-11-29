import { describe, expect, it } from "vitest";
import { FIT_LEVEL_RANGES, FIT_LEVELS, fitLevelOf } from "@/modules/qualification/fit-level";

describe("fitLevelOf", () => {
  it.each([
    [0, "BAD"],
    [24, "BAD"],
    [25, "DECENT"],
    [49, "DECENT"],
    [50, "GOOD"],
    [74, "GOOD"],
    [75, "BEST_FIT"],
    [100, "BEST_FIT"],
  ])("score %i is %s (lower bound inclusive)", (score, level) => {
    expect(fitLevelOf(score)).toBe(level);
  });

  it("has no level without a valid score", () => {
    expect(fitLevelOf(null)).toBeNull();
    expect(fitLevelOf(undefined)).toBeNull();
    expect(fitLevelOf(Number.NaN)).toBeNull();
  });

  it("covers 0-100 with ranges that agree with fitLevelOf", () => {
    for (let score = 0; score <= 100; score++) {
      const level = fitLevelOf(score)!;
      expect(score).toBeGreaterThanOrEqual(FIT_LEVEL_RANGES[level].min);
      expect(score).toBeLessThanOrEqual(FIT_LEVEL_RANGES[level].max);
    }
    expect(FIT_LEVELS.map((l) => FIT_LEVEL_RANGES[l].label)).toEqual(["Bad", "Decent", "Good", "Best fit"]);
  });
});
