import { unitFromHash } from "./animals";
import { CONFIG, type GameConfig } from "./config";
import { crewText, type UiLang } from "./crewCopy";
import { formatNad } from "./format";
import { workerStandTile } from "./housing";
import { ensureStep2State } from "./levers";
import { buildRepairTrip, finishRepairNow, simSkipsTravel } from "./jobTravel";
import type { HerderId, GameState } from "./types";
import type { BreakKind, CrewWorker, GearBreak, HorseRecord, WorkJobId } from "./storyTypes";

export type { BreakKind, CrewWorker, GearBreak, HorseRecord };

const WORKER_NAMES = ["Piet", "Dawid", "Sara", "Tomas", "Anna", "Willem"] as const;
const HORSE_NAMES = ["Rooibok", "Storm", "Bles", "Vlam"] as const;

export function uiLang(state: GameState): UiLang {
  return state.story?.uiLang === "af" ? "af" : "en";
}

export function text(state: GameState, key: Parameters<typeof crewText>[1]): string {
  return crewText(uiLang(state), key);
}

export function workerUnitNad(config: GameConfig = CONFIG): number {
  return config.crewUpkeep.workerCashWageNadPerMonth + config.crewUpkeep.workerRationNadPerMonth;
}

export function wageBill(state: GameState, config: GameConfig = CONFIG): { workers: number; wages: number; rations: number; total: number } {
  const workers = hiredCount(state);
  const wages = workers * config.crewUpkeep.workerCashWageNadPerMonth;
  const rations = workers * config.crewUpkeep.workerRationNadPerMonth;
  return { workers, wages, rations, total: wages + rations };
}

export function hiredCount(state: GameState): number {
  const crew = state.story?.crew;
  if (crew && crew.length > 0) return crew.length;
  return state.story?.farmhand.hired ? 1 : 0;
}

function syncHiredFlag(state: GameState): void {
  const story = state.story;
  if (!story) return;
  const hired = (story.crew?.length ?? 0) > 0;
  story.farmhand.hired = hired;
  if (hired) story.farmhand.wageCashNad = CONFIG.crewUpkeep.workerCashWageNadPerMonth;
}

export function ensureDepth2(state: GameState): void {
  const story = state.story;
  if (!story) return;
  if (!story.crew) story.crew = [];
  if (!story.horses) story.horses = [];
  if (!story.breaks) story.breaks = [];
  if (story.playerJobsLeft === undefined) story.playerJobsLeft = CONFIG.crewUpkeep.playerJobsPerDay;
  if (story.repairsPaidThisMonth === undefined) story.repairsPaidThisMonth = 0;
  if (story.autoRepairNad === undefined) story.autoRepairNad = 0;
  if (story.horseVetNad === undefined) story.horseVetNad = 0;
  if (!story.uiLang) story.uiLang = "en";
}

export function dayKey(state: GameState): string {
  return `${state.date.year}-${state.date.month}-${state.date.day}`;
}

/** New morning, new job slots. Safe to call more than once in a day. */
export function refreshDayJobs(state: GameState, config: GameConfig = CONFIG): void {
  ensureDepth2(state);
  const story = state.story;
  if (!story) return;
  const key = dayKey(state);
  if (story.dayJobKey === key) return;
  story.dayJobKey = key;
  story.playerJobsLeft = config.crewUpkeep.playerJobsPerDay;
  story.playerTask = "";
  for (const worker of story.crew ?? []) {
    worker.jobsLeft = config.crewUpkeep.jobsPerWorkerPerDay;
    worker.task = "";
  }
  if ((story.crew?.length ?? 0) === 0 && story.farmhand.hired) {
    story.farmhandJobsLeft = config.crewUpkeep.jobsPerWorkerPerDay;
  }
}

function workerWithSlot(state: GameState): CrewWorker | null {
  const crew = state.story?.crew ?? [];
  return crew.find((worker) => worker.jobsLeft > 0) ?? null;
}

/** Spend one job. A hired hand goes first. The farmer's own day is the fallback. */
export function spendJob(state: GameState, job: WorkJobId, config: GameConfig = CONFIG): boolean {
  refreshDayJobs(state, config);
  const story = state.story;
  if (!story) return false;
  const worker = workerWithSlot(state);
  if (worker) {
    worker.jobsLeft -= 1;
    worker.task = job;
    if (story.farmhandPresence) {
      story.farmhandPresence.activeJob = job;
      story.farmhandPresence.activityLabel = jobLabel(state, job);
    }
    return true;
  }
  if ((story.crew?.length ?? 0) === 0 && story.farmhand.hired && (story.farmhandJobsLeft ?? 0) > 0) {
    story.farmhandJobsLeft = (story.farmhandJobsLeft ?? 0) - 1;
    return true;
  }
  if ((story.playerJobsLeft ?? 0) > 0) {
    story.playerJobsLeft = (story.playerJobsLeft ?? 0) - 1;
    story.playerTask = job;
    return true;
  }
  return false;
}

