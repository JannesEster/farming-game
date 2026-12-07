import { isRainyMonth } from "./calendar";
import { STOCK_CLASS_LABELS } from "./cattleClasses";
import { CONFIG, type GameConfig } from "./config";
import { monthlyOperatingCosts, quoteSale } from "./economy";
import { crewCoversWater, refreshDayJobs } from "./depth2";
import { waterInstallation } from "./waterVisit";
import { offtakeSentence, yearRunningBillNad, yearlyOfftake } from "./offtake";
import { formatNad } from "./format";
import { campDaysRemaining, dayScaleFor } from "./grazing";
import { grazingDaysLeft } from "./pasture";
import { applySeasonLick, seasonAppropriateLick } from "./levers";
import { yearMoney } from "./seasonCycle";
import { STEP2 } from "./step2Config";
import type { LickChoice, StockClass } from "./storyTypes";
import type { GameState } from "./types";

/**
 * One aim for each stretch of the July to June year.
 * late_dry: July to October, keep condition up through the dry.
 * rains: November to June, sell this year's weaners and culls.
 * early_dry: May and June, keep condition up after the rains.
 */
export type SeasonAimId = "late_dry" | "rains" | "early_dry";

export type WaterRoundStatus = "due" | "walking" | "done" | "idle";

export type SeasonAimRecord = {
  lowCondition: number;
  met: boolean | null;
  locked: boolean;
  salesNad: number;
  costTargetNad: number;
  /** Head the sale aim is asking for. Recomputed until the aim locks. */
  offtakeHead: number;
};

export type PlayerLoopState = {
  daysPlayed: number;
  waterSlot: number;
  waterStatus: WaterRoundStatus;
  waterProgress: number;
  waterDueMonth: number;
  waterFromX: number;
  waterFromY: number;
  waterToX: number;
  waterToY: number;
  /** Trough the ring marks. The walker stops a few metres short of it. */
  waterMarkX: number;
  waterMarkY: number;
  waterRoundsDone: number;
  waterRoundsMissed: number;
  waterRoundsMissedDry: number;
  waterJustFinished: boolean;
  /** The latest round was finished by the player, until the next one comes due. */
  waterLastDone: boolean;
  lickKey: string;
  lickStatus: "due" | "done";
  lickMatched: number;
  lickMissed: number;
  saleIncomeBeforeMayNad: number;
  /** Cows to cull this sale season. Null until the season asks. */
  cullTargetHead: number | null;
  cowsSold: number;
  /** Pregnant heifers sold this year. They are breeding stock, not the year's cull. */
  pregnantHeifersSold: number;
  /** Weaners, steers, surplus heifers and culls already sold this year. */
  offtakeSoldHead: number;
  warningShown: string | null;
  aims: Record<SeasonAimId, SeasonAimRecord>;
};

export type SuggestedSale = {
  stockClass: StockClass;
  count: number;
  label: string;
  totalNad: number;
};

export type PlayerPrompt =
  | { kind: "water"; phase: "due" | "walking" | "done"; title: string; body: string }
  | { kind: "lick"; title: string; body: string; recommended: LickChoice }
  | {
      kind: "warning";
      key: string;
      title: string;
      body: string;
      sale: SuggestedSale | null;
      moveCampId: number | null;
      moveName: string;
    };

export function conditionLine(config: GameConfig = CONFIG): number {
  return config.story.breedingResumeCondition;
}

/** The sale aim covers a full year of the bill, not only May and June. */
export function restOfYearBillNad(state: GameState, config: GameConfig = CONFIG): number {
  return yearRunningBillNad(state, config);
}

export function aimForMonth(month: number): SeasonAimId {
  if (month === 5 || month === 6) return "early_dry";
  if (month >= 11 || month <= 4) return "rains";
  return "late_dry";
}

export function aimTitle(id: SeasonAimId, config: GameConfig = CONFIG): string {
  const line = conditionLine(config);
  if (id === "rains") return "Sell this year's weaners and culls to cover the year.";
  if (id === "early_dry") return `Keep condition at ${line} or better through the early dry.`;
  return `Keep condition at ${line} or better through the dry.`;
}

