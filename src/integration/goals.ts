import { isSeasonStart } from "../sim/calendar";
import { CONFIG } from "../sim/config";
import { formatNad } from "../sim/format";
import { yearMoney } from "../sim/seasonCycle";
import type { GameState } from "../sim/types";
import type {
  FarmRating,
  FirstYearGoalId,
  GoalCheckResult,
  MilestoneId,
  YearBaseline,
  YearEndReport,
} from "./types";

export const FIRST_YEAR_GOALS: { id: FirstYearGoalId; label: string }[] = [
  { id: "herdCondition", label: "Keep herd condition at 55 or better" },
  { id: "cashOrHead", label: "End the year with more cash or more cattle than you started" },
];

export const MILESTONE_LABELS: Record<MilestoneId, string> = {
  restCamp: "Rest a camp after the herd has grazed it",
  sellBeforeDrought: "Sell stock before the dry pinch",
  keepWaterRunning: "Set water checks on the work grid",
};

export function createYearBaseline(state: GameState, farmYear: number): YearBaseline {
  return {
    year: farmYear,
    cashNad: state.cashNad,
    headCount: state.herd.headCount,
    herdCondition: state.herd.condition,
  };
}

export function evaluateFirstYearGoals(state: GameState, baseline: YearBaseline): GoalCheckResult[] {
  const conditionMet = state.herd.condition >= CONFIG.story.breedingResumeCondition;
  const cashMet = state.cashNad > baseline.cashNad;
  const headMet = state.herd.headCount > baseline.headCount;
  return [
    {
      id: "herdCondition",
      met: conditionMet,
      label: FIRST_YEAR_GOALS[0].label,
      detail: conditionMet
        ? `Condition ${state.herd.condition.toFixed(1)} held up.`
        : `Condition fell to ${state.herd.condition.toFixed(1)}.`,
    },
    {
      id: "cashOrHead",
      met: cashMet || headMet,
      label: FIRST_YEAR_GOALS[1].label,
      detail: cashMet
        ? `Cash up ${formatNad(state.cashNad - baseline.cashNad)}.`
        : headMet
          ? `Herd grew by ${state.herd.headCount - baseline.headCount} head.`
          : `Cash and head count both slipped.`,
    },
  ];
}

export function scoreFarm(
  state: GameState,
  goalResults: GoalCheckResult[],
  milestones: Record<MilestoneId, boolean>,
  baseline: YearBaseline,
): { score: number; rating: FarmRating } {
  const weights = CONFIG.score;
  let score = weights.start;
  for (const goal of goalResults) {
    if (!goal.met) score -= weights.missedGoalPenalty;
  }
  for (const met of Object.values(milestones)) {
    if (!met) score -= weights.unpaidMilestonePenalty;
  }
  const conditionDrop = Math.max(0, baseline.herdCondition - state.herd.condition);
  score -= Math.min(weights.conditionDropCap, conditionDrop * weights.conditionDropWeight);
  if (baseline.cashNad > 0 && state.cashNad < baseline.cashNad) {
    const lost = (baseline.cashNad - state.cashNad) / baseline.cashNad;
    score -= Math.min(weights.cashLossWeight, lost * weights.cashLossWeight);
  }
  score = Math.max(0, Math.min(100, Math.round(score)));
  const rating: FarmRating = score >= 75 ? "Thriving" : score >= 50 ? "Steady" : "Struggling";
  return { score, rating };
}

export function rainOnYearCard(state: GameState): number {
  if (isSeasonStart(state.date) && state.closedSeasonRainMm !== undefined) return state.closedSeasonRainMm;
  return state.seasonRainMm;
}

export function buildYearEndReport(
  state: GameState,
  farmYear: number,
  baseline: YearBaseline,
  milestones: Record<MilestoneId, boolean>,
  flags: { bankrupt: boolean; herdLost: boolean },
): YearEndReport {
  const goalResults = evaluateFirstYearGoals(state, baseline);
  const { score, rating } = scoreFarm(state, goalResults, milestones, baseline);
  const cashDelta = state.cashNad - baseline.cashNad;
  const headDelta = state.herd.headCount - baseline.headCount;
  const conditionDelta = state.herd.condition - baseline.herdCondition;
  const seasonLabel = `Year ${farmYear} (${CONFIG.calendar.seasonStartMonth === 7 ? "Jul to Jun" : "season"})`;
  const books = yearMoney(state);
  const summaryLines = [
    `Cash ${formatNad(cashDelta)}`,
    `Herd ${headDelta >= 0 ? "+" : ""}${headDelta} head, condition ${conditionDelta >= 0 ? "+" : ""}${conditionDelta.toFixed(1)}`,
    `Rain this year ${Math.round(rainOnYearCard(state))} mm`,
    `Income ${formatNad(books.incomeNad)}. Spend ${formatNad(books.expenseNad)}. Net ${formatNad(books.netNad)}.`,
    `${goalResults.filter((g) => g.met).length}/${goalResults.length} first-year goals met`,
  ];
  return {
    farmYear,
    seasonLabel,
    rating,
    score,
    goalResults,
    milestoneResults: (Object.keys(milestones) as MilestoneId[]).map((id) => ({
      id,
      met: milestones[id],
      label: MILESTONE_LABELS[id],
    })),
    cashDeltaNad: cashDelta,
    headDelta,
    conditionDelta,
    bankrupt: flags.bankrupt,
    herdLost: flags.herdLost,
    summaryLines,
  };
}

/** Tutorial / sim hooks set milestones when player actions match real practice. */
export function detectMilestones(
  state: GameState,
  prev: Record<MilestoneId, boolean>,
): Record<MilestoneId, boolean> {
  const next = { ...prev };
  for (const camp of state.camps) {
    if (
      camp.playerGrazed &&
      camp.id !== state.herd.campId &&
      camp.restDays >= CONFIG.pasture.fullRestDays
    ) {
      next.restCamp = true;
    }
  }
  if (state.cashNad < CONFIG.economy.startingCashNad * 0.95 && state.herd.headCount < CONFIG.herd.headCount) {
    next.sellBeforeDrought = true;
  }
  if (state.story?.playerWaterChecks) next.keepWaterRunning = true;
  return next;
}
