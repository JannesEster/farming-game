import { CONFIG, type GameConfig } from "./config";
import {
  applyYoungstockGrowth,
  defaultClassLiveweights,
  emptyComposition,
  totalCompositionHead,
  tryMarkPregnantHeifers,
} from "./cattleClasses";
import { applyStarvationDay, feedContextForHerd, queueHusbandryWarnings } from "./consequences";
import { tickDrought, droughtWatchScore } from "./drought";
import { seasonStage, tickYearFeel } from "./yearFeel";
import {
  defaultCostLevers,
  defaultInfrastructureWear,
  ensureStep2State,
  tickInfrastructureWear,
  tickLickCondition,
} from "./levers";
import { refreshDailyGoal, rollMorningDecision } from "./morningPlay";
import { tickDailyEscapes } from "./escapes";
import { tickPlayerEvents } from "./playerEvents";
import { defaultFarmerPresence } from "./herding";
import { DEFAULT_PLAYER_DISPLAY_NAME } from "./playerName";
import { tickPlayerLoop } from "./playerLoop";
import { defaultWorkGrid, freshDailyPlay, tickDailyGoal, tickFarmhandWorld } from "./workGrid";
import { tickPeopleSchedule } from "./people";
import { ensureDepth2, tickUpkeepDay } from "./depth2";
import { tickFarmhand } from "./workers";
import { tickHerdWaterDay } from "./water";
import { isLastGameDayOfMonth } from "./calendar";
import { closeMonth, tryCalving, tryWeaning, weeklyDigest } from "./seasonCycle";
import type { GameState } from "./types";
import type { HerdComposition, StoryState } from "./storyTypes";

export function defaultComposition(headCount: number, config: GameConfig = CONFIG): HerdComposition {
  const composition = emptyComposition();
  const bulls = Math.max(2, Math.floor(headCount * config.story.bullFraction));
  const calves = Math.max(10, Math.floor(headCount * config.story.calfFraction));
  const young = Math.max(8, Math.floor(headCount * config.story.weanerFraction));
  const heifers = Math.floor(young / 2);
  const tollies = young - heifers;
  const growers = Math.max(4, Math.floor(headCount * config.story.oxFraction));
  composition.bull = bulls;
  composition.calf = calves;
  composition.heifer = heifers;
  composition.tolly = tollies;
  composition.ox = growers;
  composition.cow = Math.max(0, headCount - totalCompositionHead(composition));
  return composition;
}

export function createStoryState(headCount: number, config: GameConfig = CONFIG): StoryState {
  return {
    composition: defaultComposition(headCount, config),
    classLiveweights: defaultClassLiveweights(config),
    starvation: { consecutivePoorFeedDays: 0, warningLevel: 0, totalDeathsSeason: 0 },
    drought: { watchActive: false, choicePending: null, warnedAt: null, forageMultiplier: 1 },
    farmhand: {
      hired: false,
      job: null,
      daysUntilPayroll: config.economy.payrollIntervalDays,
      wageCashNad: config.crewUpkeep.workerCashWageNadPerMonth,
    },
    uiLang: "en",
    crew: [],
    horses: [],
    breaks: [],
    playerJobsLeft: config.crewUpkeep.playerJobsPerDay,
    repairsPaidThisMonth: 0,
    autoRepairNad: 0,
    horseVetNad: 0,
    breedingPaused: false,
    supplementDaysLeft: 0,
    lastMonthKey: "",
    ledger: { incomeNad: 0, expenseNad: 0, sales: [], deathCount: 0, notes: [] },
    yearLedger: { incomeNad: 0, expenseNad: 0 },
    playerWaterChecks: false,
    waterChecksDryOn: false,
    waterChecksDryOff: false,
    soldBeforeDryPinch: false,
    julyJobsExplained: false,
    julyJobsSeen: false,
    pendingCards: [],
    lastDailyNote: null,
    seasonEventsFired: [],
    eatenYesterdayKg: 0,
    demandYesterdayKg: 0,
    moveWarnCampId: null,
    thirstWarnCampId: null,
    costLevers: defaultCostLevers(),
    workGrid: defaultWorkGrid(),
    infrastructure: defaultInfrastructureWear(),
    dailyPlay: freshDailyPlay(),
    monthDiary: [],
    pendingPlayerEvent: null,
    farmerPresence: undefined,
    herdMoveQueue: null,
    playerDisplayName: DEFAULT_PLAYER_DISPLAY_NAME,
  };
}

export function initStoryPeople(state: GameState, config: GameConfig = CONFIG): void {
  if (!state.story) state.story = createStoryState(state.herd.headCount, config);
  if (!state.story.farmerPresence) state.story.farmerPresence = defaultFarmerPresence(state);
  state.story.herdMoveQueue ??= null;
}

const BLOCKING_CARD_KINDS = new Set(["critical"]);

/** A card the player must read before the clock may move on. Weekly notes stay as toasts. */
export function hasBlockingCard(state: GameState): boolean {
  return Boolean(state.story?.pendingCards.some((card) => BLOCKING_CARD_KINDS.has(card.kind)));
}

export function afterFeedDay(
  state: GameState,
  eatenKg: number,
  demandKg: number,
  config: GameConfig = CONFIG,
  ecologyScale = 1,
): void {
  if (!state.story) state.story = createStoryState(state.herd.headCount, config);
  ensureStep2State(state);
  refreshDailyGoal(state);
  rollMorningDecision(state);
  state.story.eatenYesterdayKg = eatenKg;
  state.story.demandYesterdayKg = demandKg;
  queueHusbandryWarnings(state, config);
  tickHerdWaterDay(state, config);

  const intakeRatio = demandKg <= 0 ? 1 : eatenKg / demandKg;
  applyYoungstockGrowth(state, intakeRatio, config, ecologyScale);

  if (state.story.supplementDaysLeft > 0) {
    state.story.supplementDaysLeft -= 1;
    state.herd.condition = Math.min(
      config.herd.conditionMax,
      state.herd.condition + config.story.supplementConditionPerDay,
    );
  }

  ensureDepth2(state);
  tickUpkeepDay(state, config);
  tickInfrastructureWear(state, config);
  tickDailyEscapes(state);
  tickLickCondition(state, config);
  tickFarmhandWorld(state, config);
  tickPeopleSchedule(state, config);
  tickDailyGoal(state, config);
  tickPlayerLoop(state, config);

  const notes = applyStarvationDay(state, feedContextForHerd(state, config), config);
  if (notes.length) state.story.lastDailyNote = notes[notes.length - 1];

  tryMarkPregnantHeifers(state, config);
  tryCalving(state, config);
  tryWeaning(state, config);
  tickDrought(state, config);
  tickYearFeel(state, config);
  const farmNote = tickFarmhand(state, config);
  if (farmNote) state.story.lastDailyNote = farmNote;
  tickPlayerEvents(state, config);
  weeklyDigest(state, config);

  if (isLastGameDayOfMonth(state, config)) closeMonth(state, config);
}

export function seasonLabelForHud(state: GameState, config: GameConfig = CONFIG): string {
  let label = seasonStage(state.date).label;
  if (state.story?.drought.watchActive && droughtWatchScore(state, config) > 0.35) {
    label += ". Drought watch";
  }
  return label;
}

export function popNextCard(state: GameState): StoryState["pendingCards"][0] | null {
  const story = state.story;
  if (!story || story.pendingCards.length === 0) return null;
  story.pendingCards.sort((a, b) => b.priority - a.priority);
  return story.pendingCards.shift() ?? null;
}