function blankAim(condition: number, target: number): SeasonAimRecord {
  return {
    lowCondition: condition,
    met: null,
    locked: false,
    salesNad: 0,
    costTargetNad: target,
    offtakeHead: 0,
  };
}

export function createPlayerLoop(state: GameState, config: GameConfig = CONFIG): PlayerLoopState {
  const condition = state.herd.condition;
  const target = restOfYearBillNad(state, config);
  const aim = aimForMonth(state.date.month);
  return {
    daysPlayed: 0,
    waterSlot: 0,
    waterStatus: "due",
    waterProgress: 0,
    waterDueMonth: state.date.month,
    waterFromX: 0,
    waterFromY: 0,
    waterToX: 0,
    waterToY: 0,
    waterMarkX: 0,
    waterMarkY: 0,
    waterRoundsDone: 0,
    waterRoundsMissed: 0,
    waterRoundsMissedDry: 0,
    waterJustFinished: false,
    waterLastDone: false,
    lickKey: `${aim}`,
    lickStatus: "due",
    lickMatched: 0,
    lickMissed: 0,
    saleIncomeBeforeMayNad: 0,
    cullTargetHead: null,
    cowsSold: 0,
    pregnantHeifersSold: 0,
    offtakeSoldHead: 0,
    warningShown: null,
    aims: {
      late_dry: blankAim(condition, target),
      rains: blankAim(condition, target),
      early_dry: blankAim(condition, target),
    },
  };
}

export function ensurePlayerLoop(state: GameState, config: GameConfig = CONFIG): PlayerLoopState {
  const story = state.story;
  if (!story) {
    throw new Error("player loop needs a story");
  }
  if (!story.playerLoop) story.playerLoop = createPlayerLoop(state, config);
  const loop = story.playerLoop;
  if (loop.cullTargetHead === undefined) loop.cullTargetHead = null;
  if (loop.cowsSold === undefined) loop.cowsSold = 0;
  if (loop.pregnantHeifersSold === undefined) loop.pregnantHeifersSold = 0;
  if (loop.offtakeSoldHead === undefined) loop.offtakeSoldHead = 0;
  if (loop.waterMarkX === undefined) loop.waterMarkX = 0;
  if (loop.waterMarkY === undefined) loop.waterMarkY = 0;
  if (loop.aims.rains.offtakeHead === undefined) loop.aims.rains.offtakeHead = 0;
  return loop;
}

export function resetPlayerLoopForNewYear(state: GameState, config: GameConfig = CONFIG): void {
  if (!state.story) return;
  state.story.playerLoop = createPlayerLoop(state, config);
}

function herdCamp(state: GameState) {
  return state.camps.find((camp) => camp.id === state.herd.campId) ?? null;
}

function waterTarget(state: GameState): { x: number; y: number } {
  const camp = herdCamp(state);
  const point = state.farmWaterPoints?.find((water) => camp && water.servedCampIds.includes(camp.id));
  if (point) return { ...waterInstallation(point, state.camps).trough };
  if (camp) {
    const trough = state.features.find(
      (feature) => feature.kind === "trough" && camp.tiles.some((tile) => tile.x === feature.x && tile.y === feature.y),
    );
    if (trough) return { x: trough.x, y: trough.y };
    return { ...camp.anchor };
  }
  return { x: state.width / 2, y: state.height / 2 };
}

function walkerStart(state: GameState): { x: number; y: number } {
  const farmer = state.story?.farmerPresence;
  if (farmer) return { x: farmer.tileX, y: farmer.tileY };
  const house = state.features.find((feature) => feature.kind === "house");
  if (house) return { x: house.x, y: house.y };
  return { x: state.width / 2, y: state.height / 2 };
}