export function jobsFree(state: GameState, config: GameConfig = CONFIG): number {
  refreshDayJobs(state, config);
  const story = state.story;
  if (!story) return 0;
  const fromCrew = (story.crew ?? []).reduce((sum, worker) => sum + worker.jobsLeft, 0);
  const legacy = (story.crew?.length ?? 0) === 0 && story.farmhand.hired ? story.farmhandJobsLeft ?? 0 : 0;
  return fromCrew + legacy + (story.playerJobsLeft ?? 0);
}

function jobLabel(state: GameState, job: WorkJobId): string {
  if (job === "check_water") return uiLang(state) === "af" ? "Kontroleer water" : "Checking water";
  if (job === "fix_fences") return uiLang(state) === "af" ? "Herstel heining" : "Fixing a fence";
  if (job === "fill_lick") return uiLang(state) === "af" ? "Gooi lek" : "Filling lick";
  return uiLang(state) === "af" ? "Help die trop skuif" : "Helping the herd move";
}

export function hireWorker(state: GameState, config: GameConfig = CONFIG): { ok: boolean; message: string } {
  ensureDepth2(state);
  ensureStep2State(state);
  const story = state.story;
  if (!story) return { ok: false, message: "Missing story." };
  const crew = story.crew ?? [];
  if (crew.length >= config.crewUpkeep.maxWorkers) {
    return { ok: false, message: text(state, "alreadyMax") };
  }
  if (countFreeHouses(state) < 1) {
    return { ok: false, message: text(state, "noHouse") };
  }
  const name = WORKER_NAMES[crew.length] ?? `Hand ${crew.length + 1}`;
  const worker: CrewWorker = {
    id: `hand-${crew.length + 1}`,
    name,
    jobsLeft: config.crewUpkeep.jobsPerWorkerPerDay,
    task: "",
  };
  story.crew = [...crew, worker];
  syncHiredFlag(state);
  const stand = workerStandTile(state);
  story.farmhandPresence = {
    tileX: stand.x,
    tileY: stand.y,
    targetTileX: stand.x,
    targetTileY: stand.y,
    activeJob: null,
    activityLabel: "At the worker house",
    walkProgress: 1,
    atHome: true,
    onHerdingDuty: false,
  };
  story.workGrid = story.workGrid ?? {
    check_water: 2,
    fix_fences: 1,
    fill_lick: 1,
    move_herd_help: 1,
  };
  if ((story.workGrid.check_water ?? 0) === 0) story.workGrid.check_water = 2;
  story.playerWaterChecks = true;
  const wage = config.crewUpkeep.workerCashWageNadPerMonth;
  const ration = config.crewUpkeep.workerRationNadPerMonth;
  const line =
    uiLang(state) === "af"
      ? `${name} gehuur. Lone N$${wage} plus rantsoen N$${ration} per maand. Behuising word gegee.`
      : `Hired ${name}. Wage N$${wage} plus rations N$${ration} a month. Housing is provided.`;
  return { ok: true, message: line };
}

function countFreeHouses(state: GameState): number {
  const houses = state.features.filter((feature) => feature.kind === "worker_house").length;
  return Math.max(0, houses - hiredCount(state));
}

export function releaseWorker(state: GameState, id?: string): { ok: boolean; message: string } {
  ensureDepth2(state);
  const story = state.story;
  if (!story?.crew?.length) {
    if (story?.farmhand.hired) {
      story.farmhand.hired = false;
      story.farmhand.job = null;
      return { ok: true, message: uiLang(state) === "af" ? "Plaaswerker laat gaan." : "Farmhand let go." };
    }
    return { ok: false, message: uiLang(state) === "af" ? "Niemand om te laat gaan nie." : "Nobody to let go." };
  }
  const index = id ? story.crew.findIndex((worker) => worker.id === id) : story.crew.length - 1;
  if (index < 0) return { ok: false, message: uiLang(state) === "af" ? "Daardie werker is nie hier nie." : "That worker is not here." };
  const [gone] = story.crew.splice(index, 1);
  for (const horse of story.horses ?? []) {
    if (horse.riderId === gone.id) horse.riderId = null;
  }
  syncHiredFlag(state);
  if (!story.farmhand.hired && story.farmhandPresence) story.farmhandPresence.activityLabel = "Let go";
  return {
    ok: true,
    message: uiLang(state) === "af" ? `${gone.name} laat gaan.` : `${gone.name} let go.`,
  };
}

