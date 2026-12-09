import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const root = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(root, "..");
const outDir = path.join(repoRoot, "screenshots", "playtest");
const port = 4176;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function waitForServer(url, timeoutMs = 60000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const res = await fetch(url);
        if (res.ok) return resolve();
      } catch {
        /* retry */
      }
      if (Date.now() - start > timeoutMs) reject(new Error(`Server not ready: ${url}`));
      else setTimeout(tick, 300);
    };
    tick();
  });
}

function dayKey(label) {
  const match = /^(\d+)\s+([A-Za-z]+)/.exec(label.trim());
  if (!match) return null;
  const month = MONTHS.indexOf(match[2]);
  if (month < 0) return null;
  return { day: Number(match[1]), month: month + 1, index: month * 31 + Number(match[1]) };
}

async function shot(page, name, notes) {
  const file = path.join(outDir, `${name}.png`);
  await page.screenshot({ path: file });
  notes.shots.push(name);
}

async function hud(page) {
  return page.evaluate(() => {
    const text = (id) => document.getElementById(id)?.textContent?.trim() ?? "";
    const visible = (id) => {
      const el = document.getElementById(id);
      return Boolean(el && !el.hidden && el.getClientRects().length > 0);
    };
    return {
      date: text("stat-date"),
      time: text("stat-time"),
      cash: text("stat-cash"),
      rain: text("stat-rain"),
      aim: text("aim-line"),
      promptTitle: visible("player-prompt") ? text("player-prompt-title") : "",
      promptBody: visible("player-prompt") ? text("player-prompt-body") : "",
      eventTitle: visible("event-card") ? text("event-title") : "",
      eventBody: visible("event-card") ? text("event-body") : "",
      tutorial: visible("flow-tutorial") ? text("flow-tutorial-title") : "",
      toast: visible("toast") ? text("toast") : "",
      hint: text("hint") || text("hud-hint") || "",
    };
  });
}

async function clickIf(page, selector) {
  const el = page.locator(selector).first();
  if (await el.isVisible().catch(() => false)) {
    await el.click().catch(() => {});
    return true;
  }
  return false;
}

async function dismissBlockers(page, preferWater) {
  if (await clickIf(page, "#flow-tutorial-skip")) return "tutorial-skip";
  if (await clickIf(page, "#event-dismiss")) return "event-ok";
  if (await clickIf(page, "#reading-card button, #letter-inbox-close")) return "letter";
  if (preferWater && (await clickIf(page, '#player-prompt button[data-act="water-go"]'))) return "water-go";
  if (await clickIf(page, '#player-prompt button[data-act="water-ok"]')) return "water-ok";
  if (await clickIf(page, '#player-prompt button[data-act="lick-winter"]')) return "lick";
  if (await clickIf(page, '#player-prompt button[data-act="warn-ok"]')) return "warn-ok";
  if (await clickIf(page, "#flow-yearend button, #flow-yearend .flow-btn")) return "year-end";
  return "";
}

async function wheel(page, deltaY, times) {
  const canvas = page.locator("canvas").first();
  const box = await canvas.boundingBox();
  if (!box) return;
  const x = box.x + box.width * 0.55;
  const y = box.y + box.height * 0.45;
  for (let i = 0; i < times; i += 1) {
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, deltaY);
  }
}

async function drag(page, dx, dy) {
  const canvas = page.locator("canvas").first();
  const box = await canvas.boundingBox();
  if (!box) return;
  const x = box.x + box.width * 0.5;
  const y = box.y + box.height * 0.5;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 12 });
  await page.mouse.up();
}