function placeWalker(state: GameState, x: number, y: number, label: string, walking: boolean): void {
  const story = state.story;
  if (!story) return;
  if (!story.farmerPresence) {
    story.farmerPresence = {
      tileX: x,
      tileY: y,
      targetTileX: x,
      targetTileY: y,
      activeJob: "check_water",
      activityLabel: label,
      walkProgress: walking ? 0.4 : 1,
      atHome: false,
    };
    return;
  }
  const farmer = story.farmerPresence;
  farmer.tileX = x;
  farmer.tileY = y;
  farmer.targetTileX = x;
  farmer.targetTileY = y;
  farmer.activeJob = "check_water";
  farmer.activityLabel = label;
  farmer.walkProgress = walking ? 0.4 : 1;
  farmer.atHome = false;
  farmer.onHerdingDuty = false;
}

function noteDailyGoal(state: GameState): void {
  const play = state.story?.dailyPlay;
  const loop = state.story?.playerLoop;
  if (!play || !loop) return;
  if (loop.waterStatus === "due" || loop.waterStatus === "walking") {
    play.goalText = "Water round: send someone to check the troughs.";
    play.goalTarget = "water_check";
    play.goalMet = false;
    play.goalProgress = 0;
    return;
  }
  if (loop.waterLastDone || loop.waterStatus === "done" || loop.waterJustFinished) {
    play.goalText = "Water round done.";
    play.goalTarget = "water_check";
    play.goalMet = true;
    play.goalProgress = 1;
    return;
  }
  play.goalText = seasonAimLine(state);
  play.goalTarget = "season_aim";
  play.goalMet = false;
}

function waterMissPenalty(month: number, config: GameConfig): number {
  return isRainyMonth(month, config)
    ? config.play.missedWaterRoundCondition
    : config.play.missedWaterRoundConditionDry;
}

function failWaterRound(state: GameState, config: GameConfig): void {
  const loop = ensurePlayerLoop(state, config);
  const loss = waterMissPenalty(loop.waterDueMonth, config);
  loop.waterRoundsMissed += 1;
  if (!isRainyMonth(loop.waterDueMonth, config)) loop.waterRoundsMissedDry += 1;
  state.herd.condition = Math.max(config.herd.conditionMin, state.herd.condition - loss);
  loop.waterStatus = "idle";
  loop.waterProgress = 0;
  loop.waterJustFinished = false;
  loop.waterLastDone = false;
  if (state.story) {
    state.story.lastDailyNote = `Troughs were not checked. Condition fell by ${loss}.`;
  }
}

/** A hired farmhand walks the round. The wage is already on the monthly bill. */
export function settleHiredWaterRound(state: GameState): boolean {
  const story = state.story;
  if (!story?.farmhand.hired) return false;
  const loop = ensurePlayerLoop(state);
  if (loop.waterStatus !== "due" && loop.waterStatus !== "walking") return false;
  loop.waterRoundsDone += 1;
  loop.waterStatus = "idle";
  loop.waterProgress = 1;
  loop.waterJustFinished = false;
  loop.waterLastDone = true;
  story.lastDailyNote = "Farmhand checked the troughs.";
  noteDailyGoal(state);
  return true;
}

function openWaterRound(state: GameState, slot: number): void {
  const loop = ensurePlayerLoop(state);
  loop.waterSlot = slot;
  loop.waterStatus = "due";
  loop.waterProgress = 0;
  loop.waterJustFinished = false;
  loop.waterLastDone = false;
  loop.waterDueMonth = state.date.month;
}

/** Match the lick control to the season the player is looking at this morning. */
export function syncSeasonLick(state: GameState): void {
  const loop = ensurePlayerLoop(state);
  const key = aimForMonth(state.date.month);
  if (loop.lickKey === key) return;
  if (loop.lickStatus === "due") loop.lickMissed += 1;
  loop.lickKey = key;
  loop.lickStatus = "due";
  applySeasonLick(state);
}

function lockAim(record: SeasonAimRecord, met: boolean): void {
  record.locked = true;
  record.met = met;
}