export function buyHorse(state: GameState, config: GameConfig = CONFIG): { ok: boolean; message: string } {
  ensureDepth2(state);
  const story = state.story;
  if (!story) return { ok: false, message: "Missing story." };
  const horses = story.horses ?? [];
  if (horses.length >= config.crewUpkeep.maxHorses) return { ok: false, message: text(state, "horseCap") };
  const price = config.crewUpkeep.horsePurchaseNad;
  if (state.cashNad < price) return { ok: false, message: text(state, "noHorseCash") };
  const name = HORSE_NAMES[horses.length] ?? `Horse ${horses.length + 1}`;
  const riderId = nextOpenRider(state);
  const horse: HorseRecord = { id: `horse-${horses.length + 1}`, name, riderId, lame: false, lameMonthsLeft: 0 };
  story.horses = [...horses, horse];
  state.cashNad -= price;
  story.ledger.expenseNad += price;
  const who = riderId === "farmer" ? (uiLang(state) === "af" ? "die boer" : "the farmer") : riderId;
  const line =
    uiLang(state) === "af"
      ? `${name} gekoop vir N$${price}. Een perd per ruiter (${who}).`
      : `Bought ${name} for N$${price}. One horse per rider (${who}).`;
  return { ok: true, message: line };
}

function nextOpenRider(state: GameState): string | null {
  const taken = new Set((state.story?.horses ?? []).map((horse) => horse.riderId).filter(Boolean));
  if (!taken.has("farmer")) return "farmer";
  for (const worker of state.story?.crew ?? []) {
    if (!taken.has(worker.id)) return worker.id;
  }
  return null;
}

export function soundHorseFor(state: GameState, riderId: string): HorseRecord | null {
  return (state.story?.horses ?? []).find((horse) => horse.riderId === riderId && !horse.lame) ?? null;
}

export function herderRiderId(state: GameState, herder: HerderId): string {
  if (herder === "farmer") return "farmer";
  return state.story?.crew?.[0]?.id ?? "piet";
}

export function herderHasSoundHorse(state: GameState, herder: HerderId): boolean {
  return Boolean(soundHorseFor(state, herderRiderId(state, herder)));
}

export function forceLame(state: GameState, horseId?: string, config: GameConfig = CONFIG): HorseRecord | null {
  ensureDepth2(state);
  const horse = horseId
    ? state.story?.horses?.find((item) => item.id === horseId)
    : state.story?.horses?.[0];
  if (!horse || !state.story) return null;
  horse.lame = true;
  horse.lameMonthsLeft = config.crewUpkeep.horseLameMonths;
  state.story.horseVetNad = (state.story.horseVetNad ?? 0) + config.crewUpkeep.horseVetNad;
  return horse;
}

export function horseKeepNad(state: GameState, config: GameConfig = CONFIG): number {
  const horses = state.story?.horses ?? [];
  if (horses.length === 0) return 0;
  const feed = horses.length * config.crewUpkeep.horseFeedNadPerMonth;
  const farrierMonth = (state.date.month - 1) % config.crewUpkeep.farrierEveryMonths === 0;
  const farrier = farrierMonth ? horses.length * config.crewUpkeep.farrierNadPerVisit : 0;
  const vet = state.story?.horseVetNad ?? 0;
  return feed + farrier + vet;
}

function rollUnit(state: GameState, salt: number): number {
  const date = state.date;
  const key = (state.seed ^ (date.year * 10007 + date.month * 400 + date.day * 17 + salt)) >>> 0;
  return unitFromHash(key);
}

export function pointBroken(state: GameState, ref: string, kind?: BreakKind): boolean {
  return (state.story?.breaks ?? []).some((item) => item.ref === ref && (kind === undefined || item.kind === kind));
}

export function campWaterBroken(state: GameState, campId: number): boolean {
  const point = state.farmWaterPoints?.find((water) => water.servedCampIds.includes(campId));
  if (!point) return false;
  return (state.story?.breaks ?? []).some(
    (item) =>
      item.ref === point.id &&
      (item.kind === "windmill" || item.kind === "solar_pump" || item.kind === "trough" || item.kind === "reservoir"),
  );
}

export function brokenFenceCamp(state: GameState): number | null {
  const fence = (state.story?.breaks ?? []).find((item) => item.kind === "fence");
  if (!fence) return null;
  const id = Number(fence.ref);
  return Number.isFinite(id) ? id : null;
}

