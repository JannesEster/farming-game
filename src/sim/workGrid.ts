import { isDaylightHour } from "./clock";
import { CONFIG, type GameConfig } from "./config";
import { STEP2 } from "./step2Config";
import { tickPeopleSchedule } from "./people";
import { farmhandWaterBonus } from "./workers";
import {
  noteBakkieTrip,
  pathLengthMetres,
  placeTraveller,
  pointAtMetres,
  routeBetween,
  routeThrough,
  simSkipsTravel,
  travelModeFor,
  travelVerb,
  waterCheckStops,
} from "./jobTravel";
import { workerStandTile } from "./housing";
import { findCamp } from "./simulation";
import type {
  DailyPlayState,
  FarmhandPresence,
  WorkGrid,
  WorkJobId,
  WorkPriority,
} from "./storyTypes";
import type { GameState, TilePoint } from "./types";

export const WORK_JOB_LABELS: Record<WorkJobId, string> = {
  check_water: "Check water",
  fix_fences: "Fix fences",
  fill_lick: "Fill lick",
  move_herd_help: "Help move herd",
};

export function defaultWorkGrid(): WorkGrid {
  return {
    check_water: 2,
    fix_fences: 1,
    fill_lick: 1,
    move_herd_help: 0,
  };
}

export function freshDailyPlay(): DailyPlayState {
  return {
    goalText: "Keep the herd drinking: run water checks today.",
    goalTarget: "water_check",
    goalProgress: 0,
    goalMet: false,
    morningDecisionId: null,
    morningDecisionAnswered: false,
  };
}

export const WATER_CHECK_GLOSS =
  "A water check means someone walks to the trough and makes sure the cattle can drink.";

export type ScoreLang = "en" | "af";

/** Shown from the first morning until the player closes it. Point costs live in config.score. */
export function julyJobsBanner(config: GameConfig = CONFIG, lang: ScoreLang = "en"): string {
  const aim = config.score.missedGoalPenalty;
  const water = config.score.unpaidMilestonePenalty;
  if (lang === "af") {
    return `Juliekaart: verkoop vanjaar se speenkalwers en uitskot. So verdien die plaas. 'n Plaaswerker vat take uit jou hande. 'n Gemiste seisoendoelwit kos ${aim} punte. Kontroleer water wanneer die ronde moet. 'n Waterronde wat jy los kos ${water} punte.`;
  }
  return `July card: sell this year's weaners and culls, the young cattle you will not keep and the old cows. That is how the farm earns. A farmhand is a hired worker and takes jobs off your hands. A missed season aim costs ${aim} points. Check water when the round is due, which means someone looks at the water. Leaving a water round undone costs ${water} points.`;
}

export function julyWaterLine(config: GameConfig = CONFIG, lang: ScoreLang = "en"): string {
  const points = config.score.unpaidMilestonePenalty;
  if (lang === "af") {
    return `Water tel wanneer jy 'n ronde in die droë tyd klaarmaak. Een wat jy los kos ${points} punte.`;
  }
  return `In the dry, finish a round by checking the troughs. Leaving one undone costs ${points} points.`;
}

export function julySaleLine(config: GameConfig = CONFIG, lang: ScoreLang = "en"): string {
  const aim = config.score.missedGoalPenalty;
  const milestone = config.score.unpaidMilestonePenalty;
  if (lang === "af") {
    return `Juliekaart: verkoop vanjaar se speenkalwers en uitskot. 'n Verkoop is hoe die plaas geld maak. 'n Gemiste seisoendoelwit kos ${aim} punte. Die mylpaal kos ${milestone} punte.`;
  }
  return `July card: sell this year's weaners and culls. A sale is how the farm earns cash. A missed season aim costs ${aim} points. The milestone costs ${milestone} points.`;
}

/** Today's goal line. The water-check words are added the first time that job is on the banner. */
export function dailyGoalLine(state: GameState): string | null {
  const play = state.story?.dailyPlay;
  if (!play || play.goalTarget === "season_aim") return null;
  const base = play.goalMet ? `Goal done: ${play.goalText}` : play.goalText;
  const gloss =
    play.goalTarget === "water_check" && !state.story?.waterCheckExplained ? ` ${WATER_CHECK_GLOSS}` : "";
  const lang = state.story?.uiLang === "af" ? "af" : "en";
  const jobs = state.story?.julyJobsSeen ? "" : ` ${julyJobsBanner(CONFIG, lang)}`;
  return `${base}${gloss}${jobs}`;
}

export function dailyGoalKey(state: GameState): string {
  const play = state.story?.dailyPlay;
  if (!play) return "";
  return `${state.date.year}-${state.date.month}-${state.date.day}:${play.goalTarget}:${play.goalText}`;
}

export function setWorkPriority(state: GameState, job: WorkJobId, priority: WorkPriority): void {
  const story = state.story;
  if (!story) return;
  if (!story.workGrid) story.workGrid = defaultWorkGrid();
  story.workGrid[job] = priority;
  if (job === "check_water") story.playerWaterChecks = priority > 0;
}

export function pickActiveJob(state: GameState): WorkJobId | null {
  const story = state.story;
  if (!story?.farmhand.hired || !story.workGrid) return null;
  let best: WorkJobId | null = null;
  let bestPri = 0;
  for (const job of Object.keys(story.workGrid) as WorkJobId[]) {
    const pri = story.workGrid[job];
    if (pri > bestPri) {
      bestPri = pri;
      best = job;
    }
  }
  return bestPri > 0 ? best : null;
}