export function tickPlayerLoop(state: GameState, config: GameConfig = CONFIG): void {
  if (!state.story) return;
  const loop = ensurePlayerLoop(state, config);
  const month = state.date.month;
  const aim = aimForMonth(month);
  const line = conditionLine(config);
  const record = loop.aims[aim];
  if ((aim === "late_dry" || aim === "early_dry") && !record.locked) {
    record.lowCondition = Math.min(record.lowCondition, state.herd.condition);
  }
  if (!loop.aims.rains.locked) {
    const income = yearMoney(state).incomeNad;
    const offer = yearlyOfftake(state, config);
    loop.saleIncomeBeforeMayNad = income;
    loop.aims.rains.salesNad = income;
    const asked = offer.head + loop.offtakeSoldHead;
    if (asked > loop.aims.rains.offtakeHead) loop.aims.rains.offtakeHead = asked;
    loop.aims.rains.costTargetNad = yearRunningBillNad(state, config);
  }
  if (aim !== "late_dry" && !loop.aims.late_dry.locked) {
    lockAim(loop.aims.late_dry, loop.aims.late_dry.lowCondition >= line);
  }
  if (month === 7 && loop.daysPlayed > 20 && !loop.aims.rains.locked) {
    lockAim(loop.aims.rains, Math.round(loop.aims.rains.salesNad) >= Math.round(loop.aims.rains.costTargetNad));
  }
  syncSeasonLick(state);
  refreshDayJobs(state, config);
  if ((loop.waterStatus === "due" || loop.waterStatus === "walking") && crewCoversWater(state, config)) {
    settleHiredWaterRound(state);
  }
  loop.daysPlayed += 1;
  const interval = Math.max(1, config.play.waterRoundIntervalDays);
  const slot = Math.floor(loop.daysPlayed / interval);
  if (slot !== loop.waterSlot) {
    if (loop.waterStatus === "due" || loop.waterStatus === "walking") failWaterRound(state, config);
    openWaterRound(state, slot);
  }
  if ((loop.waterStatus === "due" || loop.waterStatus === "walking") && crewCoversWater(state, config)) {
    settleHiredWaterRound(state);
  }
  const outlook = failureOutlook(state, config);
  if (!outlook.warningKey && loop.warningShown) loop.warningShown = null;
  noteDailyGoal(state);
}

export function finalizeYearAims(state: GameState, config: GameConfig = CONFIG): void {
  if (!state.story) return;
  const loop = ensurePlayerLoop(state, config);
  const line = conditionLine(config);
  if (!loop.aims.rains.locked) {
    loop.aims.rains.salesNad = loop.saleIncomeBeforeMayNad;
    if (loop.aims.rains.costTargetNad <= 0) loop.aims.rains.costTargetNad = restOfYearBillNad(state, config);
  }
  if (!loop.aims.late_dry.locked) {
    lockAim(loop.aims.late_dry, loop.aims.late_dry.lowCondition >= line);
  }
  if (!loop.aims.rains.locked) {
    lockAim(loop.aims.rains, Math.round(loop.aims.rains.salesNad) >= Math.round(loop.aims.rains.costTargetNad));
  }
  if (!loop.aims.early_dry.locked) {
    lockAim(loop.aims.early_dry, loop.aims.early_dry.lowCondition >= line);
  }
}

/** Start a few map units from the trough so the check fits in one camera view. */
export function waterApproachFrom(
  from: { x: number; y: number },
  to: { x: number; y: number },
  tiles: number,
): { x: number; y: number } {
  const span = Math.max(1, tiles);
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  const len = Math.hypot(dx, dy);
  if (len <= span) {
    if (len < 0.75) return { x: to.x + span, y: to.y };
    return { x: from.x, y: from.y };
  }
  return { x: to.x + (dx / len) * span, y: to.y + (dy / len) * span };
}