const BREAK_TITLE: Record<BreakKind, Parameters<typeof crewText>[1]> = {
  windmill: "windmillTitle",
  solar_pump: "solarTitle",
  trough: "troughTitle",
  reservoir: "reservoirTitle",
  fence: "fenceTitle",
  bakkie: "bakkieTitle",
};

const BREAK_BODY: Record<BreakKind, Parameters<typeof crewText>[1]> = {
  windmill: "windmillBody",
  solar_pump: "solarBody",
  trough: "troughBody",
  reservoir: "reservoirBody",
  fence: "fenceBody",
  bakkie: "bakkieBody",
};

function pushBreak(state: GameState, kind: BreakKind, ref: string, repairNad: number): GearBreak {
  const story = state.story!;
  const item: GearBreak = { id: `${kind}-${ref}-${state.date.year}${state.date.month}`, kind, ref, repairNad };
  story.breaks = [...(story.breaks ?? []), item];
  story.pendingCards.push({
    id: `break-${item.id}`,
    kind: kind === "windmill" || kind === "solar_pump" ? "critical" : "warning",
    title: text(state, BREAK_TITLE[kind]),
    body: `${text(state, BREAK_BODY[kind])} ${text(state, "repair")} ${formatNad(repairNad)}.`,
    priority: kind === "windmill" ? 9 : 6,
  });
  return item;
}

export function forceBreak(state: GameState, kind: BreakKind, ref: string, config: GameConfig = CONFIG): GearBreak {
  ensureDepth2(state);
  const existing = state.story?.breaks?.find((item) => item.kind === kind && item.ref === ref);
  if (existing) return existing;
  return pushBreak(state, kind, ref, repairCostFor(kind, config));
}

function repairCostFor(kind: BreakKind, config: GameConfig): number {
  const table = config.crewUpkeep;
  if (kind === "windmill") return table.windmillRepairNad;
  if (kind === "solar_pump") return table.solarRepairNad;
  if (kind === "trough") return table.troughRepairNad;
  if (kind === "reservoir") return table.reservoirRepairNad;
  if (kind === "fence") return table.fenceRepairNad;
  return table.bakkieRepairNad;
}

export function repairBreak(state: GameState, id: string, config: GameConfig = CONFIG): { ok: boolean; message: string } {
  ensureDepth2(state);
  const story = state.story;
  if (!story) return { ok: false, message: "Missing story." };
  const index = (story.breaks ?? []).findIndex((item) => item.id === id);
  if (index < 0) return { ok: false, message: uiLang(state) === "af" ? "Niks om reg te maak nie." : "Nothing to repair." };
  const item = story.breaks![index];
  if (state.cashNad < item.repairNad) {
    return { ok: false, message: uiLang(state) === "af" ? "Nie genoeg geld vir die herstel nie." : "Not enough cash for the repair." };
  }
  if (!spendJob(state, "fix_fences", config)) return { ok: false, message: text(state, "noRepairCrew") };
  if (simSkipsTravel()) return finishRepairNow(state, id);
  story.jobTravel = buildRepairTrip(state, item);
  return {
    ok: true,
    message: uiLang(state) === "af" ? "Op pad om dit reg te maak." : "On the way to the repair.",
  };
}

/** Workers with a free job finish a due water round. The farmer does it from the button. */
export function crewCoversWater(state: GameState, config: GameConfig = CONFIG): boolean {
  const story = state.story;
  if (!story) return false;
  const wanted = (story.workGrid?.check_water ?? 0) > 0 || story.farmhand.job === "check_water" || story.farmhand.hired;
  if (!wanted) return false;
  if (hiredCount(state) < 1) return false;
  return spendJob(state, "check_water", config);
}

/** First morning of a month. Lameness and breaks. A date hash keeps the rain rolls stable. */
export function tickUpkeepDay(state: GameState, config: GameConfig = CONFIG): void {
  if (state.date.day !== 1) return;
  const story = state.story;
  if (!story) return;
  const key = `${state.date.year}-${state.date.month}`;
  if (story.upkeepMonth === key) return;
  story.upkeepMonth = key;
  rollMonthUpkeep(state, config);
}

/**
 * Breaks and lameness for the month that just opened.
 * Maintenance with no crew folds the repair into the month bill at month end.
 */
