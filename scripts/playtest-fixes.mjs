import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const root = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(root, "..");
const outDir = path.join(repoRoot, "screenshots", "playtest");
const port = 4177;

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

async function main() {
  await mkdir(outDir, { recursive: true });
  const preview = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
    cwd: repoRoot,
    stdio: "ignore",
  });
  try {
    await waitForServer(`http://127.0.0.1:${port}/`);
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(90000);
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.getByRole("button", { name: "New game" }).click();
    await page.getByRole("button", { name: "Buy this farm" }).click();
    await page.locator("#picker-farmer-name").fill("Jannes");
    await page.getByRole("button", { name: "Start farming" }).click();
    await page.waitForSelector("#stat-date");
    await page.waitForTimeout(600);
    const skip = page.locator("#flow-tutorial-skip");
    if (await skip.isVisible().catch(() => false)) await skip.click();
    await page.locator("#ranch-open").click();
    await page.waitForSelector("#ops-sheet:not([hidden])");
    await page.locator("#lever-solar-pay").click();
    await page.locator("#ops-spend-yes").click();
    await page.waitForTimeout(400);
    const toast = await page.locator("#toast").textContent().catch(() => "");
    await page.locator("#ops-close").click();
    const map = page.locator("#minimap");
    const box = await map.boundingBox();
    if (box) {
      await page.mouse.click(box.x + box.width * 0.42, box.y + box.height * 0.78);
    }
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(outDir, "19-solar-yard.png") });
    const counts = await page.evaluate(() => {
      const raw = localStorage.getItem("farming-game-slot-0");
      if (!raw) return null;
      const state = JSON.parse(raw).state;
      return {
        solar: state.features.filter((item) => item.kind === "solar_pump").length,
        windmills: state.features.filter((item) => item.kind === "windmill").length,
        pump: (state.farmWaterPoints ?? []).map((point) => point.pump),
      };
    });
    await page.locator("#speed-x1").click();
    const go = page.locator('#player-prompt button[data-act="water-go"]');
    if (await go.isVisible().catch(() => false)) await go.click();
    await page.waitForTimeout(12000);
    await page.screenshot({ path: path.join(outDir, "20-water-parked.png") });
    const hud = await page.evaluate(() => ({
      time: document.getElementById("stat-time")?.textContent ?? "",
      aim: document.getElementById("aim-line")?.textContent ?? "",
    }));
    console.log(JSON.stringify({ toast, counts, hud }, null, 2));
    await browser.close();
  } finally {
    preview.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
