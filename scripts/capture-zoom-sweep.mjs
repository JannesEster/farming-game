import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const root = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(root, "..");
const outDir = path.join(repoRoot, "screenshots", "zoom-sweep");
const port = 4173;

const viewports = [
  { id: "desktop", width: 1280, height: 800 },
  { id: "phone", width: 390, height: 844 },
];
const focuses = ["homestead", "herd"];
const weathers = [
  { id: "dry", rain: false },
  { id: "rain", rain: true },
];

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

function zoomName(requested, actual) {
  if (requested === "closest") return "closest";
  if (requested === "furthest") return "furthest";
  return String(requested).replace(".", "");
}

async function sampleFps(page) {
  const samples = [];
  for (let i = 0; i < 6; i += 1) {
    await page.waitForTimeout(250);
    const fps = await page.evaluate(() => window.__farmCapture.gameFps());
    samples.push(Math.round(fps * 10) / 10);
  }
  const mid = samples.slice(2);
  const average = mid.reduce((sum, value) => sum + value, 0) / mid.length;
  return { samples, average: Math.round(average * 10) / 10 };
}

async function main() {
  await mkdir(outDir, { recursive: true });
  const preview = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
    cwd: repoRoot,
    stdio: "ignore",
  });
  const report = { capturedAt: new Date().toISOString(), shots: [], perf: [] };
  try {
    await waitForServer(`http://127.0.0.1:${port}/`);
    const browser = await chromium.launch();
    const pageTimeout = 120000;
    for (const viewport of viewports) {
      const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height } });
      page.setDefaultTimeout(pageTimeout);
      await page.goto(`http://127.0.0.1:${port}/?capture=1&farm=default`, { waitUntil: "networkidle" });
      await page.waitForFunction(() => window.__farmCapture?.frameZoomSweep, { timeout: 45000 });
      await page.waitForTimeout(600);
      const limits = await page.evaluate(() => {
        const zoom = window.__farmCapture.frameZoomSweep("homestead", 0.001, false);
        const close = window.__farmCapture.frameZoomSweep("homestead", 4, false);
        return { min: zoom.zoom, max: close.zoom, camp: zoom.camp };
      });
      const steps = [
        { id: "closest", zoom: limits.max },
        { id: "075", zoom: 0.75 },
        { id: "035", zoom: 0.35 },
        { id: "019", zoom: 0.19 },
        { id: "008", zoom: 0.08 },
        { id: "furthest", zoom: limits.min },
      ];
      for (const focus of focuses) {
        for (const weather of weathers) {
          for (const step of steps) {
            const framed = await page.evaluate(
              ({ focus, zoom, rain }) => window.__farmCapture.frameZoomSweep(focus, zoom, rain),
              { focus, zoom: step.zoom, rain: weather.rain },
            );
            await page.waitForTimeout(350);
            const name = `${viewport.id}-${viewport.width}x${viewport.height}-${focus}-${weather.id}-z${zoomName(step.id, framed.zoom)}.png`;
            await page.screenshot({ path: path.join(outDir, name) });
            report.shots.push({
              file: `screenshots/zoom-sweep/${name}`,
              viewport: viewport.id,
              focus,
              weather: weather.id,
              requestedZoom: step.zoom,
              zoom: framed.zoom,
              camp: framed.camp,
            });
          }
        }
      }
      if (viewport.id === "desktop") {
        const worker = await page.evaluate(() => window.__farmCapture.frameFarWorker());
        await page.waitForTimeout(600);
        const workerName = `${viewport.id}-${viewport.width}x${viewport.height}-worker-water-zfurthest.png`;
        await page.screenshot({ path: path.join(outDir, workerName) });
        report.shots.push({
          file: `screenshots/zoom-sweep/${workerName}`,
          viewport: viewport.id,
          focus: "worker",
          weather: "dry",
          requestedZoom: limits.min,
          zoom: worker.zoom,
          mode: worker.mode,
        });
        console.log("worker", worker);
      }
      for (const step of [
        { id: "closest", zoom: limits.max },
        { id: "mid", zoom: 0.35 },
        { id: "furthest", zoom: limits.min },
      ]) {
        await page.evaluate(
          ({ zoom }) => window.__farmCapture.frameZoomSweep("homestead", zoom, false),
          { zoom: step.zoom },
        );
        await page.waitForTimeout(step.id === "furthest" ? 1500 : 700);
        const fps = await sampleFps(page);
        report.perf.push({
          viewport: viewport.id,
          width: viewport.width,
          height: viewport.height,
          step: step.id,
          zoom: step.zoom,
          fps,
        });
      }
      await page.close();
    }
    await browser.close();
    await writeFile(path.join(outDir, "capture.json"), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report.perf, null, 2));
    console.log(`shots ${report.shots.length}`);
  } finally {
    preview.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
