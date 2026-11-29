/**
 * Fit level: a plain-language band for a job's lead score (0-100). Lower bound inclusive, so 75 is Best fit.
 * Display and filtering only; alerts still follow the Hot/Warm/Cold tier.
 */
export const FIT_LEVELS = ["BAD", "DECENT", "GOOD", "BEST_FIT"] as const;
export type FitLevel = (typeof FIT_LEVELS)[number];

export const FIT_LEVEL_RANGES: Record<FitLevel, { min: number; max: number; label: string }> = {
  BAD: { min: 0, max: 24, label: "Bad" },
  DECENT: { min: 25, max: 49, label: "Decent" },
  GOOD: { min: 50, max: 74, label: "Good" },
  BEST_FIT: { min: 75, max: 100, label: "Best fit" },
};

/** The level for a lead score; null when there is no valid score (e.g. the AI output was invalid). */
export function fitLevelOf(score: number | null | undefined): FitLevel | null {
  if (score === null || score === undefined || !Number.isFinite(score)) return null;
  if (score >= 75) return "BEST_FIT";
  if (score >= 50) return "GOOD";
  if (score >= 25) return "DECENT";
  return "BAD";
}