export function startWaterRound(state: GameState, config: GameConfig = CONFIG): { ok: boolean; message: string } {
  const loop = state.story ? ensurePlayerLoop(state) : null;
  if (!loop || loop.waterStatus !== "due") return { ok: false, message: "No water round is waiting." };
  const to = waterTarget(state);
  const from = waterApproachFrom(walkerStart(state), to, config.play.waterApproachTiles);
  const stand = waterApproachFrom(from, to, 4);
  loop.waterFromX = from.x;
  loop.waterFromY = from.y;
  loop.waterToX = stand.x;
  loop.waterToY = stand.y;
  loop.waterMarkX = to.x;
  loop.waterMarkY = to.y;
  loop.waterProgress = 0;
  loop.waterStatus = "walking";
  loop.waterJustFinished = false;
  placeWalker(state, from.x, from.y, "Checking the trough", true);
  return { ok: true, message: "Checking the trough." };
}

export function pumpWaterRound(state: GameState, deltaMs: number, config: GameConfig = CONFIG): void {
  const loop = state.story?.playerLoop;
  if (!loop || loop.waterStatus !== "walking") return;
  const span = Math.max(1, config.play.waterRoundWalkMs);
  loop.waterProgress = Math.min(1, loop.waterProgress + Math.max(0, deltaMs) / span);
  const t = loop.waterProgress;
  const x = loop.waterFromX + (loop.waterToX - loop.waterFromX) * t;
  const y = loop.waterFromY + (loop.waterToY - loop.waterFromY) * t;
  if (t >= 1) {
    loop.waterStatus = "done";
    loop.waterRoundsDone += 1;
    loop.waterJustFinished = true;
    loop.waterLastDone = true;
    placeWalker(state, loop.waterToX, loop.waterToY, "Trough checked. Done.", false);
    noteDailyGoal(state);
    return;
  }
  placeWalker(state, x, y, "Checking the trough", true);
}

export function declineWaterRound(state: GameState, config: GameConfig = CONFIG): string {
  const loop = state.story ? ensurePlayerLoop(state, config) : null;
  if (!loop || (loop.waterStatus !== "due" && loop.waterStatus !== "walking")) {
    return "No water round is waiting.";
  }
  failWaterRound(state, config);
  noteDailyGoal(state);
  return state.story?.lastDailyNote ?? "Water round missed.";
}

export function acknowledgeWaterRound(state: GameState): void {
  const loop = state.story?.playerLoop;
  if (!loop) return;
  loop.waterJustFinished = false;
  if (loop.waterStatus === "done") loop.waterStatus = "idle";
  noteDailyGoal(state);
}

export function chooseSeasonLick(state: GameState, lick: LickChoice): string {
  const loop = state.story ? ensurePlayerLoop(state) : null;
  if (!loop || loop.lickStatus !== "due") return "No lick choice is waiting.";
  const story = state.story;
  if (!story?.costLevers) return "No lick choice is waiting.";
  story.costLevers.lick = lick;
  const wanted = seasonAppropriateLick(state.date.month);
  const summerWanted = wanted.startsWith("summer");
  const summerPicked = lick.startsWith("summer");
  const matched = summerWanted ? summerPicked : lick === "winter_protein_urea";
  loop.lickStatus = "done";
  if (matched) {
    loop.lickMatched += 1;
    return "Lick set for this season.";
  }
  loop.lickMissed += 1;
  return "Lick changed. It does not match this season.";
}

export function recommendedLick(state: GameState): LickChoice {
  return seasonAppropriateLick(state.date.month);
}

function grassDays(state: GameState, config: GameConfig): { days: number; name: string } | null {
  const camp = herdCamp(state);
  if (!camp) return null;
  const days = grazingDaysLeft(camp, state.herd, config, dayScaleFor(state));
  return { days, name: camp.name };
}

export function monthsOfCash(state: GameState, config: GameConfig = CONFIG): { months: number; bill: number } {
  const bill = monthlyOperatingCosts(state, config).total;
  if (bill <= 0) return { months: 99, bill: 0 };
  return { months: state.cashNad / bill, bill };
}

export type FailureOutlook = {
  months: number;
  bill: number;
  grassDays: number | null;
  grassName: string;
  cashWarn: boolean;
  cashUrgent: boolean;
  grassWarn: boolean;
  conditionWarn: boolean;
  warningKey: string | null;
  line: string;
};

