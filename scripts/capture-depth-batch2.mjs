import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(repoRoot, "docs/screenshots/depth-batch2");
const base = "http://127.0.0.1:4173/farming-game/?capture=1&offer=otjozondjupa-ranch";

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

async function boot(page) {
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__farmCapture?.stepRanchDays && window.__farmCapture?.openOps);
  await page.waitForTimeout(500);
}

async function dismissCard(page) {
  const button = page.locator("#event-dismiss");
  if (await button.isVisible().catch(() => false)) {
    await button.click();
    await page.waitForTimeout(120);
  }
}

async function clearPrompts(page) {
  for (let turn = 0; turn < 8; turn += 1) {
    const kind = await page.evaluate(() => window.__farmCapture.settleOpenPrompt());
    if (!kind) return;
    await page.waitForTimeout(30);
  }
}

async function captureSet(page, tag) {
  await boot(page);
  await clearPrompts(page);
  await dismissCard(page);
  await page.evaluate(() => window.__farmCapture.openOps());
  await page.waitForTimeout(250);
  await shot(page, `${tag}-hiring.png`);
  await page.evaluate(() => window.__farmCapture.closeOps());
  await dismissCard(page);

  await page.evaluate(() => window.__farmCapture.prepareFarmhandWalkCapture());
  await clearPrompts(page);
  await page.evaluate(() => window.__farmCapture.frameFarmhandForCapture());
  await page.waitForTimeout(250);
  await shot(page, `${tag}-worker-job.png`);

  await page.evaluate(() => document.getElementById("daily-goal-close")?.click());
  await page.evaluate(() => window.__farmCapture.startHorseMove());
  await clearPrompts(page);
  await page.evaluate(() => document.getElementById("daily-goal-close")?.click());
  await page.waitForTimeout(300);
  await shot(page, `${tag}-horse-move.png`);

  await page.evaluate(() => document.getElementById("daily-goal-close")?.click());
  await page.evaluate(() => window.__farmCapture.showWindmillTrouble());
  await page.waitForTimeout(250);
  await shot(page, `${tag}-windmill-trouble.png`);

  await page.evaluate(() => window.__farmCapture.repairShownBreak());
  await page.waitForTimeout(200);
  await shot(page, `${tag}-repair.png`);
  await dismissCard(page);

  await page.evaluate(() => {
    window.__farmCapture.openOps();
    document.getElementById("ops-heading-money")?.scrollIntoView({ block: "center" });
  });
  await page.waitForTimeout(200);
  await shot(page, `${tag}-money.png`);
  await page.evaluate(() => window.__farmCapture.closeOps());

  const years = [];
  for (let guard = 0; guard < 80 && years.length < 2; guard += 1) {
    await clearPrompts(page);
    const before = await page.evaluate(() => window.__farmCapture.snapshot());
    if (before.date?.month === 6 && before.date?.day === 1) {
      for (let n = 0; n < 6; n += 1) {
        const sale = await page.evaluate(() => window.__farmCapture.suggestSale());
        if (!sale || sale.count < 1) break;
        await page.evaluate((line) => window.__farmCapture.openSale(line.stockClass, line.count), sale);
        const button = page.locator("#market-sell-btn");
        if ((await button.count()) === 0) {
          await page.evaluate(() => window.__farmCapture.closeMarket());
          break;
        }
        await button.click();
        await page.evaluate(() => window.__farmCapture.paySale());
        await page.evaluate(() => window.__farmCapture.closeMarket());
      }
    }
    const stepped = await page.evaluate(() => window.__farmCapture.stepRanchDays(1, "rotate"));
    if (stepped.phase === "yearEndReview") {
      await page.waitForTimeout(200);
      const name = `${tag}-year${years.length + 1}.png`;
      await shot(page, name);
      const card = await page.locator("#flow-yearend").innerText();
      years.push({ file: name, card: card.replace(/\s+/g, " ").trim(), cash: stepped.cash, head: stepped.head });
      await page.click("#flow-yearend-continue");
      await page.waitForTimeout(150);
    }
  }
  return years;
}

const preview = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", "4173", "--strictPort"], {
  cwd: repoRoot,
  stdio: "ignore",
});

try {
  await mkdir(outDir, { recursive: true });
  await waitForServer("http://127.0.0.1:4173/farming-game/");
  const browser = await chromium.launch({ headless: true });
  const notes = {};
  for (const [tag, viewport] of [
    ["phone", { width: 390, height: 844 }],
    ["desktop", { width: 1280, height: 800 }],
  ]) {
    const page = await browser.newPage({ viewport });
    notes[tag] = await captureSet(page, tag);
    await page.close();
  }
  await browser.close();
  await writeFile(path.join(outDir, "capture-notes.json"), JSON.stringify(notes, null, 2));
  console.log("captured", outDir);
} finally {
  preview.kill("SIGTERM");
}
