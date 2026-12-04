import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(repoRoot, "docs/screenshots/fix-batch3");
const base = "http://127.0.0.1:4173/?capture=1&offer=otjozondjupa-ranch";

function waitForServer(url, timeoutMs = 90000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const res = await fetch(url);
        if (res.ok || res.status === 200) return resolve();
      } catch {
        /* retry */
      }
      if (Date.now() - start > timeoutMs) reject(new Error(`Server not ready: ${url}`));
      else setTimeout(tick, 300);
    };
    tick();
  });
}

async function shot(page, name) {
  const file = path.join(outDir, name);
  await page.screenshot({ path: file });
  return file;
}

function watchConsole(page, bucket) {
  page.on("pageerror", (err) => bucket.push(`pageerror: ${err.message || err}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") bucket.push(`console: ${msg.text()}`);
  });
}

async function boot(page) {
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__farmCapture?.stepRanchDays && window.__farmCapture?.snapshot);
  await page.waitForTimeout(500);
}

async function kindOf(page) {
  return page.evaluate(() => window.__farmCapture.promptKind());
}

async function snap(page) {
  return page.evaluate(() => window.__farmCapture.snapshot());
}

async function handlePrompts(page, mode, shots, tag) {
  for (let turn = 0; turn < 8; turn += 1) {
    const kind = await kindOf(page);
    if (!kind) return;
    if (kind === "water-due") {
      if (mode === "ignore-water") {
        if (!shots.waterMiss) {
          await shot(page, `${tag}-water-miss.png`);
          shots.waterMiss = true;
        }
        await page.click("[data-act=water-skip]");
      } else if (!shots.waterWalk) {
        await page.click("[data-act=water-go]");
        await page.waitForTimeout(900);
        const walking = await kindOf(page);
        if (walking === "water-walking") await shot(page, `${tag}-water-walk.png`);
        await page.waitForFunction(
          () => window.__farmCapture.promptKind() === "water-done",
          { timeout: 6000 },
        ).catch(async () => {
          await page.evaluate(() => window.__farmCapture.finishWaterRound());
        });
        await shot(page, `${tag}-water-done.png`);
        shots.waterWalk = true;
        if ((await kindOf(page)) === "water-done") await page.click("[data-act=water-ok]");
      } else {
        await page.evaluate(() => window.__farmCapture.finishWaterRound());
        if ((await kindOf(page)) === "water-done") await page.click("[data-act=water-ok]");
      }
    } else if (kind === "water-walking") {
      await page.waitForTimeout(400);
    } else if (kind === "water-done") {
      await page.click("[data-act=water-ok]");
    } else if (kind === "lick") {
      const recommended = await page.evaluate(() => window.__farmCapture.prompt()?.recommended);
      const act = recommended === "winter_protein_urea" ? "lick-winter" : "lick-summer";
      await page.click(`[data-act=${act}]`);
    } else if (kind === "warning") {
      const text = await page.locator("#player-prompt-body").innerText();
      if (!shots.warning && /Cash covers/.test(text)) {
        await shot(page, `${tag}-warning.png`);
        shots.warning = text.replace(/\s+/g, " ").trim();
      }
      await page.click("[data-act=warn-ok]");
    } else {
      return;
    }
    await page.waitForTimeout(80);
  }
}

async function sellIfNeeded(page, mode) {
  if (mode === "never-sell") return;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const gap = await page.evaluate(() => window.__farmCapture.saleGap());
    if (gap <= 0) return;
    const sale = await page.evaluate(() => window.__farmCapture.suggestSale());
    if (!sale) return;
    await page.evaluate((offer) => window.__farmCapture.openSale(offer.stockClass, offer.count), sale);
    await page.click("#market-sell-btn");
    await page.waitForTimeout(150);
    const paid = await page.evaluate(() => window.__farmCapture.paySale());
    await page.evaluate(() => window.__farmCapture.closeMarket());
    if (!paid.paid) return;
  }
}

async function play(page, mode, tag) {
  const shots = { waterWalk: false, waterMiss: false, warning: null, aim: false, saleAim: false };
  const years = [];
  const trace = [];
  let gameOver = null;
  await boot(page);
  for (let guard = 0; guard < 100 && years.length < 2 && !gameOver; guard += 1) {
    await handlePrompts(page, mode, shots, tag);
    const before = await snap(page);
    if (!shots.aim && before.aim && !before.prompt) {
      await shot(page, `${tag}-aim.png`);
      shots.aim = before.aim;
    }
    if (!shots.saleAim && /before May/.test(before.aim) && !before.prompt) {
      await shot(page, `${tag}-sale-aim.png`);
      shots.saleAim = before.aim;
    }
    if (before.date.month === 4 && mode !== "never-sell") await sellIfNeeded(page, mode);
    if (before.phase === "yearEndReview" || before.phase === "gameOver") {
      /* recorded below if a step already landed there */
    }
    const stepped = await page.evaluate(
      (rotate) => window.__farmCapture.stepRanchDays(1, rotate ? "rotate" : "stay"),
      mode !== "stay",
    );
    trace.push({
      date: stepped.date,
      cash: Math.round(stepped.cash),
      condition: Math.round(stepped.condition * 10) / 10,
      head: stepped.head,
      phase: stepped.phase,
    });
    if (stepped.phase === "yearEndReview") {
      await page.waitForTimeout(200);
      const name = years.length === 0 ? `${tag}-year.png` : `${tag}-year2.png`;
      await shot(page, name);
      const card = await page.locator("#flow-yearend").innerText();
      years.push({
        file: name,
        card: card.replace(/\s+/g, " ").trim(),
        cash: Math.round(stepped.cash),
        condition: Math.round(stepped.condition * 10) / 10,
        head: stepped.head,
        date: stepped.date,
      });
      await page.click("#flow-yearend-continue");
      await page.waitForTimeout(200);
    } else if (stepped.phase === "gameOver") {
      await page.waitForTimeout(200);
      await shot(page, `${tag}-gameover.png`);
      const card = await page.locator("#flow-gameover").innerText();
      const failed = await snap(page);
      await page.click("#flow-gameover-reload");
      await page.waitForTimeout(300);
      const restored = await snap(page);
      await shot(page, `${tag}-reloaded.png`);
      gameOver = {
        card: card.replace(/\s+/g, " ").trim(),
        failed,
        restored,
      };
    }
  }
  const end = await snap(page);
  return { mode, tag, years, gameOver, end, shots, trace: trace.filter((_, index) => index % 3 === 0) };
}

async function main() {
  await mkdir(outDir, { recursive: true });
  const preview = spawn("npx", ["vite", "preview", "--host", "0.0.0.0", "--port", "4173", "--strictPort"], {
    cwd: repoRoot,
    stdio: "pipe",
    env: { ...process.env, VITE_BASE: "/" },
  });
  let previewLog = "";
  preview.stdout?.on("data", (chunk) => {
    previewLog += chunk.toString();
  });
  preview.stderr?.on("data", (chunk) => {
    previewLog += chunk.toString();
  });
  try {
    await waitForServer(base);
    const browser = await chromium.launch();
    const runs = [];
    const errors = [];
    const viewports = [
      { name: "desktop", width: 1280, height: 800 },
      { name: "phone", width: 390, height: 844 },
    ];
    const modes = ["careful", "never-sell", "ignore-water"];
    for (const viewport of viewports) {
      for (const mode of modes) {
        const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height } });
        const bucket = [];
        watchConsole(page, bucket);
        const tag = `${viewport.name}-${mode}`;
        const result = await play(page, mode, tag);
        result.errors = bucket.filter((line) => !line.includes("favicon"));
        runs.push(result);
        errors.push(...result.errors.map((line) => `${tag}: ${line}`));
        await page.close();
      }
    }
    await browser.close();
    await writeFile(path.join(outDir, "runs.json"), JSON.stringify({ runs, errors }, null, 2));
    if (errors.length) {
      console.error(errors.join("\n"));
    }
    for (const run of runs) {
      console.log(
        run.tag,
        "years",
        run.years.length,
        "end",
        run.end.date,
        "cash",
        run.end.cash,
        "cond",
        run.end.condition,
        "head",
        run.end.head,
        "phase",
        run.end.phase,
        "over",
        Boolean(run.gameOver),
      );
    }
  } finally {
    preview.kill("SIGTERM");
    if (previewLog.includes("error") && !preview.killed) console.error(previewLog.slice(-500));
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