export function failureOutlook(state: GameState, config: GameConfig = CONFIG): FailureOutlook {
  const cash = monthsOfCash(state, config);
  const grass = grassDays(state, config);
  const cashUrgent = cash.months <= config.play.cashWarnUrgentMonths;
  const cashWarn = cash.months <= config.play.cashWarnMonths;
  const grassWarn = grass !== null && grass.days <= config.play.grassWarnDays;
  const conditionWarn = state.herd.condition <= config.play.conditionWarn;
  let warningKey: string | null = null;
  if (cashUrgent) warningKey = "cash-urgent";
  else if (cashWarn) warningKey = "cash-watch";
  else if (conditionWarn) warningKey = "condition";
  else if (grassWarn && grass) warningKey = `grass-${state.herd.campId}`;
  const bits: string[] = [];
  if (cashWarn) {
    const shown = Math.max(0, Math.floor(cash.months));
    bits.push(`Cash covers ${shown} ${shown === 1 ? "month" : "months"} at ${formatNad(cash.bill)} a month.`);
  }
  if (grass && state.herd.headCount > 0 && Number.isFinite(grass.days)) {
    bits.push(`Grass in ${grass.name}: about ${Math.max(0, Math.round(grass.days))} days.`);
  }
  if (conditionWarn) bits.push(`Condition is ${Math.round(state.herd.condition)}.`);
  return {
    months: cash.months,
    bill: cash.bill,
    grassDays: grass?.days ?? null,
    grassName: grass?.name ?? "",
    cashWarn,
    cashUrgent,
    grassWarn,
    conditionWarn,
    warningKey,
    line: bits.join(" "),
  };
}

export function dismissWarning(state: GameState, key: string): void {
  const loop = state.story ? ensurePlayerLoop(state) : null;
  if (!loop) return;
  loop.warningShown = key;
}

export function bestGrassCampId(state: GameState, config: GameConfig = CONFIG): number | null {
  const scale = dayScaleFor(state);
  let bestId: number | null = null;
  let bestDays = -1;
  for (const camp of state.camps) {
    if (camp.id < 0) continue;
    const days = campDaysRemaining(
      { ...state.herd, daysInCamp: camp.id === state.herd.campId ? state.herd.daysInCamp : 0 },
      camp,
      state.date,
      config,
      scale,
    );
    if (days > bestDays) {
      bestDays = days;
      bestId = camp.id;
    }
  }
  return bestId;
}

export function suggestSale(state: GameState, config: GameConfig = CONFIG): SuggestedSale | null {
  const offer = yearlyOfftake(state, config);
  for (const line of offer.lines) {
    const quote = quoteSale(state, line.stockClass, line.count, "auction", config);
    if (!("totalNad" in quote) || line.count <= 0) continue;
    return {
      stockClass: line.stockClass,
      count: line.count,
      label: STOCK_CLASS_LABELS[line.stockClass].toLowerCase(),
      totalNad: quote.totalNad,
    };
  }
  return null;
}

/** Cut the levers the monthly bill already uses: farmhand, bakkie runs, lick, pump. */
export function cutMonthlyBill(state: GameState): string {
  const story = state.story;
  if (!story?.costLevers) return "Nothing to cut.";
  const notes: string[] = [];
  if (story.farmhand.hired || (story.crew?.length ?? 0) > 0) {
    story.crew = [];
    story.farmhand.hired = false;
    story.farmhand.job = null;
    if (story.farmhandPresence) story.farmhandPresence.activityLabel = "Let go";
    notes.push("Farmhands let go.");
  }
  if (story.costLevers.bakkieRunsPerMonth > STEP2.bakkieRunsMin) {
    story.costLevers.bakkieRunsPerMonth = STEP2.bakkieRunsMin;
    notes.push("Bakkie runs cut to the low end.");
  }
  if (story.costLevers.pump === "diesel") {
    story.costLevers.pump = "windmill";
    notes.push("Pump switched off diesel and onto the windmill.");
  }
  if (story.costLevers.lick === "summer_phosphate_p12") {
    story.costLevers.lick = "summer_phosphate_p6";
    notes.push("Lick switched to the cheaper summer phosphate.");
  }
  if (notes.length === 0) return "The bill is already on the cheap settings.";
  return notes.join(" ");
}

