import { realMsPerGameHour, type DayLengthSeconds } from "./clock";
import { CONFIG, MOVEMENT_KMH, type GameConfig } from "./config";
import { formatNad } from "./format";
import { mainHouseTile, workerHouseForFarmhand } from "./housing";
import { planPersonPath } from "./path";
import { STEP3B } from "./step3bConfig";
import { gameHoursElapsed, type TransitSpeed } from "./transit";
import { waterInstallation } from "./waterVisit";
import type { JobTravelState, WorkJobId } from "./storyTypes";
import type { GameState, TilePoint } from "./types";

export type TravelMode = "foot" | "horse" | "bakkie";

/**
 * Live frames set this so a day tick does not skip the visible trip.
 * Year sims and node tests leave it off and finish the trip in the day tick.
 */
let travelLive = false;

export function setTravelLive(live: boolean): void {
  travelLive = live;
}

export function simSkipsTravel(): boolean {
  return !travelLive;
}

export function speedKmh(mode: TravelMode): number {
  if (mode === "bakkie") return MOVEMENT_KMH.bakkie;
  if (mode === "horse") return MOVEMENT_KMH.horse;
  return MOVEMENT_KMH.footHerder;
}

export function travelVerb(mode: TravelMode): string {
  if (mode === "bakkie") return "Driving";
  if (mode === "horse") return "Riding";
  return "Walking";
}

/** Bakkie when it runs, otherwise a sound horse, otherwise on foot. */
export function travelModeFor(state: GameState): TravelMode {
  const broken = (state.story?.breaks ?? []).some((item) => item.kind === "bakkie");
  if (!broken) return "bakkie";
  const horse = (state.story?.horses ?? []).some((item) => !item.lame);
  if (horse) return "horse";
  return "foot";
}

export function pathLengthMetres(path: TilePoint[]): number {
  let metres = 0;
  for (let i = 1; i < path.length; i += 1) {
    metres += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  }
  return metres;
}

/** Point this many metres along a polyline. The ends are the path ends. */
export function pointAtMetres(path: TilePoint[], metres: number): TilePoint {
  if (path.length === 0) return { x: 0, y: 0 };
  if (path.length === 1 || metres <= 0) return { x: path[0].x, y: path[0].y };
  let left = metres;
  for (let i = 1; i < path.length; i += 1) {
    const from = path[i - 1];
    const to = path[i];
    const leg = Math.hypot(to.x - from.x, to.y - from.y);
    if (left <= leg || i === path.length - 1) {
      const t = leg <= 0 ? 1 : Math.min(1, left / leg);
      return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    }
    left -= leg;
  }
  const last = path[path.length - 1];
  return { x: last.x, y: last.y };
}

function dedupe(points: TilePoint[]): TilePoint[] {
  const out: TilePoint[] = [];
  for (const point of points) {
    const prev = out[out.length - 1];
    if (prev && Math.hypot(prev.x - point.x, prev.y - point.y) < 1.25) continue;
    out.push({ x: point.x, y: point.y });
  }
  return out;
}

function roadRoute(state: GameState, from: TilePoint, to: TilePoint): TilePoint[] | null {
  const road = state.road;
  if (!road || road.length < 2) return null;
  const nearest = (point: TilePoint) => {
    let index = 0;
    let best = Number.POSITIVE_INFINITY;
    for (let i = 0; i < road.length; i += 1) {
      const dist = Math.hypot(road[i].x - point.x, road[i].y - point.y);
      if (dist < best) {
        best = dist;
        index = i;
      }
    }
    return { index, dist: best };
  };
  const start = nearest(from);
  const end = nearest(to);
  if (start.dist > 450 && end.dist > 450) return null;
  const straight = Math.hypot(to.x - from.x, to.y - from.y);
  const lo = Math.min(start.index, end.index);
  const hi = Math.max(start.index, end.index);
  let along = 0;
  for (let i = lo + 1; i <= hi; i += 1) {
    along += Math.hypot(road[i].x - road[i - 1].x, road[i].y - road[i - 1].y);
  }
  const via = start.dist + along + end.dist;
  if (straight > 40 && via > straight * 1.35) return null;
  const slice = start.index <= end.index ? road.slice(start.index, end.index + 1) : road.slice(end.index, start.index + 1).reverse();
  return dedupe([from, ...slice, to]);
}

