import { isRainyMonth, isSeasonStart } from "../sim/calendar";
import { CONFIG } from "../sim/config";
import { SELL_STOCK_CLASSES } from "../sim/cattleClasses";
import { quoteSale } from "../sim/economy";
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
  keepWaterRunning: "Keep water checks on through the dry",
};

/** Plain meaning, shown on the year card next to the point cost. */
export const MILESTONE_MISSED_DETAIL: Record<MilestoneId, string> = {
  restCamp: "Leave a grazed camp empty until it has rested.",
  sellBeforeDrought: "Sell before May. A sale is how the farm earns cash.",
  keepWaterRunning: "Check water was Off in a dry month. It starts above Off. Leave it there.",
};

/**
 * Auction value of the herd at full price.
 * Condition is held at 70 so a thin herd is not punished twice: condition has its own points.
 * Prices are the sale quotes already in the economy.
 */
export function herdAuctionValueNad(state: GameState): number {
  const story = state.story;
  if (!story) return 0;
  let total = 0;
  for (const stockClass of SELL_STOCK_CLASSES) {
    const count = story.composition[stockClass] ?? 0;
    if (count <= 0) continue;
    const probe: GameState = {
      ...state,
      herd: { ...state.herd, condition: 70 },
      story: { ...story, composition: { ...story.composition } },
    };
    const quote = quoteSale(probe, stockClass, 1, "auction");
    if ("totalNad" in quote) total += quote.totalNad * count;
  }
  return total;
}

export function createYearBaseline(state: GameState, farmYear: number): YearBaseline {
  return {
    year: farmYear,
    cashNad: state.cashNad,
    headCount: state.herd.headCount,
    herdCondition: state.herd.condition,
    herdValueNad: herdAuctionValueNad(state),
  };
}

function openingHerdValue(state: GameState, baseline: YearBaseline): number {
  if (baseline.herdValueNad !== undefined && Number.isFinite(baseline.herdValueNad)) return baseline.herdValueNad;
  const now = herdAuctionValueNad(state);
  if (state.herd.headCount <= 0) return 0;
  return (now / state.herd.headCount) * baseline.headCount;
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

export type ScoreParts = {
  score: number;
  rating: FarmRating;
  goalPoints: number;
  milestonePoints: number;
  conditionPoints: number;
  cashPoints: number;
  herdValueDeltaNad: number;
  wealthDeltaNad: number;
};

export function scoreFarm(
  state: GameState,
  goalResults: GoalCheckResult[],
  milestones: Record<MilestoneId, boolean>,
  baseline: YearBaseline,
): ScoreParts {
  const weights = CONFIG.score;
  let goalPoints = 0;
  for (const goal of goalResults) {
    if (!goal.met) goalPoints += weights.missedGoalPenalty;
  }
  let milestonePoints = 0;
  for (const met of Object.values(milestones)) {
    if (!met) milestonePoints += weights.unpaidMilestonePenalty;
  }
  const conditionDrop = Math.max(0, baseline.herdCondition - state.herd.condition);
  const conditionPoints = Math.round(Math.min(weights.conditionDropCap, conditionDrop * weights.conditionDropWeight));
  const herdValueDeltaNad = herdAuctionValueNad(state) - openingHerdValue(state, baseline);
  const wealthDeltaNad = state.cashNad - baseline.cashNad + herdValueDeltaNad;
  let cashPoints = 0;
  if (baseline.cashNad > 0 && wealthDeltaNad < 0) {
    const lost = -wealthDeltaNad / baseline.cashNad;
    cashPoints = Math.round(Math.min(weights.cashLossWeight, lost * weights.cashLossWeight));
  }
  const score = Math.max(
    0,
    Math.min(100, weights.start - goalPoints - milestonePoints - conditionPoints - cashPoints),
  );
  const rating: FarmRating = score >= 75 ? "Thriving" : score >= 50 ? "Steady" : "Struggling";
  return {
    score,
    rating,
    goalPoints,
    milestonePoints,
    conditionPoints,
    cashPoints,
    herdValueDeltaNad,
    wealthDeltaNad,
  };
}

export function milestoneNote(id: MilestoneId, met: boolean): { points: number; note: string } {
  const points = met ? 0 : CONFIG.score.unpaidMilestonePenalty;
  const note = met
    ? `Done. ${MILESTONE_LABELS[id]}. No points lost.`
    : `Missed. ${MILESTONE_LABELS[id]}. ${MILESTONE_MISSED_DETAIL[id]} Cost ${points} points.`;
  return { points, note };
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
  const scored = scoreFarm(state, goalResults, milestones, baseline);
  const cashDelta = state.cashNad - baseline.cashNad;
  const headDelta = state.herd.headCount - baseline.headCount;
  const conditionDelta = state.herd.condition - baseline.herdCondition;
  const seasonLabel = `Year ${farmYear} (${CONFIG.calendar.seasonStartMonth === 7 ? "Jul to Jun" : "season"})`;
  const books = yearMoney(state);
  const summaryLines = [
    `Cash ${formatNad(cashDelta)}`,
    `Herd sale value ${formatNad(scored.herdValueDeltaNad)}. Cash and cattle together ${formatNad(scored.wealthDeltaNad)}. Cost ${scored.cashPoints} points.`,
    `Herd ${headDelta >= 0 ? "+" : ""}${headDelta} head, condition ${conditionDelta >= 0 ? "+" : ""}${conditionDelta.toFixed(1)}`,
    `Rain this year ${Math.round(rainOnYearCard(state))} mm`,
    `Income ${formatNad(books.incomeNad)}. Spend ${formatNad(books.expenseNad)}. Net ${formatNad(books.netNad)}.`,
    `${goalResults.filter((g) => g.met).length}/${goalResults.length} first-year goals met`,
  ];
  if (scored.conditionPoints > 0) {
    summaryLines.push(`Condition fell. Cost ${scored.conditionPoints} points.`);
  }
  return {
    farmYear,
    seasonLabel,
    rating: scored.rating,
    score: scored.score,
    goalResults,
    milestoneResults: (Object.keys(milestones) as MilestoneId[]).map((id) => {
      const line = milestoneNote(id, milestones[id]);
      return {
        id,
        met: milestones[id],
        label: MILESTONE_LABELS[id],
        points: line.points,
        note: line.note,
      };
    }),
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
  if (state.story?.soldBeforeDryPinch) next.sellBeforeDrought = true;
  noteWaterOrder(state);
  next.keepWaterRunning = Boolean(state.story?.waterChecksDryOn) && !state.story?.waterChecksDryOff;
  return next;
}

/** Dry months use the work-grid standing order. Above Off means the checks ran. Off on any dry day misses the year. */
function noteWaterOrder(state: GameState): void {
  const story = state.story;
  if (!story || isRainyMonth(state.date.month)) return;
  const on = (story.workGrid?.check_water ?? 0) > 0;
  if (on) story.waterChecksDryOn = true;
  else story.waterChecksDryOff = true;
}