/**
 * Sales counted toward the year's offtake.
 * A cheque paid today is included before the next dawn.
 */
export function bookedSalesNad(state: GameState): number {
  const loop = state.story?.playerLoop;
  if (loop?.aims.rains.locked) return loop.aims.rains.salesNad;
  return Math.max(loop?.saleIncomeBeforeMayNad ?? 0, yearMoney(state).incomeNad);
}

export function seasonAimLine(state: GameState, config: GameConfig = CONFIG): string {
  if (!state.story) return "";
  const loop = ensurePlayerLoop(state, config);
  const id = aimForMonth(state.date.month);
  const line = conditionLine(config);
  const record = loop.aims[id];
  let aim: string;
  const month = state.date.month;
  const saleMonths = month === 5 || month === 6 || month >= 11 || month <= 4;
  if (saleMonths) {
    const sales = Math.round(bookedSalesNad(state));
    const target = Math.round(loop.aims.rains.costTargetNad || yearRunningBillNad(state, config));
    const head = Math.max(0, Math.round(loop.aims.rains.offtakeHead || yearlyOfftake(state, config).head));
    const mark = loop.aims.rains.locked ? (loop.aims.rains.met ? "Aim met." : "Aim missed.") : "Aim:";
    aim = `${mark} ${offtakeSentence(head)} Sold ${formatNad(sales)} of ${formatNad(target)}.`;
  } else {
    const now = Math.round(state.herd.condition);
    const low = Math.round(record.lowCondition);
    const where = id === "early_dry" ? "through the early dry" : "through the dry";
    if (record.locked && record.met === false) {
      aim = `Aim missed: condition fell to ${low}. The line ${where} is ${line}.`;
    } else if (record.locked && record.met) {
      aim = `Aim met: condition stayed at ${low} or better ${where}. The line is ${line}.`;
    } else {
      aim = `Aim: Keep condition at ${line} or better ${where}. Now ${now}.`;
    }
  }
  const outlook = failureOutlook(state, config);
  const warn = outlook.warningKey ? outlook.line : "";
  const water =
    loop.waterJustFinished || loop.waterStatus === "done" ? "Water round: done." : "";
  return [aim, water, warn].filter(Boolean).join(" ");
}

export function activePrompt(state: GameState, config: GameConfig = CONFIG): PlayerPrompt | null {
  if (!state.story) return null;
  const loop = ensurePlayerLoop(state, config);
  const outlook = failureOutlook(state, config);
  if (outlook.warningKey && loop.warningShown !== outlook.warningKey) {
    const sale = suggestSale(state, config);
    const moveId = bestGrassCampId(state, config);
    const move = state.camps.find((camp) => camp.id === moveId);
    return {
      kind: "warning",
      key: outlook.warningKey,
      title: outlook.cashUrgent ? "Cash is running out" : "Trouble ahead",
      body: `${outlook.line} ${offtakeSentence(loop.aims.rains.offtakeHead || yearlyOfftake(state, config).head)} Cut the monthly bill or move the herd before this becomes final.`,
      sale,
      moveCampId: move && move.id !== state.herd.campId ? move.id : null,
      moveName: move && move.id !== state.herd.campId ? move.name : "",
    };
  }
  if (loop.waterStatus === "due") {
    return {
      kind: "water",
      phase: "due",
      title: "Water round",
      body: "The troughs need a look. Send someone, then the round can be marked done.",
    };
  }
  if (loop.waterStatus === "walking") {
    return {
      kind: "water",
      phase: "walking",
      title: "Water round",
      body: "Someone is walking the troughs.",
    };
  }
  if (loop.waterJustFinished || loop.waterStatus === "done") {
    return {
      kind: "water",
      phase: "done",
      title: "Water round",
      body: "Done. The troughs were checked.",
    };
  }
  if (loop.lickStatus === "due") {
    const lick = recommendedLick(state);
    const name = lick === "winter_protein_urea" ? "winter protein lick" : "summer phosphate lick";
    return {
      kind: "lick",
      title: "Season lick",
      body: `The season turned. This season wants the ${name}. Choose what goes in the trough.`,
      recommended: lick,
    };
  }
  return null;
}