export function jobTargetTile(state: GameState, job: WorkJobId): TilePoint {
  const herdCamp = findCamp(state, state.herd.campId);
  const anchor = herdCamp?.anchor ?? { x: state.width / 2, y: state.height / 2 };
  if (job === "check_water" || job === "fill_lick") {
    const herdCamp = findCamp(state, state.herd.campId);
    if (herdCamp) {
      const wp = state.farmWaterPoints?.find((w) => w.servedCampIds.includes(herdCamp.id));
      if (wp) return { ...wp.trough };
    }
    const water = state.features.find(
      (f) => f.kind === "trough" || f.kind === "windmill" || f.kind === "solar_pump",
    );
    if (water) return { x: water.x, y: water.y };
  }
  if (job === "fix_fences") {
    const worn = state.camps.find((c) => c.restDays < 3 && c.id !== state.herd.campId) ?? herdCamp;
    if (worn) return { ...worn.anchor };
  }
  if (job === "move_herd_help") return { ...anchor };
  return { ...anchor };
}

export function tickFarmhandWorld(state: GameState, config: GameConfig = CONFIG): void {
  const story = state.story;
  if (!story?.farmhand.hired) return;
  if (!isDaylightHour(state.date.hour)) {
    tickPeopleSchedule(state, config);
    return;
  }
  if (story.farmhandPresence?.onHerdingDuty) return;
  const water = story.playerLoop;
  if (water?.waterStatus === "walking" && water.waterActor === "farmhand") return;
  if (!story.farmhandPresence) {
    const stand = workerStandTile(state);
    story.farmhandPresence = {
      tileX: stand.x,
      tileY: stand.y,
      targetTileX: stand.x,
      targetTileY: stand.y,
      activeJob: null,
      activityLabel: "At the worker house",
      walkProgress: 1,
    };
  }
  const presence = story.farmhandPresence;
  const job = pickActiveJob(state);
  if (!job) {
    presence.activeJob = null;
    presence.activityLabel = "Idle at the yard";
    return;
  }
  const target = jobTargetTile(state, job);
  const mode = travelModeFor(state);
  let trip = story.jobTravel;
  const end = trip?.path[trip.path.length - 1];
  const away = !end || Math.hypot(presence.tileX - end.x, presence.tileY - end.y) > 3;
  const reusable =
    trip &&
    trip.who === "farmhand" &&
    trip.job === job &&
    !trip.repairId &&
    !(away && trip.travelledM >= trip.lengthM - 1);
  if (!reusable) {
    if (
      mode === "bakkie" &&
      presence.activeJob !== job &&
      !simSkipsTravel() &&
      (job === "check_water" || job === "fill_lick" || job === "fix_fences")
    ) {
      noteBakkieTrip(state, job);
    }
    const from = { x: presence.tileX, y: presence.tileY };
    const path = job === "check_water" ? routeThrough(state, from, waterCheckStops(state, from)) : routeBetween(state, from, target);
    trip = {
      who: "farmhand",
      mode,
      job,
      path,
      travelledM: 0,
      lengthM: Math.max(1, pathLengthMetres(path)),
    };
    story.jobTravel = trip;
  }
  presence.activeJob = job;
  presence.targetTileX = target.x;
  presence.targetTileY = target.y;
  if (!trip) return;
  if (simSkipsTravel() || trip.travelledM >= trip.lengthM - 0.2) {
    const at = pointAtMetres(trip.path, trip.lengthM);
    placeTraveller(state, "farmhand", at, `${WORK_JOB_LABELS[job]} at camp`, false, job);
    trip.travelledM = trip.lengthM;
    applyJobSiteEffect(state, job, config);
    return;
  }
  presence.walkProgress = 0.45;
  presence.activityLabel = `${travelVerb(trip.mode)} to ${WORK_JOB_LABELS[job].toLowerCase()}`;
}

function applyJobSiteEffect(state: GameState, job: WorkJobId, config: GameConfig): void {
  const story = state.story;
  if (!story) return;
  if (job === "check_water" && state.date.day % config.story.farmhandWaterCheckInterval === 0) {
    const bonus = farmhandWaterBonus(state, config);
    if (bonus > 0) {
      state.herd.condition = Math.min(config.herd.conditionMax, state.herd.condition + bonus);
    }
  }
  if (job === "fix_fences" && story.infrastructure) {
    story.infrastructure.fenceWear = Math.max(0, story.infrastructure.fenceWear - STEP2.fenceWearRepairPerDayJob);
  }
  if (job === "fill_lick") {
    state.herd.condition = Math.min(config.herd.conditionMax, state.herd.condition + 0.03);
  }
  if (job === "move_herd_help" && state.herd.condition < config.story.farmhandMoveCondition) {
    story.lastDailyNote = "Farmhand is ready to help move the herd.";
  }
}

export function farmhandWorldPosition(state: GameState): FarmhandPresence | null {
  return state.story?.farmhandPresence ?? null;
}

export function tickDailyGoal(state: GameState, _config: GameConfig = CONFIG): void {
  const play = state.story?.dailyPlay;
  if (!play || play.goalMet) return;
  // A water round ticks only when the player finishes it. The standing order does not.
  if (play.goalTarget === "water_check") {
    const loop = state.story?.playerLoop;
    if (loop && (loop.waterStatus === "done" || loop.waterJustFinished)) {
      play.goalMet = true;
      play.goalProgress = 1;
    }
    return;
  }
  if (play.goalTarget === "condition_55" && state.herd.condition >= 55) {
    play.goalMet = true;
    play.goalProgress = 1;
  }
}
