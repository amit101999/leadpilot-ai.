import { cn } from "@/lib/ui/cn";
import { FIT_LEVEL_RANGES, FIT_LEVELS, fitLevelOf, type FitLevel } from "@/modules/qualification/fit-level";

const LEVEL_TEXT: Record<FitLevel, string> = {
  BAD: "text-danger",
  DECENT: "text-warning",
  GOOD: "text-info",
  BEST_FIT: "text-success",
};
const LEVEL_FILL: Record<FitLevel, string> = {
  BAD: "bg-danger",
  DECENT: "bg-warning",
  GOOD: "bg-info",
  BEST_FIT: "bg-success",
};

/**
 * The lead score with its fit level: the number, a 4-segment band filled up to the level, and the level's name
 * (so colour is never the only signal). "lg" is for the job page header.
 */
export function ScoreMeter({
  score,
  size = "md",
  className,
}: {
  score: number | null | undefined;
  size?: "md" | "lg";
  className?: string;
}) {
  const level = fitLevelOf(score);
  if (level === null) {
    return (
      <span className={cn("text-muted", className)} title="Not scored">
        –
      </span>
    );
  }
  const reached = FIT_LEVELS.indexOf(level);
  const { label } = FIT_LEVEL_RANGES[level];
  return (
    <span
      className={cn("inline-flex flex-col items-end gap-1", className)}
      aria-label={`Lead score ${score} of 100, ${label}`}
      role="img"
    >
      <span className="flex items-baseline gap-1.5">
        <span
          className={cn("font-semibold text-ink", size === "lg" ? "text-[28px] leading-none" : "text-base")}
        >
          {score}
        </span>
        <span className={cn("text-xs font-medium", LEVEL_TEXT[level])}>{label}</span>
      </span>
      <span aria-hidden className={cn("flex gap-0.5", size === "lg" ? "w-28" : "w-20")}>
        {FIT_LEVELS.map((step, i) => (
          <span
            key={step}
            className={cn("h-1 flex-1 rounded-full", i <= reached ? LEVEL_FILL[level] : "bg-line")}
          />
        ))}
      </span>
    </span>
  );
}