export function gameOverText(state: GameState, reason: "bankrupt" | "herdLost", config: GameConfig = CONFIG): string {
  const outlook = failureOutlook(state, config);
  const cash = formatNad(state.cashNad);
  const bill = formatNad(outlook.bill);
  if (reason === "bankrupt") {
    return `The cash ran out. The farm was spending about ${bill} a month and cash reached ${cash}. Sales did not cover the bill.`;
  }
  const condition = Number.isFinite(state.herd.condition) ? Math.round(state.herd.condition) : 0;
  const head = Number.isFinite(state.herd.headCount) ? Math.max(0, Math.round(state.herd.headCount)) : 0;
  if (head <= 0) {
    return `The herd failed. Condition is ${condition} and 0 head are left. No cattle are left to graze.`;
  }
  const days = outlook.grassDays;
  const grass =
    days === null || !Number.isFinite(days)
      ? ""
      : ` Grass in ${outlook.grassName} was about ${Math.max(0, Math.round(days))} days.`;
  return `The herd failed. Condition is ${condition} and ${head} head are left.${grass}`;
}

export type AimCardLine = {
  id: "lateDry" | "saleBeforeMay" | "earlyDry" | "seasonLick";
  met: boolean;
  label: string;
  detail: string;
};

export function yearAimLines(state: GameState, config: GameConfig = CONFIG): AimCardLine[] {
  const loop = state.story ? ensurePlayerLoop(state, config) : null;
  if (!loop) return [];
  const line = conditionLine(config);
  const dry = (id: "late_dry" | "early_dry", cardId: "lateDry" | "earlyDry", label: string): AimCardLine => {
    const record = loop.aims[id];
    const met = record.met === true;
    const low = record.lowCondition.toFixed(0);
    return {
      id: cardId,
      met,
      label,
      detail: met ? `Condition stayed at ${low}. The line is ${line}.` : `Condition fell to ${low}. The line is ${line}.`,
    };
  };
  const sales = Math.round(loop.aims.rains.salesNad);
  const target = Math.round(loop.aims.rains.costTargetNad);
  const head = Math.max(0, Math.round(loop.aims.rains.offtakeHead));
  const lickMet = loop.lickMatched > 0 && loop.lickMissed === 0;
  return [
    dry("late_dry", "lateDry", `Keep condition at ${line} or better through the dry`),
    {
      id: "saleBeforeMay",
      met: loop.aims.rains.met === true,
      label: offtakeSentence(head).replace(/\.$/, ""),
      detail: `Sold ${formatNad(sales)} of ${formatNad(target)}.`,
    },
    dry("early_dry", "earlyDry", `Keep condition at ${line} or better through the early dry`),
    {
      id: "seasonLick",
      met: lickMet,
      label: "Choose the season lick when the season turns",
      detail: lickMet
        ? `Chosen ${loop.lickMatched} time${loop.lickMatched === 1 ? "" : "s"}.`
        : `Missed ${loop.lickMissed} lick choice${loop.lickMissed === 1 ? "" : "s"}.`,
    },
  ];
}

export function waterYearLine(state: GameState): string {
  const loop = state.story?.playerLoop;
  if (!loop) return "Water rounds were not recorded.";
  if (loop.waterRoundsDone > 0 && loop.waterRoundsMissedDry === 0) {
    return `Water rounds: ${loop.waterRoundsDone} done in play, none missed in the dry. Met.`;
  }
  return `Water rounds: ${loop.waterRoundsDone} done, ${loop.waterRoundsMissedDry} missed in the dry. Missed.`;
}

export function noDash(text: string): boolean {
  return !text.includes("\u2013") && !text.includes("\u2014");
}