async function readSave(page) {
  return page.evaluate(() => {
    const raw = localStorage.getItem("farming-game-slot-0");
    if (!raw) return null;
    const data = JSON.parse(raw);
    const state = data.state;
    const features = state.features ?? [];
    const count = (kind) => features.filter((item) => item.kind === kind).length;
    return {
      date: state.date,
      cash: Math.round(state.cashNad),
      condition: Math.round(state.herd.condition * 10) / 10,
      head: state.herd.headCount,
      campId: state.herd.campId,
      houses: count("worker_house"),
      windmills: count("windmill"),
      solar: count("solar_pump"),
      troughs: count("trough"),
      horses: (state.story?.horses ?? []).map((horse) => horse.name),
      crew: (state.story?.crew ?? []).map((worker) => worker.name),
      breaks: (state.story?.breaks ?? []).map((item) => item.kind),
      water: state.story?.playerLoop?.waterStatus ?? null,
      waterDone: state.story?.playerLoop?.waterRoundsDone ?? 0,
      waterMissed: state.story?.playerLoop?.waterRoundsMissed ?? 0,
      farmer: state.story?.farmerPresence
        ? { x: Math.round(state.story.farmerPresence.tileX), y: Math.round(state.story.farmerPresence.tileY), label: state.story.farmerPresence.activityLabel }
        : null,
      farmhand: state.story?.farmhandPresence
        ? { x: Math.round(state.story.farmhandPresence.tileX), y: Math.round(state.story.farmhandPresence.tileY), label: state.story.farmhandPresence.activityLabel }
        : null,
      houseTiles: features.filter((item) => item.kind === "worker_house").map((item) => ({ x: item.x, y: item.y })),
    };
  });
}