export function rollMonthUpkeep(state: GameState, config: GameConfig = CONFIG): void {
  ensureDepth2(state);
  const story = state.story;
  if (!story) return;
  story.horseVetNad = 0;
  for (const horse of story.horses ?? []) {
    if (horse.lame) {
      horse.lameMonthsLeft -= 1;
      if (horse.lameMonthsLeft <= 0) {
        horse.lame = false;
        horse.lameMonthsLeft = 0;
      }
      continue;
    }
    if (rollUnit(state, horse.id.length * 17) < config.crewUpkeep.horseLameChancePerMonth) {
      horse.lame = true;
      horse.lameMonthsLeft = config.crewUpkeep.horseLameMonths;
      story.horseVetNad += config.crewUpkeep.horseVetNad;
      story.pendingCards.push({
        id: `lame-${horse.id}-${state.date.year}-${state.date.month}`,
        kind: "warning",
        title: uiLang(state) === "af" ? `${horse.name} is kreupel` : `${horse.name} is lame`,
        body:
          uiLang(state) === "af"
            ? `Die perd kan nie werk nie. Die veearts kos N$${config.crewUpkeep.horseVetNad}.`
            : `The horse cannot work. The vet costs N$${config.crewUpkeep.horseVetNad}.`,
        priority: 5,
      });
    }
  }

  const maintain = (story.costLevers?.maintenance ?? "maintain") === "maintain";
  const chance = config.crewUpkeep.breakChancePerMonth * (maintain ? config.crewUpkeep.preventionFactor : 1);
  const open = new Set((story.breaks ?? []).map((item) => `${item.kind}:${item.ref}`));
  let salt = 40;
  for (const point of state.farmWaterPoints ?? []) {
    salt += 3;
    if (!open.has(`windmill:${point.id}`) && !open.has(`solar_pump:${point.id}`) && rollUnit(state, salt) < chance) {
      const kind: BreakKind = point.pump === "solar" ? "solar_pump" : "windmill";
      pushBreak(state, kind, point.id, repairCostFor(kind, config));
      open.add(`${kind}:${point.id}`);
    }
    salt += 1;
    if (!open.has(`trough:${point.id}`) && rollUnit(state, salt) < chance * 0.5) {
      pushBreak(state, "trough", point.id, repairCostFor("trough", config));
      open.add(`trough:${point.id}`);
    }
    if (point.reservoir && !open.has(`reservoir:${point.id}`) && rollUnit(state, salt + 9) < chance * 0.35) {
      pushBreak(state, "reservoir", point.id, repairCostFor("reservoir", config));
      open.add(`reservoir:${point.id}`);
    }
  }
  const camp = state.camps.find((item) => item.id >= 0);
  if (camp && !open.has(`fence:${camp.id}`) && rollUnit(state, 90) < chance) {
    pushBreak(state, "fence", String(camp.id), repairCostFor("fence", config));
  }
  if (!open.has("bakkie:bakkie") && rollUnit(state, 120) < chance * 0.4) {
    pushBreak(state, "bakkie", "bakkie", repairCostFor("bakkie", config));
  }

  story.autoRepairNad = 0;
}

/** No crew and routine maintenance: the repair share covers the breaks at month end. */
export function foldUncrewedRepairs(state: GameState): void {
  const story = state.story;
  if (!story) return;
  if (!preventiveOn(state) || hiredCount(state) > 0) return;
  let callout = 0;
  for (const item of story.breaks ?? []) callout += item.repairNad;
  story.autoRepairNad = (story.autoRepairNad ?? 0) + callout;
  story.breaks = [];
}

export function serviceNadForMonth(state: GameState, config: GameConfig = CONFIG): number {
  const points = state.farmWaterPoints ?? [];
  const wind = points.filter((point) => point.pump !== "solar").length;
  const solar = points.filter((point) => point.pump === "solar").length;
  const pump = state.story?.costLevers?.pump;
  const yearly =
    wind * config.crewUpkeep.windmillServiceNadPerYear +
    solar * (pump === "diesel" ? config.crewUpkeep.dieselPumpServiceNadPerYear : config.crewUpkeep.solarServiceNadPerYear);
  return yearly / 12;
}

/** Repair cash already inside the month, used so a callout is not added on top of the share. */
export function repairCalloutNad(state: GameState): number {
  const story = state.story;
  if (!story) return 0;
  return (story.repairsPaidThisMonth ?? 0) + (story.autoRepairNad ?? 0);
}

export function clearMonthUpkeep(state: GameState): void {
  if (!state.story) return;
  state.story.repairsPaidThisMonth = 0;
  state.story.autoRepairNad = 0;
  state.story.horseVetNad = 0;
}

export function preventiveOn(state: GameState): boolean {
  return (state.story?.costLevers?.maintenance ?? "maintain") === "maintain";
}
