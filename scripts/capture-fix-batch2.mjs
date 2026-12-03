import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(repoRoot, "docs/screenshots/fix-batch2");
const base = "http://127.0.0.1:4173/?capture=1&offer=otjozondjupa-ranch";

function waitForServer(url, timeoutMs = 90000) {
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

function overlaps(a, b) {
  if (!a || !b || a.width < 2 || b.width < 2 || a.height < 2 || b.height < 2) return false;
  return a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
}

async function boxes(page, selectors) {
  return page.evaluate((names) => {
    const read = (selector) => {
      const el = document.querySelector(selector);
      if (!el || el.hidden || el.getAttribute("hidden") !== null) return null;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return null;
      const r = el.getBoundingClientRect();
      return {
        selector,
        top: r.top,
        left: r.left,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
        text: (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 240),
        bg: style.backgroundColor,
        opacity: style.opacity,
      };
    };
    const out = {};
    for (const name of names) out[name] = read(name);
    return out;
  }, selectors);
}

function inView(box, height) {
  return box && box.top >= -1 && box.bottom <= height + 1 && box.height > 8;
}

function watchConsole(page, bucket) {
  page.on("pageerror", (err) => bucket.push(`pageerror: ${err.message || err}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") bucket.push(`console: ${msg.text()}`);
  });
}

async function boot(page) {
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__farmCapture?.stepRanchDays);
  await page.waitForTimeout(400);
}

async function shot(page, name) {
  const file = path.join(outDir, name);
  await page.screenshot({ path: file });
  return file;
}

async function uiPass(page, viewport) {
  const tag = viewport.name;
  await page.click("#menu-overflow");
  await page.waitForTimeout(200);
  const menu = await boxes(page, ["#overflow-menu", "#year-line", "#daily-goal-strip", "#market-open"]);
  if (!menu["#overflow-menu"]) throw new Error(`${tag} menu did not open`);
  if (overlaps(menu["#overflow-menu"], menu["#year-line"]) || overlaps(menu["#overflow-menu"], menu["#daily-goal-strip"])) {
    throw new Error(`${tag} menu sits on a status banner ${JSON.stringify(menu)}`);
  }
  const bg = menu["#overflow-menu"].bg;
  if (/rgba\([^)]*,\s*0?\.\d+\)/.test(bg) || Number(menu["#overflow-menu"].opacity) < 1) {
    throw new Error(`${tag} menu is not opaque: ${bg}`);
  }
  await shot(page, `${tag}-menu.png`);

  await page.click("#market-open");
  await page.waitForSelector("#market-sheet:not([hidden])");
  await page.selectOption("#market-class", "pregnant_heifer");
  await page.fill("#market-count", "2");
  await page.click("#market-sell-btn");
  await page.waitForTimeout(200);
  const market = await boxes(page, [
    "#market-sheet",
    "#market-class-name",
    "#market-class",
    "#market-quote",
    "#market-status",
    "#market-worker",
    "#market-sell-btn",
    ".market-actions",
    ".minimap",
    ".herd-locator",
    "#year-line",
    "#daily-goal-strip",
  ]);
  const quote = market["#market-quote"]?.text ?? "";
  const status = market["#market-status"]?.text ?? "";
  if (!/pregnant heifers/i.test(quote) && !/pregnant heifers/i.test(status)) {
    throw new Error(`${tag} refused sale did not name the class: ${quote} | ${status}`);
  }
  if (!/no pregnant heifers|have \d+ pregnant heifers/i.test(`${quote} ${status}`)) {
    throw new Error(`${tag} refused sale did not say how many: ${quote} | ${status}`);
  }
  const sheetBox = market["#market-sheet"];
  if (!inView(market["#market-class-name"], viewport.height) || market["#market-class-name"].top < sheetBox.top - 1) {
    throw new Error(`${tag} sale class is off screen ${JSON.stringify(market["#market-class-name"])}`);
  }
  if (overlaps(market["#market-class-name"], market[".minimap"])) {
    throw new Error(`${tag} sale class is under the minimap`);
  }
  if (market[".herd-locator"] && overlaps(market[".herd-locator"], market["#market-quote"])) {
    throw new Error(`${tag} herd chip covers the market quote`);
  }
  if (overlaps(market["#market-sheet"], market["#year-line"]) || overlaps(market["#market-sheet"], market["#daily-goal-strip"])) {
    throw new Error(`${tag} market sheet overlaps a status banner ${JSON.stringify(market)}`);
  }
  const worker = market["#market-worker"];
  if (
    !worker ||
    !inView(worker, viewport.height) ||
    overlaps(worker, market[".market-actions"]) ||
    worker.top < sheetBox.top - 1 ||
    worker.bottom > sheetBox.bottom + 1
  ) {
    throw new Error(`${tag} farmhand text is cut off ${JSON.stringify({ worker, actions: market[".market-actions"], sheet: sheetBox })}`);
  }
  if (!inView(market["#market-sell-btn"], viewport.height)) {
    throw new Error(`${tag} confirm sale is off screen ${JSON.stringify(market["#market-sell-btn"])}`);
  }
  if (!inView(market["#market-quote"], viewport.height) || overlaps(market["#market-quote"], market["#market-sell-btn"])) {
    throw new Error(`${tag} sale message is under the button ${JSON.stringify({ quote: market["#market-quote"], sell: market["#market-sell-btn"] })}`);
  }
  if (status && quote.includes(status)) {
    throw new Error(`${tag} refused sale is printed twice: ${quote} || ${status}`);
  }
  await shot(page, `${tag}-market-refused.png`);
  await page.click("#market-close");

  await page.click("#ranch-open");
  await page.waitForSelector("#ops-sheet:not([hidden])");
  await page.waitForTimeout(200);
  const ops = await boxes(page, [
    "#ops-sheet",
    "#work-grid",
    "#ops-lick-field",
    "#lever-lick",
    "#ops-july",
    ".minimap",
    "#year-line",
    "#daily-goal-strip",
  ]);
  if (!inView(ops["#work-grid"], viewport.height) || !inView(ops["#lever-lick"], viewport.height)) {
    throw new Error(`${tag} jobs or lick are not on screen ${JSON.stringify(ops)}`);
  }
  if (overlaps(ops["#work-grid"], ops[".minimap"]) || overlaps(ops["#lever-lick"], ops[".minimap"])) {
    throw new Error(`${tag} jobs or lick sit under the minimap ${JSON.stringify(ops)}`);
  }
  if (overlaps(ops["#work-grid"], ops["#year-line"]) || overlaps(ops["#lever-lick"], ops["#year-line"])) {
    throw new Error(`${tag} jobs or lick sit on the season bar`);
  }
  if (overlaps(ops["#ops-sheet"], ops["#year-line"]) || overlaps(ops["#ops-sheet"], ops["#daily-goal-strip"])) {
    throw new Error(`${tag} ranch sheet overlaps a status banner ${JSON.stringify(ops)}`);
  }
  if (!/Check water above Off/.test(ops["#ops-july"]?.text ?? "")) {
    throw new Error(`${tag} ranch sheet does not explain the water job: ${ops["#ops-july"]?.text}`);
  }
  await shot(page, `${tag}-ops.png`);

  await page.click("#ops-build-house-btn");
  await page.waitForSelector("#ops-spend-confirm:not([hidden])");
  const confirm = await boxes(page, ["#ops-spend-text"]);
  const confirmText = confirm["#ops-spend-text"]?.text ?? "";
  if (!/Pay -?N\$[\d,]+ for the worker house/.test(confirmText) || !/Cash after that is -?N\$[\d,]+/.test(confirmText)) {
    throw new Error(`${tag} house confirm missing cost or cash after: ${confirmText}`);
  }
  await shot(page, `${tag}-house-confirm.png`);
  await page.click("#ops-spend-no");
  await page.click("#lever-solar-pay");
  await page.waitForSelector("#ops-spend-confirm:not([hidden])");
  const solar = await boxes(page, ["#ops-spend-text"]);
  const solarText = solar["#ops-spend-text"]?.text ?? "";
  if (!/solar pump/.test(solarText) || !/Cash after/.test(solarText)) {
    throw new Error(`${tag} solar confirm missing cost or cash after: ${solarText}`);
  }
  await shot(page, `${tag}-solar-confirm.png`);
  await page.click("#ops-spend-no");
  await page.click("#ops-close");
}

async function readRain(page) {
  return page.evaluate(() => {
    const book = document.getElementById("rain-book");
    return {
      chip: document.getElementById("stat-rain")?.textContent ?? "",
      year: document.getElementById("year-line")?.textContent ?? "",
      book: document.getElementById("rain-book-yesterday")?.textContent ?? "",
      bookOpen: book ? !book.hidden : false,
      season: window.__farmCapture?.stepRanchDays ? null : null,
    };
  });
}

async function yearPass(page, viewport, mode) {
  const tag = viewport.name;
  await boot(page);
  const lettersButton = await page.$("#letter-inbox");
  if (!lettersButton || !(await lettersButton.isVisible())) {
    throw new Error(`${tag} ${mode} July jobs letter is not on screen`);
  }
  await page.click("#letter-inbox");
  const letterText = (await page.textContent("#letter-inbox-list")) ?? "";
  if (!/before May/.test(letterText) || !/Check water/.test(letterText) || !/earns/.test(letterText)) {
    throw new Error(`${tag} ${mode} July letter does not explain the jobs: ${letterText}`);
  }
  await page.click("#letter-inbox-close");
  let snap = null;
  for (let i = 0; i < 24; i += 1) {
    snap = await page.evaluate((play) => window.__farmCapture.stepRanchDays(1, play), mode);
    if (snap.date.month === 2) break;
  }
  await page.click("#stat-rain");
  await page.waitForTimeout(200);
  const rain = await readRain(page);
  const season = Math.round(snap.seasonRainMm);
  if (!rain.year.includes(`Season ${season} mm`)) {
    throw new Error(`${tag} ${mode} year line does not match season rain ${season}: ${rain.year}`);
  }
  if (!rain.book.includes(`Season total ${season} mm`)) {
    throw new Error(`${tag} ${mode} rain book does not match season rain ${season}: ${rain.book}`);
  }
  if (snap.todayRainMm <= 0 && season > 0 && rain.chip !== `${season} mm`) {
    throw new Error(`${tag} ${mode} rain chip ${rain.chip} does not match season ${season}`);
  }
  if (snap.todayRainMm > 0 && !rain.chip.includes("mm")) {
    throw new Error(`${tag} ${mode} rain chip hid today's rain: ${rain.chip}`);
  }
  await shot(page, `${tag}-${mode}-rain.png`);
  await page.click("#rain-book-close");

  for (let i = 0; i < 30; i += 1) {
    if (snap.date.month === 6 && snap.date.day >= 3) break;
    if (snap.phase === "yearEndReview" || snap.phase === "gameOver") break;
    snap = await page.evaluate((play) => window.__farmCapture.stepRanchDays(1, play), mode);
  }
  await page.evaluate(() => window.__farmCapture.selectHerd());
  await page.waitForTimeout(200);
  await shot(page, `${tag}-${mode}-june.png`);
  const june = await page.evaluate(() => ({
    grass: document.getElementById("grass-value")?.textContent ?? "",
    condition: document.getElementById("condition-value")?.textContent ?? "",
    left: document.getElementById("herd-left")?.textContent ?? "",
    year: document.getElementById("year-line")?.textContent ?? "",
  }));

  if (snap.phase !== "yearEndReview") {
    snap = await page.evaluate((play) => window.__farmCapture.stepRanchDays(6, play), mode);
  }
  await page.waitForTimeout(300);
  const card = await page.evaluate(() => ({
    phase: window.__farmCapture ? document.getElementById("flow-yearend")?.hidden === false : false,
    rating: document.getElementById("flow-yearend-rating")?.textContent ?? "",
    score: document.getElementById("flow-yearend-score")?.textContent ?? "",
    body: document.getElementById("flow-yearend-goals")?.textContent ?? "",
    miles: document.getElementById("flow-yearend-milestones")?.textContent ?? "",
    gameOver: document.getElementById("flow-gameover")?.hidden === false,
    gameOverTitle: document.getElementById("flow-gameover-title")?.textContent ?? "",
  }));
  if (card.gameOver) throw new Error(`${tag} ${mode} ended in game over: ${card.gameOverTitle}`);
  if (!card.phase) throw new Error(`${tag} ${mode} year card did not open. phase ${snap.phase}`);
  if (/N\$-/.test(card.body)) throw new Error(`${tag} ${mode} money sign is in the wrong place: ${card.body}`);
  if (!/Done\.|Missed\./.test(card.miles ?? "")) {
    throw new Error(`${tag} ${mode} milestones are not plain: ${card.miles}`);
  }
  if (/[·✓]/.test(card.miles ?? "")) {
    throw new Error(`${tag} ${mode} milestones still use a dot prefix: ${card.miles}`);
  }
  if (!/Rain this year \d+ mm/.test(card.body)) throw new Error(`${tag} ${mode} year card has no rain: ${card.body}`);
  const closed = Math.round(snap.closedSeasonRainMm ?? -1);
  if (!card.body.includes(`Rain this year ${closed} mm`)) {
    throw new Error(`${tag} ${mode} year card rain ${card.body} != closed ${closed}`);
  }
  if (closed < 287 || closed > 548) {
    throw new Error(`${tag} ${mode} season rain ${closed} mm is outside the census span 287 to 548`);
  }
  const scoreNum = Number((card.score.match(/\d+/) || [])[0]);
  if (mode === "rotate" && (scoreNum < 75 || !/Thriving/.test(card.rating))) {
    throw new Error(`${tag} rotate scored ${card.score} ${card.rating}, wanted Thriving`);
  }
  if (mode === "stay" && (scoreNum >= 50 || !/Struggling/.test(card.rating))) {
    throw new Error(`${tag} stay scored ${card.score} ${card.rating}, wanted Struggling`);
  }
  await shot(page, `${tag}-${mode}-year.png`);

  await page.click("#flow-yearend-continue");
  await page.waitForTimeout(200);
  let second = { phase: "playing" };
  for (let i = 0; i < 40; i += 1) {
    if (second.phase === "yearEndReview" || second.phase === "gameOver") break;
    second = await page.evaluate((play) => window.__farmCapture.stepRanchDays(3, play), mode);
  }
  await page.waitForTimeout(200);
  const secondCard = await page.evaluate(() => ({
    phase: document.getElementById("flow-yearend")?.hidden === false,
    rating: document.getElementById("flow-yearend-rating")?.textContent ?? "",
    score: document.getElementById("flow-yearend-score")?.textContent ?? "",
    body: document.getElementById("flow-yearend-goals")?.textContent ?? "",
    miles: document.getElementById("flow-yearend-milestones")?.textContent ?? "",
    season: document.getElementById("flow-yearend-season")?.textContent ?? "",
    gameOver: document.getElementById("flow-gameover")?.hidden === false,
    gameOverTitle: document.getElementById("flow-gameover-title")?.textContent ?? "",
    gameOverBody: document.getElementById("flow-gameover-body")?.textContent ?? "",
  }));
  await shot(page, `${tag}-${mode}-year2.png`);
  return { snap, rain, june, card, second, secondCard };
}

async function main() {
  await mkdir(outDir, { recursive: true });
  const build = spawn("npm", ["run", "build"], { cwd: repoRoot, stdio: "inherit" });
  const buildCode = await new Promise((resolve) => build.on("close", resolve));
  if (buildCode !== 0) process.exit(buildCode ?? 1);

  const preview = spawn("npm", ["run", "preview"], { cwd: repoRoot, stdio: "ignore" });
  const runs = {};
  try {
    await waitForServer("http://127.0.0.1:4173/");
    const browser = await chromium.launch();
    const consoleErrors = [];
    for (const viewport of [
      { name: "desktop", width: 1280, height: 800 },
      { name: "phone", width: 390, height: 844 },
    ]) {
      const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height } });
      watchConsole(page, consoleErrors);
      await boot(page);
      await uiPass(page, viewport);
      await page.close();

      for (const mode of ["stay", "rotate"]) {
        const runPage = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height } });
        watchConsole(runPage, consoleErrors);
        const result = await yearPass(runPage, viewport, mode);
        runs[`${viewport.name}-${mode}`] = {
          date: result.snap.date,
          condition: result.snap.condition,
          head: result.snap.head,
          cash: result.snap.cash,
          grass: result.snap.grass,
          grassPct: result.snap.grassPct,
          camp: result.snap.campName,
          daysLeft: result.snap.daysLeft,
          seasonRainMm: result.snap.seasonRainMm,
          closedSeasonRainMm: result.snap.closedSeasonRainMm,
          moves: result.snap.moves,
          phase: result.snap.phase,
          june: result.june,
          score: result.card.score,
          rating: result.card.rating,
          card: result.card.body.replace(/\s+/g, " ").trim(),
          miles: (result.card.miles ?? "").replace(/\s+/g, " ").trim(),
          rainChip: result.rain.chip,
          rainYear: result.rain.year,
          rainBook: result.rain.book,
          year2: {
            phase: result.second.phase,
            date: result.second.date,
            cash: result.second.cash,
            condition: result.second.condition,
            head: result.second.head,
            closedSeasonRainMm: result.second.closedSeasonRainMm ?? null,
            card: result.secondCard,
          },
        };
        console.log(viewport.name, mode, result.card.score, "cond", result.snap.condition, "grass", result.snap.grassPct, "rain", result.snap.closedSeasonRainMm, "year2", result.second.phase, result.secondCard.gameOverTitle);
        await runPage.close();
      }
    }
    await browser.close();
    runs.console = consoleErrors;
    await writeFile(path.join(outDir, "runs.json"), JSON.stringify(runs, null, 2));
    const serious = consoleErrors.filter((line) => /pageerror|Cannot read|is not a function|undefined/.test(line));
    if (serious.length) {
      throw new Error(`Console errors:\n${serious.join("\n")}`);
    }
    console.log("Saved", outDir);
  } finally {
    preview.kill("SIGTERM");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
