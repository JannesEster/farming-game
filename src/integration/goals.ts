import { isSeasonStart } from "../sim/calendar";
import { CONFIG } from "../sim/config";
import { SELL_STOCK_CLASSES } from "../sim/cattleClasses";
import { quoteSale } from "../sim/economy";
import { formatNad } from "../sim/format";
import { finalizeYearAims, waterYearLine, yearAimLines } from "../sim/playerLoop";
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
  { id: "lateDry", label: "Keep condition at 55 or better through the dry" },
  { id: "saleBeforeMay", label: "Sell this year's weaners and culls to cover the year" },
  { id: "earlyDry", label: "Keep condition at 55 or better through the early dry" },
  { id: "seasonLick", label: "Choose the season lick when the season turns" },
];

export const MILESTONE_LABELS: Record<MilestoneId, string> = {
  restCamp: "Rest a camp after the herd has grazed it",
  sellBeforeDrought: "Sell stock before the dry pinch",
  keepWaterRunning: "Keep water checks on through the dry",
};

/** Plain meaning, shown on the year card next to the point cost. */
export const MILESTONE_MISSED_DETAIL: Record<MilestoneId, string> = {
  restCamp: "Leave a grazed camp empty until it has rested.",
  sellBeforeDrought: "Sell this year's weaners and culls. A sale is how the farm earns cash.",
  keepWaterRunning: "A water round in the dry was left undone. Send someone to the troughs.",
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

export function breedingFemalesNow(state: GameState): number {
  const composition = state.story?.composition;
  if (!composition) return 0;
  return (composition.cow ?? 0) + (composition.pregnant_heifer ?? 0);
}

export function createYearBaseline(state: GameState, farmYear: number): YearBaseline {
  return {
    year: farmYear,
    cashNad: state.cashNad,
    headCount: state.herd.headCount,
    herdCondition: state.herd.condition,
    herdValueNad: herdAuctionValueNad(state),
    breedingFemales: breedingFemalesNow(state),
  };
}

function openingHerdValue(state: GameState, baseline: YearBaseline): number {
  if (baseline.herdValueNad !== undefined && Number.isFinite(baseline.herdValueNad)) return baseline.herdValueNad;
  const now = herdAuctionValueNad(state);
  if (state.herd.headCount <= 0) return 0;
  return (now / state.herd.headCount) * baseline.headCount;
}

export function evaluateFirstYearGoals(state: GameState, _baseline: YearBaseline): GoalCheckResult[] {
  finalizeYearAims(state);
  return yearAimLines(state).map((aim) => ({
    id: aim.id,
    met: aim.met,
    label: aim.label,
    detail: aim.detail,
  }));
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
  breedingPoints: number;
};

/**
 * Points for selling breeding cows or pregnant heifers beyond the year's cull.
 * The cull inside the offtake is free. Cash from the extra sales does not buy the points back.
 */
export function breedingSalePoints(state: GameState, baseline: YearBaseline): number {
  const weight = CONFIG.score.breedingSaleWeight;
  if (weight <= 0) return 0;
  const story = state.story;
  const loop = story?.playerLoop;
  if (!story || !loop) return 0;
  const cowsSold = loop.cowsSold ?? 0;
  const pregnantSold = loop.pregnantHeifersSold ?? 0;
  const opening =
    baseline.breedingFemales ??
    story.composition.cow + story.composition.pregnant_heifer + cowsSold + pregnantSold;
  if (opening <= 0) return 0;
  const basis = story.composition.cow + cowsSold;
  const allowance =
    loop.cullTargetHead ?? Math.round(Math.max(basis, opening) * CONFIG.economy.offtakeCullShareOfCows);
  const excess = Math.max(0, cowsSold - allowance) + Math.max(0, pregnantSold);
  if (excess <= 0) return 0;
  const share = excess / opening;
  return Math.round(Math.min(weight, share * weight));
}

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
  // Ending condition, not the drop this year. A herd already near 0 used to lose
  // almost nothing, so the score rose while the farm got worse. A herd at or
  // above the opening condition pays nothing, which keeps a careful year at 100.
  const belowOpening = Math.max(0, CONFIG.herd.startingCondition - state.herd.condition);
  const conditionPoints = Math.round(
    Math.min(weights.conditionDropCap, belowOpening * weights.conditionDropWeight),
  );
  const herdValueDeltaNad = herdAuctionValueNad(state) - openingHerdValue(state, baseline);
  const wealthDeltaNad = state.cashNad - baseline.cashNad + herdValueDeltaNad;
  let cashPoints = 0;
  if (baseline.cashNad > 0 && wealthDeltaNad < 0) {
    const lost = -wealthDeltaNad / baseline.cashNad;
    cashPoints = Math.round(Math.min(weights.cashLossWeight, lost * weights.cashLossWeight));
  }
  const breedingPoints = breedingSalePoints(state, baseline);
  const score = Math.max(
    0,
    Math.min(100, weights.start - goalPoints - milestonePoints - conditionPoints - cashPoints - breedingPoints),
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
    breedingPoints,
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
    `${goalResults.filter((g) => g.met).length}/${goalResults.length} season aims met`,
    waterYearLine(state),
  ];
  if (scored.conditionPoints > 0) {
    summaryLines.push(`Condition ${Math.round(state.herd.condition)}. Cost ${scored.conditionPoints} points.`);
  }
  if (scored.breedingPoints > 0) {
    summaryLines.push(
      `Breeding stock sold beyond this year's cull. Cost ${scored.breedingPoints} points.`,
    );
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
  const loop = state.story?.playerLoop;
  next.keepWaterRunning = Boolean(loop && loop.waterRoundsDone > 0 && loop.waterRoundsMissedDry === 0);
  return next;
}