async function main() {
  await mkdir(outDir, { recursive: true });
  const preview = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
    cwd: repoRoot,
    stdio: "ignore",
  });
  const notes = { shots: [], log: [], console: [], issues: [] };
  try {
    await waitForServer(`http://127.0.0.1:${port}/`);
    const browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: outDir, size: { width: 1280, height: 800 } } });
    const page = await context.newPage();
    page.setDefaultTimeout(90000);
    page.on("pageerror", (error) => notes.console.push(String(error)));
    page.on("console", (msg) => {
      if (msg.type() === "error") notes.console.push(msg.text());
    });
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "New game" }).click();
    await page.getByRole("button", { name: "Buy this farm" }).click();
    await page.locator("#picker-farmer-name").fill("Jannes");
    await page.getByRole("button", { name: "Start farming" }).click();
    await page.waitForSelector("#stat-date", { state: "attached", timeout: 90000 });
    await page.waitForSelector("#stat-date", { timeout: 90000 });
    await page.waitForTimeout(800);
    await dismissBlockers(page, false);
    await page.waitForTimeout(400);
    await shot(page, "01-start", notes);
    notes.log.push({ where: "start", ...(await hud(page)), save: await readSave(page) });

    await wheel(page, -120, 28);
    await page.waitForTimeout(300);
    await shot(page, "02-zoom-closest", notes);
    await wheel(page, 120, 55);
    await page.waitForTimeout(300);
    await shot(page, "03-zoom-furthest", notes);
    await wheel(page, -120, 27);
    await page.waitForTimeout(200);
    await shot(page, "04-zoom-mid", notes);

    await drag(page, -420, -220);
    await shot(page, "05-pan-a", notes);
    await drag(page, 640, 80);
    await shot(page, "06-pan-b", notes);
    await drag(page, -80, 420);
    await shot(page, "07-pan-c", notes);
    await drag(page, -400, -280);
    await shot(page, "08-pan-d", notes);

    await page.locator("#speed-x1").click();
    await dismissBlockers(page, true);
    await page.waitForTimeout(200);
    if (await clickIf(page, '#player-prompt button[data-act="water-go"]')) {
      for (let i = 0; i < 8; i += 1) {
        await page.waitForTimeout(700);
        await shot(page, `09-water-${i}`, notes);
      }
    } else {
      notes.issues.push("Water check button was not on screen at the start.");
      await shot(page, "09-water-missing", notes);
    }
    notes.log.push({ where: "after-water", ...(await hud(page)), save: await readSave(page) });

    await page.locator("#ranch-open").click();
    await page.waitForSelector("#ops-sheet:not([hidden])");
    await shot(page, "10-ops", notes);
    const buyLog = [];
    if (await clickIf(page, "#ops-build-house-btn")) {
      await clickIf(page, "#ops-spend-yes");
      buyLog.push("house");
    }
    await page.waitForTimeout(200);
    if (await clickIf(page, "#ops-hire-btn")) buyLog.push("hire");
    await page.waitForTimeout(200);
    if (await clickIf(page, "#ops-buy-horse")) buyLog.push("horse");
    await page.waitForTimeout(200);
    if (await clickIf(page, "#lever-solar-pay")) {
      await clickIf(page, "#ops-spend-yes");
      buyLog.push("solar");
    }
    await page.waitForTimeout(300);
    notes.log.push({ where: "bought", buys: buyLog, hud: await hud(page), save: await readSave(page) });
    await page.locator("#ops-close").click();
    await wheel(page, -120, 18);
    await page.waitForTimeout(400);
    await shot(page, "11-after-buys", notes);

    await page.locator("#speed-x3").click();
    const startHud = await hud(page);
    const startDay = dayKey(startHud.date);
    let lastKey = startHud.date;
    let advanced = 0;
    let stuck = 0;
    const seen = new Set([startHud.date]);
    const deadline = Date.now() + 22 * 60 * 1000;
    while (advanced < 14 && Date.now() < deadline) {
      const action = await dismissBlockers(page, true);
      if (await page.locator("#event-repair").isVisible().catch(() => false)) {
        await shot(page, `12-break-${advanced}`, notes);
        await page.locator("#event-repair").click();
        for (let i = 0; i < 6; i += 1) {
          await page.waitForTimeout(600);
          await shot(page, `13-repair-${advanced}-${i}`, notes);
        }
      }
      if (action === "water-go") {
        for (let i = 0; i < 5; i += 1) {
          await page.waitForTimeout(600);
          await shot(page, `14-water-day-${advanced}-${i}`, notes);
        }
      }
      await page.waitForTimeout(4000);
      const now = await hud(page);
      if (now.date !== lastKey) {
        advanced += 1;
        lastKey = now.date;
        seen.add(now.date);
        stuck = 0;
        if (advanced % 3 === 0) {
          await shot(page, `15-day-${String(advanced).padStart(2, "0")}`, notes);
          notes.log.push({ where: `day-${advanced}`, ...now, save: await readSave(page) });
        }
      } else {
        stuck += 1;
        if (stuck === 8) {
          notes.issues.push(`Clock looked stuck on ${now.date} ${now.time}. Prompt: ${now.promptTitle}. Event: ${now.eventTitle}. Tutorial: ${now.tutorial}.`);
          await shot(page, `16-stuck-${advanced}`, notes);
        }
      }
      if (/nan|infinity|undefined/i.test(`${now.cash} ${now.aim} ${now.time} ${now.date}`)) {
        notes.issues.push(`Bad HUD text on ${now.date}: ${now.cash} ${now.time} ${now.aim}`);
      }
    }
    await shot(page, "17-two-weeks", notes);
    const beforeReload = await readSave(page);
    notes.log.push({ where: "before-reload", hud: await hud(page), save: beforeReload, daysSeen: [...seen], advanced });

    await page.locator("#speed-pause").click();
    await page.waitForTimeout(1200);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForSelector("#stat-date", { timeout: 30000 });
    await page.waitForTimeout(1000);
    await dismissBlockers(page, false);
    await shot(page, "18-reloaded", notes);
    const afterReload = await readSave(page);
    notes.log.push({ where: "after-reload", hud: await hud(page), save: afterReload });
    if (beforeReload && afterReload) {
      if (afterReload.date.day !== beforeReload.date.day || afterReload.date.month !== beforeReload.date.month) {
        notes.issues.push(`Reload date changed from ${beforeReload.date.day}/${beforeReload.date.month} to ${afterReload.date.day}/${afterReload.date.month}.`);
      }
      if (afterReload.houses !== beforeReload.houses) notes.issues.push(`Worker houses changed on reload: ${beforeReload.houses} then ${afterReload.houses}.`);
      if (afterReload.horses.join() !== beforeReload.horses.join()) notes.issues.push("Horse list changed on reload.");
      if (Math.abs(afterReload.cash - beforeReload.cash) > 5) notes.issues.push(`Cash changed on reload: ${beforeReload.cash} then ${afterReload.cash}.`);
    }
    if (startDay) notes.log.push({ startDay });

    await context.close();
    await browser.close();
    await writeFile(path.join(outDir, "playtest.json"), JSON.stringify(notes, null, 2));
    console.log(JSON.stringify({ advanced, issues: notes.issues, buys: notes.log.find((row) => row.where === "bought"), days: [...seen], console: notes.console.slice(0, 12) }, null, 2));
  } finally {
    preview.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
