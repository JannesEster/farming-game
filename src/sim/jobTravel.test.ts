import { afterEach, describe, expect, it } from "vitest";
import { realMsPerGameHour } from "./clock";
import { CONFIG, MOVEMENT_KMH } from "./config";
import { forceBreak, repairBreak } from "./depth2";
import { payForSolarUpgrade } from "./levers";
import { formatNad } from "./format";
import {
  advanceJobTravel,
  pointAtMetres,
  setTravelLive,
  speedKmh,
  type TravelMode,
} from "./jobTravel";
import { pumpWaterRound, startWaterRound } from "./playerLoop";
import { createGame } from "./simulation";
import { hireFarmhand } from "./workers";
import { setWorkPriority, tickFarmhandWorld } from "./workGrid";

afterEach(() => {
  setTravelLive(false);
});

describe("job travel", () => {
  it("puts a paid solar pump on the windmill nearest the house", () => {
    const state = createGame(80);
    const mills = state.features.filter((feature) => feature.kind === "windmill");
    expect(mills.length).toBeGreaterThan(0);
    const paid = payForSolarUpgrade(state);
    expect(paid.ok).toBe(true);
    expect(state.features.some((feature) => feature.kind === "solar_pump")).toBe(true);
    expect(state.features.filter((feature) => feature.kind === "windmill")).toHaveLength(mills.length - 1);
    const pump = state.features.find((feature) => feature.kind === "solar_pump");
    const nearest = (state.farmWaterPoints ?? []).reduce<{ dist: number; pump: string } | null>((best, point) => {
      if (!pump) return best;
      const dist = Math.hypot(point.tile.x - pump.x, point.tile.y - pump.y);
      return !best || dist < best.dist ? { dist, pump: point.pump } : best;
    }, null);
    if (nearest && nearest.dist < 80) expect(nearest.pump).toBe("solar");
  });

  it("samples a route at the start, the middle, and the end", () => {
    const path = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 400 },
    ];
    const start = pointAtMetres(path, 0);
    const mid = pointAtMetres(path, 700);
    const end = pointAtMetres(path, 1400);
    expect(start).toEqual({ x: 0, y: 0 });
    expect(mid.x).toBeCloseTo(700, 5);
    expect(mid.y).toBeCloseTo(0, 5);
    expect(end).toEqual({ x: 1000, y: 400 });
    expect(mid.x).toBeGreaterThan(start.x);
    expect(mid.x).toBeLessThan(end.x);
    expect(Math.hypot(mid.x - start.x, mid.y - start.y)).toBeGreaterThan(100);
    expect(Math.hypot(end.x - mid.x, end.y - mid.y)).toBeGreaterThan(100);
  });

  it("moves the water checker through points between home and the trough", () => {
    setTravelLive(true);
    const state = createGame(80);
    state.date = { ...state.date, hour: 10 };
    const started = startWaterRound(state);
    expect(started.ok).toBe(true);
    const loop = state.story?.playerLoop;
    const farmer = state.story?.farmerPresence;
    if (!loop?.waterPath || !farmer) throw new Error("missing water path");
    const length = loop.waterLengthM ?? 0;
    expect(length).toBeGreaterThan(80);
    const mode = (loop.waterMode ?? "foot") as TravelMode;
    const start = pointAtMetres(loop.waterPath, 0);
    const middle = pointAtMetres(loop.waterPath, length * 0.5);
    const end = pointAtMetres(loop.waterPath, length);
    expect(Math.hypot(middle.x - start.x, middle.y - start.y)).toBeGreaterThan(20);
    expect(Math.hypot(end.x - middle.x, end.y - middle.y)).toBeGreaterThan(20);

    const seen = [{ x: farmer.tileX, y: farmer.tileY }];
    let guard = 0;
    while ((loop.waterTravelledM ?? 0) < length * 0.45 && guard < 40) {
      pumpWaterRound(state, 80);
      seen.push({ x: farmer.tileX, y: farmer.tileY });
      guard += 1;
    }
    expect(loop.waterStatus).toBe("walking");
    expect(seen.length).toBeGreaterThan(2);
    const step = Math.hypot(seen[1].x - seen[0].x, seen[1].y - seen[0].y);
    const msPerHour = realMsPerGameHour(10, 240);
    const hours = 80 / msPerHour;
    const expected = (hours * speedKmh(mode)) / CONFIG.transit.kmPerTile;
    expect(step).toBeGreaterThan(expected * 0.5);
    expect(step).toBeLessThan(expected * 1.5);
    expect(step).toBeLessThan(length * 0.5);
    const now = seen[seen.length - 1];
    expect((loop.waterTravelledM ?? 0) / length).toBeGreaterThan(0.4);
    expect((loop.waterTravelledM ?? 0) / length).toBeLessThan(0.7);
    expect(Math.hypot(now.x - end.x, now.y - end.y)).toBeGreaterThan(40);
    const onPath = pointAtMetres(loop.waterPath, loop.waterTravelledM ?? 0);
    expect(Math.hypot(now.x - onPath.x, now.y - onPath.y)).toBeLessThan(2);
    expect(MOVEMENT_KMH[mode === "foot" ? "footHerder" : mode]).toBe(speedKmh(mode));
  });

  it("walks a fence job through intermediate ground instead of jumping", () => {
    setTravelLive(true);
    const state = createGame(3300);
    state.date = { ...state.date, hour: 10 };
    hireFarmhand(state);
    setWorkPriority(state, "fix_fences", 3);
    tickFarmhandWorld(state);
    const presence = state.story?.farmhandPresence;
    const trip = state.story?.jobTravel;
    if (!presence || !trip) throw new Error("missing farmhand trip");
    expect(trip.job).toBe("fix_fences");
    expect(trip.lengthM).toBeGreaterThan(30);
    const start = { x: presence.tileX, y: presence.tileY };
    advanceJobTravel(state, 80);
    const mid = { x: presence.tileX, y: presence.tileY };
    const moved = Math.hypot(mid.x - start.x, mid.y - start.y);
    expect(moved).toBeGreaterThan(1);
    expect(moved).toBeLessThan(trip.lengthM * 0.5);
    expect(trip.travelledM).toBeLessThan(trip.lengthM);
    const onPath = pointAtMetres(trip.path, trip.travelledM);
    expect(Math.hypot(mid.x - onPath.x, mid.y - onPath.y)).toBeLessThan(2);
  });

  it("pays a repair when the actor arrives, and straight away when nobody is watching", () => {
    const watched = createGame(48);
    watched.date = { ...watched.date, hour: 10 };
    const point = watched.farmWaterPoints?.[0];
    if (!point) throw new Error("expected a water point");
    const item = forceBreak(watched, "windmill", point.id);
    const cash = watched.cashNad;
    setTravelLive(true);
    const started = repairBreak(watched, item.id);
    expect(started.ok).toBe(true);
    expect(started.message).toContain("On the way");
    expect(watched.cashNad).toBe(cash);
    expect(watched.story?.breaks?.some((row) => row.id === item.id)).toBe(true);
    const who = watched.story?.jobTravel?.who ?? "farmer";
    const presence = who === "farmhand" ? watched.story?.farmhandPresence : watched.story?.farmerPresence;
    if (!presence || !watched.story?.jobTravel) throw new Error("missing repair trip");
    const origin = { x: presence.tileX, y: presence.tileY };
    const samples = [{ ...origin }];
    for (let i = 0; i < 6 && watched.story.breaks?.some((row) => row.id === item.id); i += 1) {
      advanceJobTravel(watched, 100);
      samples.push({ x: presence.tileX, y: presence.tileY });
    }
    expect(Math.hypot(samples[1].x - samples[0].x, samples[1].y - samples[0].y)).toBeGreaterThan(1);
    let guard = 0;
    while (watched.story.breaks?.some((row) => row.id === item.id) && guard < 8) {
      advanceJobTravel(watched, 4000);
      guard += 1;
    }
    expect(watched.story.breaks?.some((row) => row.id === item.id)).toBe(false);
    expect(watched.cashNad).toBeCloseTo(cash - item.repairNad, 5);

    setTravelLive(false);
    const quiet = createGame(49);
    const quietPoint = quiet.farmWaterPoints?.[0];
    if (!quietPoint) throw new Error("expected a water point");
    const quietItem = forceBreak(quiet, "windmill", quietPoint.id);
    const quietCash = quiet.cashNad;
    const fixed = repairBreak(quiet, quietItem.id);
    expect(fixed.ok).toBe(true);
    expect(fixed.message).toContain(formatNad(quietItem.repairNad));
    expect(quiet.story?.breaks?.some((row) => row.id === quietItem.id)).toBe(false);
    expect(quiet.cashNad).toBeCloseTo(quietCash - quietItem.repairNad, 5);
  });
});