/** Farm road when it is not a long detour, otherwise gates or a straight line. */
export function routeBetween(state: GameState, from: TilePoint, to: TilePoint): TilePoint[] {
  if (Math.hypot(to.x - from.x, to.y - from.y) < 1) return dedupe([from, to]);
  return roadRoute(state, from, to) ?? planPersonPath(state, from, to);
}

export function routeThrough(state: GameState, from: TilePoint, stops: TilePoint[]): TilePoint[] {
  const points: TilePoint[] = [{ ...from }];
  let cursor = from;
  for (const stop of stops) {
    const leg = routeBetween(state, cursor, stop);
    for (let i = 1; i < leg.length; i += 1) points.push(leg[i]);
    cursor = stop;
  }
  const path = dedupe(points);
  if (path.length >= 2) return path;
  const last = stops[stops.length - 1] ?? from;
  return dedupe([from, last]);
}

/**
 * Windmill or pump, then the trough, for each water point.
 * The herd's own water is last so the round ends at the cattle.
 */
export function waterCheckStops(state: GameState, from: TilePoint): TilePoint[] {
  const points = [...(state.farmWaterPoints ?? [])];
  const herd = points.find((point) => point.servedCampIds.includes(state.herd.campId)) ?? null;
  const queue = points.filter((point) => point !== herd);
  const stops: TilePoint[] = [];
  let cursor = from;
  while (queue.length > 0) {
    let best = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < queue.length; i += 1) {
      const dist = Math.hypot(queue[i].trough.x - cursor.x, queue[i].trough.y - cursor.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    const next = queue.splice(best, 1)[0];
    const gear = waterInstallation(next, state.camps);
    if (gear.pump) stops.push({ x: gear.pump.x, y: gear.pump.y });
    stops.push({ x: gear.trough.x, y: gear.trough.y });
    cursor = gear.trough;
  }
  if (herd) {
    const gear = waterInstallation(herd, state.camps);
    if (gear.pump) stops.push({ x: gear.pump.x, y: gear.pump.y });
    stops.push({ x: gear.trough.x, y: gear.trough.y });
  }
  if (stops.length === 0) {
    const feature = state.features.find((item) => item.kind === "trough" || item.kind === "windmill" || item.kind === "solar_pump");
    if (feature) stops.push({ x: feature.x, y: feature.y });
    else {
      const camp = state.camps.find((item) => item.id === state.herd.campId);
      stops.push(camp ? { x: camp.anchor.x, y: camp.anchor.y } : { x: state.width / 2, y: state.height / 2 });
    }
  }
  return stops;
}

/** Metres this slice of real time is worth, at the ranch clock. A paused clock still counts. */
export function travelMetres(state: GameState, deltaMs: number, mode: TravelMode, config: GameConfig = CONFIG): number {
  if (deltaMs <= 0) return 0;
  const clock = state.clock;
  const speed = clock ? clock.speed : 1;
  const pace: TransitSpeed = speed >= 3 ? "x3" : speed >= 2 ? "x2" : "x1";
  const hours = gameHoursElapsed(state.date.hour, deltaMs, pace, 1, config);
  if (clock && clock.speed <= 0 && hours > 0) {
    const dayLength = clock.settings.dayLengthSeconds as DayLengthSeconds;
    clock.bankMs += hours * realMsPerGameHour(state.date.hour, dayLength);
  }
  return (hours * speedKmh(mode)) / config.transit.kmPerTile;
}

const PARK_CLEAR_KINDS = new Set(["windmill", "solar_pump", "reservoir", "trough", "lick_feeder"]);

/** A spot 16 m from the trough that is not on the tank, the mill, or the reservoir. */
export function parkBesideWater(state: GameState, trough: TilePoint): TilePoint {
  const blocks = state.features.filter((feature) => PARK_CLEAR_KINDS.has(feature.kind));
  let best = { x: trough.x + 16, y: trough.y + 10 };
  let bestClear = -1;
  for (let step = 0; step < 8; step += 1) {
    const angle = (step / 8) * Math.PI * 2;
    const spot = { x: trough.x + Math.cos(angle) * 16, y: trough.y + Math.sin(angle) * 16 };
    let clear = Math.hypot(trough.x - spot.x, trough.y - spot.y);
    for (const block of blocks) clear = Math.min(clear, Math.hypot(block.x - spot.x, block.y - spot.y));
    if (clear > bestClear) {
      bestClear = clear;
      best = spot;
    }
  }
  return best;
}

export function personTile(state: GameState, who: "farmer" | "farmhand"): TilePoint {
  const presence = who === "farmhand" ? state.story?.farmhandPresence : state.story?.farmerPresence;
  if (presence) return { x: presence.tileX, y: presence.tileY };
  if (who === "farmhand") return workerHouseForFarmhand(state) ?? mainHouseTile(state);
  return mainHouseTile(state);
}

export function placeTraveller(
  state: GameState,
  who: "farmer" | "farmhand",
  at: TilePoint,
  label: string,
  walking: boolean,
  job: WorkJobId | null,
): void {
  const story = state.story;
  if (!story) return;
  const blank = {
    tileX: at.x,
    tileY: at.y,
    targetTileX: at.x,
    targetTileY: at.y,
    activeJob: job,
    activityLabel: label,
    walkProgress: walking ? 0.4 : 1,
    atHome: false,
    onHerdingDuty: false,
  };
  if (who === "farmhand") {
    if (!story.farmhandPresence) story.farmhandPresence = blank;
    else {
      const presence = story.farmhandPresence;
      presence.tileX = at.x;
      presence.tileY = at.y;
      presence.targetTileX = at.x;
      presence.targetTileY = at.y;
      presence.activeJob = job;
      presence.activityLabel = label;
      presence.walkProgress = walking ? 0.4 : 1;
      presence.atHome = false;
    }
    return;
  }
  if (!story.farmerPresence) story.farmerPresence = blank;
  else {
    const presence = story.farmerPresence;
    presence.tileX = at.x;
    presence.tileY = at.y;
    presence.targetTileX = at.x;
    presence.targetTileY = at.y;
    presence.activeJob = job;
    presence.activityLabel = label;
    presence.walkProgress = walking ? 0.4 : 1;
    presence.atHome = false;
    presence.onHerdingDuty = false;
  }
}

export function actorTravelling(state: GameState, who: "farmer" | "farmhand"): boolean {
  const story = state.story;
  if (!story) return false;
  const loop = story.playerLoop;
  if (loop?.waterStatus === "walking" && (loop.waterActor ?? "farmer") === who) return true;
  const trip = story.jobTravel;
  if (trip && trip.who === who && trip.travelledM < trip.lengthM - 0.2) return true;
  const back = story.returnWalk;
  const herder = who === "farmhand" ? "piet" : "farmer";
  return Boolean(back && back.who === herder && back.progress < 1);
}

export type TravelRide = {
  who: "farmer" | "farmhand";
  mode: TravelMode;
  tile: TilePoint;
  heading: TilePoint;
};

/** Who is out on a job, and the vehicle, so the camera and the bakkie can follow. */
export function activeRide(state: GameState): TravelRide | null {
  const story = state.story;
  if (!story) return null;
  const loop = story.playerLoop;
  const waterOn = loop?.waterPath && loop.waterPath.length > 1 && (loop.waterStatus === "walking" || loop.waterStatus === "done" || loop.waterJustFinished);
  if (waterOn && loop?.waterPath) {
    const length = Math.max(1, loop.waterLengthM ?? pathLengthMetres(loop.waterPath));
    const travelled = loop.waterStatus === "walking" ? (loop.waterTravelledM ?? 0) : length;
    return {
      who: loop.waterActor ?? "farmer",
      mode: loop.waterMode ?? "foot",
      tile: pointAtMetres(loop.waterPath, travelled),
      heading: pointAtMetres(loop.waterPath, Math.min(length, travelled + 12)),
    };
  }
  const trip = story.jobTravel;
  if (!trip || trip.path.length < 2) return null;
  return {
    who: trip.who,
    mode: trip.mode,
    tile: pointAtMetres(trip.path, trip.travelledM),
    heading: pointAtMetres(trip.path, Math.min(trip.lengthM, trip.travelledM + 12)),
  };
}

/** One diesel charge for a bakkie job. The truck sprite follows the rider instead of a separate hop. */
export function noteBakkieTrip(state: GameState, job: WorkJobId): void {
  const story = state.story;
  if (!story) return;
  const run = story.bakkieRun;
  if (run && run.job === job && run.dieselLitres > 0) return;
  story.bakkieDieselLitresMonth = (story.bakkieDieselLitresMonth ?? 0) + STEP3B.dieselLitresPerVisibleRun;
  story.bakkieRun = {
    active: false,
    job,
    progress: 1,
    dieselLitres: STEP3B.dieselLitresPerVisibleRun,
    fromTile: null,
    toTile: null,
  };
}

function repairDestination(state: GameState, kind: string, ref: string): TilePoint {
  if (kind === "bakkie") return mainHouseTile(state);
  if (kind === "fence") {
    const camp = state.camps.find((item) => String(item.id) === ref) ?? state.camps[0];
    return camp ? { x: camp.anchor.x, y: camp.anchor.y } : mainHouseTile(state);
  }
  const point = state.farmWaterPoints?.find((item) => item.id === ref);
  if (point) {
    const gear = waterInstallation(point, state.camps);
    if (kind === "trough") return { x: gear.trough.x, y: gear.trough.y };
    if (kind === "reservoir" && gear.reservoir) return { x: gear.reservoir.x, y: gear.reservoir.y };
    if (gear.pump) return { x: gear.pump.x, y: gear.pump.y };
    return { ...point.tile };
  }
  return mainHouseTile(state);
}

export function buildRepairTrip(state: GameState, item: { id: string; kind: string; ref: string }): JobTravelState {
  const who = state.story?.farmhandPresence?.activeJob === "fix_fences" ? "farmhand" : "farmer";
  const from = personTile(state, who);
  const to = repairDestination(state, item.kind, item.ref);
  const path = routeBetween(state, from, to);
  const mode = travelModeFor(state);
  if (mode === "bakkie" && !simSkipsTravel()) noteBakkieTrip(state, "fix_fences");
  const trip: JobTravelState = {
    who,
    mode,
    job: "repair",
    path,
    travelledM: 0,
    lengthM: Math.max(1, pathLengthMetres(path)),
    repairId: item.id,
  };
  placeTraveller(state, who, path[0] ?? from, `${travelVerb(mode)} to the repair`, true, "fix_fences");
  return trip;
}

export function finishRepairNow(state: GameState, id: string): { ok: boolean; message: string } {
  const story = state.story;
  if (!story) return { ok: false, message: "Missing story." };
  const index = (story.breaks ?? []).findIndex((item) => item.id === id);
  const af = story.uiLang === "af";
  if (index < 0) return { ok: false, message: af ? "Niks om reg te maak nie." : "Nothing to repair." };
  const item = story.breaks![index];
  if (state.cashNad < item.repairNad) {
    return { ok: false, message: af ? "Nie genoeg geld vir die herstel nie." : "Not enough cash for the repair." };
  }
  state.cashNad -= item.repairNad;
  story.ledger.expenseNad += item.repairNad;
  story.repairsPaidThisMonth = (story.repairsPaidThisMonth ?? 0) + item.repairNad;
  story.breaks!.splice(index, 1);
  const price = formatNad(item.repairNad);
  const message = af ? `Reggemaak vir ${price}. Dit het 'n werksdag gevat.` : `Repaired for ${price}. It took a day's work.`;
  return { ok: true, message };
}

export function advanceJobTravel(state: GameState, deltaMs: number, config: GameConfig = CONFIG): void {
  const trip = state.story?.jobTravel;
  if (!trip || deltaMs <= 0 || trip.travelledM >= trip.lengthM) return;
  const metres = travelMetres(state, deltaMs, trip.mode, config);
  trip.travelledM = Math.min(trip.lengthM, trip.travelledM + metres);
  const at = pointAtMetres(trip.path, trip.travelledM);
  const arrived = trip.travelledM >= trip.lengthM - 0.2;
  const job = trip.job === "repair" ? "fix_fences" : trip.job;
  const label = arrived
    ? `${travelVerb(trip.mode)} done`
    : `${travelVerb(trip.mode)} to ${trip.job === "repair" ? "the repair" : trip.job.replaceAll("_", " ")}`;
  placeTraveller(state, trip.who, at, label, !arrived, job);
  if (!arrived || !state.story) return;
  trip.travelledM = trip.lengthM;
  if (trip.job === "repair" && trip.repairId) {
    const result = finishRepairNow(state, trip.repairId);
    state.story.jobTravel = null;
    state.story.lastDailyNote = result.message;
  }
}
