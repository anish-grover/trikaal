// Captures real screens of the running Trikaal app (localhost:3000) for the demo film.
// Usage: node capture/capture.mjs   (API on :8000 and web on :3000 must be running)
import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";

const OUT = path.resolve("public/shots");
const BASE = "http://localhost:3000";
fs.mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  defaultViewport: { width: 1600, height: 900, deviceScaleFactor: 2 },
  args: ["--hide-scrollbars"],
});
const page = await browser.newPage();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function go(url, wait = 3500) {
  await page.goto(BASE + url, { waitUntil: "networkidle2" });
  await page.waitForFunction(() => !document.body.innerText.includes("Starting up"), { timeout: 60000 });
  await sleep(wait);
}
async function shot(name) {
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log("captured", name);
}
async function scrollMain(y) {
  await page.evaluate((y) => document.querySelector("main")?.scrollTo(0, y), y);
  await sleep(900);
}

// light theme for the main take
await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
await page.evaluate(() => localStorage.setItem("trikaal-theme", "light"));

await go("/");
await shot("dashboard");

// a burst of live frames: watchlist + dashboard ticking bar by bar
for (let i = 0; i < 14; i++) {
  await page.screenshot({ path: path.join(OUT, `live_${String(i).padStart(2, "0")}.png`) });
  await sleep(1000);
}
console.log("captured live burst");

await go("/signals");
await shot("signals");
// open the explanation drawer on the first alert
await page.click("tbody tr");
await sleep(2500);
await shot("drawer");
await page.keyboard.press("Escape");

// pick a stock with a recent alert
const sym = await page.evaluate(async () => {
  const r = await fetch("http://localhost:8000/v1/signals?kind=alert&limit=40").then((x) => x.json());
  const pick = r.find((s) => s.tf !== "1d") ?? r[0];
  return pick.symbol;
});
fs.writeFileSync(path.join(OUT, "meta.json"), JSON.stringify({ stock: sym }, null, 1));
await go(`/stock/${sym}`, 4500);
await shot("stock");
await scrollMain(640);
await shot("stock_lower");
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "1D")?.click());
await scrollMain(0);
await sleep(2500);
await shot("stock_1d");

await go("/screener");
await shot("screener");

await go("/bench", 4500);
await shot("research");
await scrollMain(560);
await shot("research_t1");
await scrollMain(1500);
await shot("research_t3");

await go("/journal");
await shot("journal");

await go("/system", 3000);
await shot("system");

// dark theme variant of the dashboard
await page.evaluate(() => localStorage.setItem("trikaal-theme", "dark"));
await go("/");
await shot("dashboard_dark");
await go(`/stock/${sym}`, 4500);
await shot("stock_dark");
await page.evaluate(() => localStorage.setItem("trikaal-theme", "light"));

await browser.close();
