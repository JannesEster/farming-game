import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(repoRoot, "docs/screenshots/fix-batch4");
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
  await page.waitForTimeout(400);
}

async function kindOf(page) {
  return page.evaluate(() => window.__farmCapture.promptKind());
}

async function snap(page) {
  return page.evaluate(() => window.__farmCapture.snapshot());
}

async function payOpenSale(page, offer) {
  if (!offer || offer.count < 1) return false;
  await page.evaluate((line) => window.__farmCapture.openSale(line.stockClass, line.count), offer);
  const button = page.locator("#market-sell-btn");
  if ((await button.count()) === 0) {
    await page.evaluate(() => window.__farmCapture.closeMarket());
    return false;
  }
  await button.click();
  await page.waitForTimeout(120);
  const paid = await page.evaluate(() => window.__farmCapture.paySale());
  await page.evaluate(() => window.__farmCapture.closeMarket());
  return Boolean(paid.paid);
}

async function handlePrompts(page, shots, tag) {
  for (let turn = 0; turn < 8; turn += 1) {
    const kind = await kindOf(page);
    if (!kind) return;
    if (kind === "water-due") {
      if (!shots.waterWalk) {
        await page.click("[data-act=water-go]");
        await page.waitForTimeout(700);
        const walking = await kindOf(page);
        if (walking === "water-walking") await shot(page, `${tag}-water-walk.png`);
        await page.waitForFunction(() => window.__farmCapture.promptKind() === "water-done", { timeout: 6000 }).catch(async () => {
          await page.evaluate(() => window.__farmCapture.finishWaterRound());
        });
        await shot(page, `${tag}-trough.png`);
        shots.waterWalk = true;
        if ((await kindOf(page)) === "water-done") await page.click("[data-act=water-ok]");
      } else {
        await page.evaluate(() => window.__farmCapture.finishWaterRound());
        if ((await kindOf(page)) === "water-done") await page.click("[data-act=water-ok]");
      }
    } else if (kind === "water-walking") {
      await page.waitForTimeout(300);
    } else if (kind === "water-done") {
      if (!shots.waterWalk) {
        await shot(page, `${tag}-trough.png`);
        shots.waterWalk = true;
      }
      await page.click("[data-act=water-ok]");
    } else if (kind === "lick") {
      const recommended = await page.evaluate(() => window.__farmCapture.prompt()?.recommended);
      const act = recommended === "winter_protein_urea" ? "lick-winter" : "lick-summer";
      await page.click(`[data-act=${act}]`);
    } else if (kind === "warning") {
      const text = await page.locator("#player-prompt-body").innerText();
      if (!shots.warning && /weaners and culls/.test(text)) {
        await shot(page, `${tag}-warning.png`);
        shots.warning = text.replace(/\s+/g, " ").trim();
      }
      await page.click("[data-act=warn-ok]");
    } else {
      return;
    }
    await page.waitForTimeout(60);
  }
}

async function sellOfftake(page) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const sale = await page.evaluate(() => window.__farmCapture.suggestSale());
    const paid = await payOpenSale(page, sale);
    if (!paid) return;
  }
}

async function sellBreeders(page, stock) {
  if (!stock) return;
  await payOpenSale(page, { stockClass: "cow", count: Math.max(0, (stock.cow ?? 0) - 15) });
  const again = await snap(page);
  await payOpenSale(page, { stockClass: "heifer", count: again.stock?.heifer ?? 0 });
  const third = await snap(page);
  await payOpenSale(page, { stockClass: "pregnant_heifer", count: third.stock?.pregnant_heifer ?? 0 });
}

function yearLimit(mode) {
  if (mode === "never-sell") return 3;
  return 5;
}

async function play(page, mode, tag) {
  const shots = { waterWalk: false, warning: null, aim: false, saleAim: false };
  const years = [];
  const trace = [];
  let gameOver = null;
  await boot(page);
  const limit = yearLimit(mode);
  for (let guard = 0; guard < 260 && years.length < limit && !gameOver; guard += 1) {
    await handlePrompts(page, shots, tag);
    const before = await snap(page);
    if (!shots.aim && before.aim && !before.prompt && mode === "careful") {
      await shot(page, `${tag}-aim.png`);
      shots.aim = before.aim;
    }
    if (!shots.saleAim && /weaners and culls/.test(before.aim) && !before.prompt && mode === "careful") {
      await shot(page, `${tag}-sale-aim.png`);
      shots.saleAim = before.aim;
    }
    if (before.date.month === 5 && before.date.day === 2) {
      if (mode === "careful") await sellOfftake(page);
      if (mode === "breeders" && before.date.year === 2027) await sellBreeders(page, before.stock);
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
      await page.waitForTimeout(150);
      const name = years.length === 0 ? `${tag}-year.png` : `${tag}-year${years.length + 1}.png`;
      await shot(page, name);
      const card = await page.locator("#flow-yearend").innerText();
      const fresh = await snap(page);
      years.push({
        file: name,
        card: card.replace(/\s+/g, " ").trim(),
        cash: Math.round(stepped.cash),
        condition: Math.round(stepped.condition * 10) / 10,
        head: stepped.head,
        herdValue: fresh.herdValue ?? null,
        date: stepped.date,
        stock: fresh.stock,
      });
      await page.click("#flow-yearend-continue");
      await page.waitForTimeout(150);
    } else if (stepped.phase === "gameOver") {
      await page.waitForTimeout(150);
      await shot(page, `${tag}-gameover.png`);
      const card = await page.locator("#flow-gameover").innerText();
      const failed = await snap(page);
      gameOver = {
        card: card.replace(/\s+/g, " ").trim(),
        failed: {
          cash: Math.round(failed.cash),
          head: failed.head,
          condition: failed.condition,
          date: failed.date,
          stock: failed.stock,
        },
      };
    }
  }
  const end = await snap(page);
  return {
    mode,
    tag,
    years,
    gameOver,
    end: {
      phase: end.phase,
      date: end.date,
      cash: Math.round(end.cash),
      condition: end.condition,
      head: end.head,
      aim: end.aim,
      stock: end.stock,
    },
    shots,
    trace: trace.filter((_, index) => index % 6 === 0),
  };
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
    const modes = ["careful", "never-sell", "breeders"];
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
        console.log(
          tag,
          "years",
          result.years.map((year) => `${year.cash}/${year.head}`).join(" "),
          "over",
          Boolean(result.gameOver),
          "end",
          result.end.cash,
          result.end.head,
        );
      }
    }
    await browser.close();
    await writeFile(path.join(outDir, "runs.json"), JSON.stringify({ runs, errors }, null, 2));
    if (errors.length) console.error(errors.join("\n"));
  } finally {
    preview.kill("SIGTERM");
    if (previewLog.includes("Error") && previewLog.length < 2000) console.error(previewLog);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
